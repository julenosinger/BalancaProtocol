'use strict'
const {test,after}=require('node:test')
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const {build,compile,archive,shared,projects}=require('./capacity-build.cjs')
const {fixture}=require('./capacity-native.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'public-2312a-'))
after(()=>fs.rmSync(root,{recursive:true,force:true}))
const names=build(root)
const worker=name=>import(pathToFileURL(path.join(root,name)).href)
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const read=(name,net='testnet')=>new Request(origin+'/api/v5/'+name+'?network='+net)
const request=(method,url,headers)=>new Request(url,{method,headers})
test('compiled PUBLIC_READ and egress artifacts can be reproduced byte for byte',()=>{
 const files=compile()
 a.deepEqual(Object.keys(files),names)
 for(const name of names)a.equal(fs.readFileSync(path.join(root,name),'utf8'),files[name],name)
 a.throws(()=>build(root),/EEXIST/)
 a.equal(new Set(Object.values(JSON.parse(files['capacity.json']).release)).size,2)
})
test('legacy release checkpoint is read-only, reader strips ambient capabilities',async()=>{
 const api=(await worker('history-reader.mjs')).default
 const url=origin+'/api/activation?network=testnet'
 let seen=0
 const env={LEGACY_READ:{fetch(r){seen++;a.equal(r.url,url);a.equal(r.method,'GET')
  a.equal(r.headers.has('cookie'),false);a.equal(r.headers.has('authorization'),false)
  return new Response('checkpoint')}}}
 const r=await api.fetch(request('GET',url,{authorization:'fixture',cookie:'fixture'}),env)
 a.equal(await r.text(),'checkpoint')
 for(const bad of [request('POST',url),new Request(url+'&network=mainnet'),read('live','testnet&scope=all'),
  new Request(url.replace(origin,'https://other.invalid'))])a.equal((await api.fetch(bad,env)).status,400)
 a.equal((await api.fetch(read('transfer'),env)).status,404)
 a.equal((await api.fetch(read('funding'),env)).status,503)
 a.equal(seen,1)
})
test('missing book or stale data fails. Empty depth is distinct from transport or bilateral liquidity',async()=>{
 const {condition}=await worker('history-reader.mjs')
 const now=Date.now()
 const p={mark:'10646',oracle:'10000'}
 const tape={started:now,completed:now,context:{...p,received:now},external:{...p,time:now},
  book:{time:now,asks:[],bids:[{}]}}
 a.deepEqual(condition(tape,now),{depth:'EMPTY_ASK',sourceGap:false,basis:true,executable:false})
 tape.book.bids=[]
 a.equal(condition(tape,now).depth,'EMPTY_BOOK')
 tape.book.asks=[{}]
 a.equal(condition(tape,now).depth,'EMPTY_BID')
 tape.book.bids=[{}]
 a.equal(condition(tape,now).depth,'BILATERAL')
 a.throws(()=>condition(tape,now+15000),/STALE_READING/)
 a.throws(()=>condition({...tape,errors:{book:'TIMEOUT'}},now),/STALE_READING/)
 a.throws(()=>condition({...tape,book:null},now),/STALE_READING/)
})
test('520 unit requests cannot borrow 688 R0 or 130 R1. Dedicated controller cannot accept R0 or obsolete requests',async()=>{
 const main=(await worker('capacity.mjs')).decide,other=(await worker('archive-capacity.mjs')).decide
 const empty=()=>({starts:[],busy:[],q:[],until:0,errors:0})
 const t=Date.now(),critical=empty(),history=empty()
 const ticket=(rank,units,source='HYPER_INFO')=>({source,op:'start',id:crypto.randomUUID(),rank,units,weight:1,deadline:t+60000})
 const run=(s,x)=>main(critical,x,t+s,shared[x.source])
 const use=(s,rank,units)=>{
  const q=ticket(rank,units,s%2?'HYPER_INFO_TEST':'HYPER_INFO')
  a.equal(run(s,q).admit,true)
  a.equal(run(s,{...q,op:'release'}).closed,true)
 }
 a.equal(run(0,ticket(3,520)).why,'NO_HEADROOM')
 for(let i=0;i<3;i++)use(i*111,3,120)
 a.equal(run(334,ticket(3,120)).why,'RESERVED')
 let tick=450
 for(let k=0;k<8;k++)for(const u of [2,2,20,20,21,21])use(tick+=115,0,u)
 for(const u of [20,20,20,20,20,20,2,2,2,2,2])use(tick+=115,1,u)
 a.deepEqual([0,1,3].map(rank=>critical.charges.filter(c=>c.rank===rank).reduce((s,c)=>s+c.units,0)),[688,130,360])
 const ask=x=>other(history,x,t,archive[x.source])
 for(const x of [ticket(0,520),ticket(3,2),{...ticket(3,520),deadline:t}])a.equal(ask(x).why,'SCOPE')
 const x=ticket(3,520)
 a.equal(ask(x).admit,true)
 a.equal(ask({...x,op:'release',source:'HYPER_INFO_TEST'}).why,'SCOPE')
 a.equal(ask({...x,op:'release'}).closed,true)
})
test('lease and response verification bind the provider, both quotas, nonce, deadline, network, request and bytes',async()=>{
 const {attested,archiveRoute,default:gateway}=await worker('history-archive.mjs')
 const fx=fixture(Response),trust=fx.trust,network='testnet',end=Date.now(),deadline=end+20000
 a.equal(await attested(trust,network,deadline),true)
 for(const patch of [
  {liveQuota:trust.lease.archiveQuota},{liveQuota:'f'.repeat(64)},
  {authority:trust.lease.provider},{signature:'bad'},
  {lease:{...trust.lease,until:end+1}},{lease:{...trust.lease,provider:trust.authority}}
 ])a.equal(await attested({...trust,...patch},network,deadline),false)
 const user=projects().scopes.testnet.roles.account
 const body=JSON.stringify({type:'userNonFundingLedgerUpdates',user,startTime:end-86400000,endTime:end})
 const signal=new AbortController().signal
 const init={body,method:'POST',signal}
 const url='https://api.hyperliquid-testnet.xyz/info'
 let mode='clean',last
 const env={
  RPC_CAPACITY:{},ARCHIVE_TRUST:trust,ARCHIVE_CAPACITY:{fetch(){throw Error('unused')}},
  ARCHIVE_EGRESS:{async fetch(u,o){
   const r=await gateway.fetch(new Request(u,o),{ARCHIVE_TRUST:trust,
    ARCHIVE_UPSTREAM:{fetch:(v,q)=>fx.serve(new Request(v,q))}})
   if(mode==='replay')return last.clone()
   if(mode==='corrupt')return new Response('[]',{headers:r.headers})
   last=r.clone();return r
  }}
 }
 a.deepEqual(archiveRoute({...env,RPC_CAPACITY:env.ARCHIVE_CAPACITY},network,deadline),{})
 async function page(input=init){
  const link=archiveRoute(env,network,deadline)
  a.equal(await link.authorizeIsolation({network,deadline,signal}),true)
  const r=await link.archive.send(url,input)
  await a.rejects(link.archive.send(url,input),/ARCHIVE_REJECTED/)
  return r
 }
 const r=await page()
 a.equal((await r.json())[0].delta.usdc,'12.345678')
 a.equal(r.headers.has('X-Archive-Receipt'),false)
 mode='replay'
 await a.rejects(page(),/ARCHIVE_RECEIPT/)
 mode='corrupt'
 await a.rejects(page(),/ARCHIVE_RECEIPT/)
 mode='clean'
 a.equal((await page({...init,body:body.replace(user,'0x'+'0'.repeat(40))})).status,503)
 a.equal(fx.calls.length,3)
})
test('missing capacity and upstream 429/503 fail closed, do not fabricate a zero page',async()=>{
 const {PublicWindows}=await worker('history-reader.mjs')
 const empty=new PublicWindows({},{});a.equal((await empty.fetch(read('funding'))).status,503)
 for(const code of [429,503]){
  const calls=[]
  const env={RPC_CAPACITY:{async fetch(u,o){
   const x=JSON.parse(o.body)
   calls.push(x)
   if(x.op==='start')return Response.json(x.units===120?{admit:true}:{why:'NO_HEADROOM',wait:60000})
   return Response.json({closed:true})
  }}}
  const saved=globalThis.fetch
  let sent=0
  try{
   globalThis.fetch=async()=>{sent++;return new Response(null,{status:code,headers:{'retry-after':'7'}})}
   const r=await new PublicWindows({},env).fetch(read('funding'))
   a.equal(r.status,code)
   a.equal(r.headers.get('retry-after'),'7')
   a.equal((await r.json()).writes,0)
   a.equal(sent,1)
   a.deepEqual(calls.map(x=>x.op),['start','release','start','cancel'])
   a.equal(calls[1].limited,code===429)
   a.equal(calls[1].failed,code===503)
  }finally{globalThis.fetch=saved}
 }
})

test('dedicated fills preserve both heavy reads for 60 seconds across networks',async()=>{
 const decide=(await worker('archive-capacity.mjs')).decide
 const state={starts:[],busy:[],q:[],until:0,errors:0}
 const attempt=(t,units,source='HYPER_INFO')=>{
  const q={source,op:'start',id:crypto.randomUUID(),rank:3,units,weight:1,deadline:t+30000}
  const x=decide(state,q,t,archive[source])
  if(x.admit)a.equal(decide(state,{...q,op:'release'},t,archive[source]).closed,true)
  return x
 }
 a.equal(attempt(1000,120).admit,true)
 a.deepEqual(attempt(14000,120,'HYPER_INFO_TEST'),{why:'OPEN',wait:47000})
 a.equal(attempt(15000,520).admit,true)
 a.equal(attempt(16000,520,'HYPER_INFO_TEST').admit,true)
 a.equal(state.charges.reduce((a,c)=>a+c.units,0),1160)
 a.equal(attempt(60999,120).wait,1)
 a.equal(attempt(61000,120,'HYPER_INFO_TEST').admit,true)
})
