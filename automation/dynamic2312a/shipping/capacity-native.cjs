'use strict'
// Lab-only fixtures. No inbound public listener, real quota, persistent key
// or upstream service. Workerd runs the exact four compiled worker modules.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {createHash,generateKeyPairSync,sign,randomUUID}=require('node:crypto')
const {compile,shared,archive,projects}=require('./capacity-build.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const base='https://capacity.invalid/read'
const sha=s=>createHash('sha256').update(s).digest('base64')
function fixture(Factory){
 const issuer=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
 const signer=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
 const key=k=>k.publicKey.export({type:'spki',format:'der'}).toString('base64')
 const signed=(k,v)=>sign('sha256',Buffer.from(JSON.stringify(v)),{key:k.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
 const now=Date.now(),from=now-20000,until=now+300000
 const liveQuota='1'.repeat(64),archiveQuota='2'.repeat(64)
 const authority=key(issuer),provider=key(signer)
 const lease={provider,archiveQuota,from,until}
 const signature=signed(issuer,['PROMMX2312A_HISTORY_V1',liveQuota,archiveQuota,provider,
   'HYPER_INFO','HYPER_INFO_TEST',1200,from,until])
 const trust={authority,liveQuota,lease,signature}
 const calls=[]
 const serve=async req=>{
  const network=req.url==='https://api.hyperliquid.xyz/info'?'mainnet':
    req.url==='https://api.hyperliquid-testnet.xyz/info'?'testnet':null
  a.ok(network);a.equal(req.method,'POST')
  const nonce=req.headers.get('X-Archive-Challenge'),deadline=+req.headers.get('X-Archive-Deadline')
  const body=await req.text(),x=JSON.parse(body)
  a.ok(nonce&&deadline>Date.now())
  a.equal(x.endTime-x.startTime,86400000)
  calls.push({network,x})
  const reply=x.type==='userFillsByTime'?'[]':JSON.stringify([{
   time:x.endTime-10,hash:'0x'+'a'.repeat(64),delta:{type:'deposit',usdc:'12.345678'}}])
  const receipt=signed(signer,['PROMMX2312A_PAGE_V1',archiveQuota,network,nonce,deadline,sha(body),sha(reply)])
  return new Factory(reply,{headers:{'X-Archive-Receipt':receipt,'Content-Type':'application/json'}})
 }
 return {trust,calls,serve}
}
async function main(){
 const root=fs.realpathSync(process.argv[2]),dir=fs.mkdtempSync(path.join(root,'shipping-budget-'))
 require('../audit/compat.cjs').configure(root,dir,true)
 const {Miniflare,Response}=require('miniflare')
 const out=compile(),violations=[],sharedCalls=[],calls=[]
 const {identities,intercept}=require('./capacity-wire.cjs')
 const {mock}=require('node:test')
 const users=projects().scopes
 const accounts=Object.fromEntries(Object.entries(users).map(([k,v])=>[k,v.roles.account]))
 const {signingKey,reviewerSha256,...packet}=await identities(accounts)
 const tmp=fs.mkdtempSync(path.join(dir,'provider-'))
 require('./capacity-provider.cjs').build(tmp)
 const provider=await import(require('node:url').pathToFileURL(path.join(tmp,'history-provider.mjs')).href)
 const trust=await provider.enrollArchive(packet,reviewerSha256)
 // Only the TLS socket is intercepted. The parser, identity binding,
 // upstream, receipts, HTTP bridge and all Worker code run unmodified.
 const intercepted=intercept(mock)
 const upstream=await provider.createProvider({...packet,signingKey},reviewerSha256)
 const serve=async req=>{
  const body=await req.text()
  a.ok(body.length<=1024&&req.method==='POST')
  const result=await upstream.fetch(req.url,{method:'POST',body,headers:Object.fromEntries(req.headers)})
  const network=req.url==='https://api.hyperliquid-testnet.xyz/info'?'testnet':'mainnet'
  calls.push({network,x:JSON.parse(body)})
  return new Response(await result.arrayBuffer(),{status:result.status,headers:Object.fromEntries(result.headers)})
 }
 const deny=()=>{violations.push('UNEXPECTED_EGRESS');return new Response(null,{status:403})}
 const display=async req=>{
  if(req.method!=='POST'||req.url!=='https://api.hyperliquid-testnet.xyz/info')return deny()
  const x=await req.json()
  if(x.type!=='userFillsByTime')return deny()
  sharedCalls.push(x)
  return new Response('[]',{headers:{'Content-Type':'application/json'}})
 }
 const worker=(name,filename,bits)=>({name,compatibilityDate:'2026-12-26',
  modules:[{type:'ESModule',path:name+'.mjs',contents:out[filename]}],outboundService:deny,...bits})
 const meter=(name,filename,READ_LIMITS)=>worker(name,filename,{bindings:{READ_LIMITS},
  durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}})
 const reader=(name,secondary)=>worker(name,'history-reader.mjs',{
  bindings:secondary?{ARCHIVE_TRUST:trust}:{},
  durableObjects:{PUBLIC_WINDOWS:{className:'PublicWindows',useSQLite:true}},
  serviceBindings:{RPC_CAPACITY:'meter',...(secondary?{ARCHIVE_CAPACITY:'dedicated',ARCHIVE_EGRESS:'gateway'}:{})},
  outboundService:secondary?deny:display})
 const mf=new Miniflare({host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  durableObjectsPersist:path.join(dir,'db'),workers:[
   meter('meter','capacity.mjs',shared),meter('dedicated','archive-capacity.mjs',archive),
   worker('gateway','history-archive.mjs',{bindings:{ARCHIVE_TRUST:trust},serviceBindings:{ARCHIVE_UPSTREAM:serve}}),
   reader('baseline',false),reader('shipping',true)]})
 try{
  const sharedReader=await mf.getWorker('baseline'),complete=await mf.getWorker('shipping')
  const url=origin+'/api/v5/funding?network=testnet'
  const baseline=await sharedReader.fetch(url)
  a.equal(baseline.status,200)
  const partial=await baseline.json()
  a.equal(partial.historyStatus,'NO_HEADROOM');a.equal(partial.ledgerAvailable,false)
  a.equal(partial.fillsAvailable,true)
  a.equal(sharedCalls.length,1);a.equal(calls.length,0)
  const page=async()=>{
   const r=await complete.fetch(url)
   a.equal(r.status,200)
   const v=await r.json()
   a.equal(v.historyStatus,'COMPLETE');a.equal(v.ledgerAvailable,true);a.equal(v.fillsAvailable,true)
   a.equal(v.events.length,1);a.equal(v.events[0].amount,'12345678')
   a.equal(v.account,users.testnet.roles.account);a.equal(v.plan,users.testnet.planHash)
   return v
  }
  const [one,two]=await Promise.all([page(),page()])
  a.deepEqual(one,two);a.deepEqual(one,await page())
  a.deepEqual(calls.map(x=>x.x.type),['userFillsByTime','userNonFundingLedgerUpdates'])
  a.ok(calls.every(x=>x.network==='testnet'&&x.x.user===one.account&&x.x.endTime===one.endTime))
  a.equal(intercepted.calls.length,2)
  a.ok(intercepted.calls.every(({u,b,opt},i)=>u==='https://api.hyperliquid-testnet.xyz/info'&&
   b===JSON.stringify(calls[i].x)&&opt.localAddress===packet.localAddress&&opt.rejectUnauthorized===true))
  const admission=async (service,rank,units,expected)=>{
   const c=await mf.getWorker(service)
   const x={op:'start',rank,units,source:'HYPER_INFO',id:randomUUID(),deadline:Date.now()+5000,weight:1}
   const call=async q=>(await c.fetch(base,{method:'POST',body:JSON.stringify(q)})).json()
   const r=await call(x)
   if(expected){a.equal(r.why,expected);return}
   a.equal(r.admit,true);a.equal((await call({...x,op:'release'})).closed,true)
  }
  await admission('dedicated',0,520,'SCOPE')
  await admission('dedicated',3,520)
  // The other chain's 640-unit debit is still live. Another 120 cannot fit.
  await admission('dedicated',3,120,'OPEN')
  await admission('meter',3,520,'NO_HEADROOM')
  await admission('meter',0,21)
  a.equal(sharedCalls.length,1);a.deepEqual(violations,[])
  console.log('CAPACITY_NATIVE PASS public_partial=true signed_archive=true isolated=true cross_network=true fixture_only=true enrolled_provider=true tls_intercepted=true')
 }finally{try{await mf.dispose()}finally{mock.restoreAll()}}
}
module.exports={fixture}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
