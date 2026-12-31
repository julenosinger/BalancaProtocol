'use strict'
const {test,after}=require('node:test')
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {pathToFileURL}=require('node:url'),{Readable}=require('node:stream'),{EventEmitter}=require('node:events')
const https=require('node:https')
const {projects,compile:apps}=require('./capacity-build.cjs')
const {compile,build}=require('./capacity-provider.cjs')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'provider-2312a-'))
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const name='history-provider.mjs'
const asset=k=>pathToFileURL(path.join(dir,k)).href
build(dir)
fs.writeFileSync(path.join(dir,'history-archive.mjs'),apps()['history-archive.mjs'],{flag:'wx'})
const localAddress='192.0.2.30'
const account=Object.fromEntries(Object.entries(projects().scopes).map(([k,v])=>[k,v.roles.account]))
const network='mainnet',url='https://api.hyperliquid.xyz/info'
async function identities(){
 const pair=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
 const [issuer,adapter]=await Promise.all([pair(),pair()])
 const spki=async p=>Buffer.from(await crypto.subtle.exportKey('spki',p.publicKey)).toString('base64')
 const issue=async v=>Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},issuer.privateKey,Buffer.from(JSON.stringify(v)))).toString('base64')
 const provider=await spki(adapter),authority=await spki(issuer)
 const [liveQuota,archiveQuota]=['a'.repeat(64),'b'.repeat(64)]
 const from=Date.now()-2000,until=from+120000
 const signature=await issue(['PROMMX2312A_HISTORY_V1',liveQuota,archiveQuota,provider,
  'HYPER_INFO','HYPER_INFO_TEST',1200,from,until])
 const certificate=await issue(['PROMMX2312A_BIND_V1',liveQuota,archiveQuota,provider,localAddress,
  from,until,account.mainnet,account.testnet])
 return {trust:{authority,liveQuota,lease:{provider,archiveQuota,from,until},signature},
  signingKey:adapter.privateKey,localAddress,certificate}
}
function payload(){
 const endTime=Date.now(),deadline=endTime+15000
 const data={type:'userNonFundingLedgerUpdates',user:account.mainnet,startTime:endTime-86400000,endTime}
 const headers={'Content-Type':'application/json','X-Archive-Challenge':crypto.randomUUID(),'X-Archive-Deadline':String(deadline)}
 const init={method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(15000)}
 return {init,data,deadline}
}
function wire(t){
 const calls=[]
 const state={calls,mode:'normal'}
 t.mock.method(https,'request',(u,opt,cb)=>{
  const req=new EventEmitter()
  req.end=b=>{
   calls.push({u,opt,b:Buffer.from(b).toString()})
   const q=JSON.parse(b)
   const row={time:q.endTime,hash:'0x'+'c'.repeat(64),delta:{type:'deposit',usdc:'1'}}
   if(state.mode==='range')row.time++
   const response=Readable.from([Buffer.from(JSON.stringify([row]))],{objectMode:false})
   response.statusCode=state.mode==='limit'?429:200
   response.headers={'content-type':'application/json; charset=utf-8',...(state.mode==='limit'?{'retry-after':'9'}:{})}
   response.socket={authorized:true,localAddress:state.mode==='wrong'?'192.0.2.31':localAddress,servername:new URL(u).hostname}
   response.complete=true
   cb(response)
  }
  return req
 })
 return state
}
test('repeatable provider build, no listener and no opening a service with an unbound key or IP',async()=>{
 a.equal(fs.readFileSync(path.join(dir,name),'utf8'),compile()[name])
 const {createProvider}=await import(asset(name))
 const source=await identities(),other=await identities()
 await a.rejects(createProvider({...source,localAddress:'192.0.2.31'}))
 await a.rejects(createProvider({...source,signingKey:other.signingKey}))
 await a.rejects(createProvider({...source,certificate:source.trust.signature}))
})
test('complete gateway to provider path, real canonical parser and receipts over exact bytes',async t=>{
 const {createProvider}=await import(asset(name))
 const {archiveRoute,default:gateway}=await import(asset('history-archive.mjs'))
 const fx=await identities(),upstream=await createProvider(fx)
 const s=wire(t),{init,deadline,data}=payload()
 const env={ARCHIVE_TRUST:fx.trust,ARCHIVE_CAPACITY:{fetch(){}},
  ARCHIVE_EGRESS:{fetch(u,o){return gateway.fetch(new Request(u,o),{ARCHIVE_TRUST:fx.trust,ARCHIVE_UPSTREAM:upstream})}}}
 const link=archiveRoute(env,network,deadline)
 a.equal(await link.authorizeIsolation({network,deadline,signal:init.signal}),true)
 const r=await link.archive.send(url,init)
 a.equal(r.status,200)
 a.equal((await r.json())[0].time,data.endTime)
 a.equal(r.headers.has('X-Archive-Receipt'),false)
 a.equal(s.calls.length,1)
 const c=s.calls[0]
 a.equal(c.u,url);a.equal(c.b,init.body);a.equal(c.opt.localAddress,localAddress)
 a.equal(c.opt.rejectUnauthorized,true);a.equal(c.opt.agent,false)
 a.deepEqual(Object.keys(c.opt.headers).sort(),['Accept-Encoding','Content-Length','Content-Type'])
})
test('bad scope, duplicate challenge, wrong socket, bad range or provider refusal produces no usable receipt',async t=>{
 const {createProvider}=await import(asset(name)),fx=await identities()
 const s=wire(t)
 const source=await createProvider(fx),{init,data}=payload()
 for(const bad of [
  {...data,user:'0x'+'0'.repeat(40)},{...data,extra:true},{...data,startTime:data.startTime+1},
  {...data,type:'order'}
 ])a.equal((await source.fetch(url,{...init,body:JSON.stringify(bad)})).status,403)
 a.equal((await source.fetch(url+'?x=1',init)).status,403)
 a.equal(s.calls.length,0)
 a.equal((await source.fetch(url,init)).status,200)
 a.equal((await source.fetch(url,init)).status,409)
 a.equal(s.calls.length,1)
 for(const mode of ['wrong','range','limit']){
  s.mode=mode
  const adapter=await createProvider(fx)
  const r=await adapter.fetch(url,payload().init)
  a.equal(r.status,mode==='limit'?429:503)
  a.equal(r.headers.has('X-Archive-Receipt'),false)
  if(mode==='limit'){
   a.equal(r.headers.get('Retry-After'),'9')
   a.equal((await adapter.fetch(url,payload().init)).status,429)
  }
 }
 a.equal(s.calls.length,4)
})
