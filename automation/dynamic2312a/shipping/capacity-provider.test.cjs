'use strict'
const {test,after}=require('node:test')
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {pathToFileURL}=require('node:url')
const {identities,intercept,localAddress}=require('./capacity-wire.cjs')
const {projects,compile:apps}=require('./capacity-build.cjs')
const {compile,build}=require('./capacity-provider.cjs')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'provider-2312a-'))
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const name='history-provider.mjs'
const asset=k=>pathToFileURL(path.join(dir,k)).href
build(dir)
fs.writeFileSync(path.join(dir,'history-archive.mjs'),apps()['history-archive.mjs'],{flag:'wx'})
const account=Object.fromEntries(Object.entries(projects().scopes).map(([k,v])=>[k,v.roles.account]))
const network='mainnet',url='https://api.hyperliquid.xyz/info'
function payload(){
 const endTime=Date.now(),deadline=endTime+15000
 const data={type:'userNonFundingLedgerUpdates',user:account.mainnet,startTime:endTime-86400000,endTime}
 const headers={'Content-Type':'application/json','X-Archive-Challenge':crypto.randomUUID(),'X-Archive-Deadline':String(deadline)}
 const init={method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(15000)}
 return {init,data,deadline}
}
test('repeatable provider build, no listener and no opening a service with an unbound key or IP',async()=>{
 a.equal(fs.readFileSync(path.join(dir,name),'utf8'),compile()[name])
 const {createProvider}=await import(asset(name))
 const source=await identities(account),other=await identities(account)
 await a.rejects(createProvider({...source,localAddress:'192.0.2.31'},source.reviewerSha256))
 await a.rejects(createProvider({...source,signingKey:other.signingKey},source.reviewerSha256))
 await a.rejects(createProvider({...source,certificate:source.trust.signature},source.reviewerSha256))
})
test('complete gateway to provider path, real canonical parser and receipts over exact bytes',async t=>{
 const {createProvider}=await import(asset(name))
 const {archiveRoute,default:gateway}=await import(asset('history-archive.mjs'))
 const fx=await identities(account),upstream=await createProvider(fx,fx.reviewerSha256)
 const s=intercept(t.mock),{init,deadline,data}=payload()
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
 const {createProvider}=await import(asset(name)),fx=await identities(account)
 const s=intercept(t.mock)
 const source=await createProvider(fx,fx.reviewerSha256),{init,data}=payload()
 for(const bad of [
  {...data,user:'0x'+'0'.repeat(40)},{...data,extra:true},{...data,startTime:data.startTime+1},
  {...data,type:'order'}
 ])a.equal((await source.fetch(url,{...init,body:JSON.stringify(bad)})).status,403)
 a.equal((await source.fetch(url+'?x=1',init)).status,403)
 a.equal(s.calls.length,0)
 a.equal((await source.fetch(url,init)).status,200)
 a.equal((await source.fetch(url,init)).status,409)
 a.equal(s.calls.length,1)
 for(const mode of ['wrong','unauthorized','name','range','limit']){
  s.mode=mode
  const adapter=await createProvider(fx,fx.reviewerSha256)
  const r=await adapter.fetch(url,payload().init)
  a.equal(r.status,mode==='limit'?429:503)
  a.equal(r.headers.has('X-Archive-Receipt'),false)
  if(mode==='limit'){
   a.equal(r.headers.get('Retry-After'),'9')
   a.equal((await adapter.fetch(url,payload().init)).status,429)
  }
 }
 a.equal(s.calls.length,3)
})

test('enrollment verifies the independent public pin, quota records and observed egress before signing',async()=>{
 const {enrollArchive,createProvider}=await import(asset(name))
 const {signingKey,reviewerSha256,...packet}=await identities(account)
 const approved=await enrollArchive(packet,reviewerSha256)
 a.deepEqual(approved,packet.trust)
 a.ok(Object.isFrozen(approved)&&Object.isFrozen(approved.lease))
 a.ok(!('localAddress' in approved)&&!('review' in approved)&&!('certificate' in approved))
 await a.rejects(createProvider({...packet,signingKey}),/REVIEWER/)
 await a.rejects(enrollArchive(packet,'1'.repeat(64)),/REVIEWER/)
 for(const patch of [
  {sharedEgress:packet.review.archiveEgress},{archiveEgress:'192.0.2.99'},
  {sharedContract:packet.review.archiveContract},{observed:Date.now()+60000},
  {signature:packet.certificate}
 ])await a.rejects(enrollArchive({...packet,review:{...packet.review,...patch}},reviewerSha256))
})
