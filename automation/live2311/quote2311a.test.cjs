'use strict'
const test=require('node:test')
const a=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {stage,before}=require('./read-lane2311a.cjs')
const entry=readFileSync(require.resolve('../../worker/parallel2311a.mjs'),'utf8')
const origin='https://prommx-2311a-preview.julenosinger.workers.dev'
let count=0
function fromCode(s){
 return import('data:text/javascript;base64,'+Buffer.from(s).toString('base64')+'#'+count++)
}
async function site(fetch){
 const app=(await fromCode(entry.replace("import app from './candidate.mjs'","const app={fetch:()=>new Response('page')}"))).default
 const env={EXECUTOR:{fetch}}
 const run=(path,init)=>app.fetch(new Request(origin+path,init),env)
 return {run,fees:()=>run('/intent/fees'),post:()=>run('/intent',{method:'POST',headers:{origin,'content-type':'application/json','content-length':'2'},body:'{}'})}
}
const fixture=()=>{
 const at=Date.now(),until=at+8500
 return {secretMarker:'never',chain:99901,units:['1200000','980000'],price:'507000000',at,until,
  router:'0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633',executorFees:['700000000000000','53900'],
  frame:{at,until,chain:99901,market:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6',height:100,hash:'0x'+'a'.repeat(64),
  plan:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',
  state:{target:'40000000000000000',whype:'10000000000000000',usdc:'700000',economicExposure:'10000000000000000',maxSize:'5000000000000000'},
  feed:{mark:'70000000',oracle:'70000000',depth:'1000000000000000000',spread:'1',volatility:'1',slippage:'1',time:String(Math.floor(at/1000)),funding:'0'}}}
}
test('2311A shared public status and 100 browsers, no duplicate executor calls',async()=>{
 let hits=0
 const app=await site(async(url,init)=>{
  a.equal(url,'https://private.invalid/intent/fees')
  a.equal(init.method,'GET')
  a.equal(init.headers,undefined)
  hits++
  return Response.json(fixture())
 })
 const results=await Promise.all(Array.from({length:100},(_,i)=>i%2?app.fees():app.run('/api/intent/status')))
 a.equal(hits,1)
 for(const [i,r] of results.entries()){
  a.equal(r.status,200)
  const body=await r.json()
  if(i%2){
   a(!('secretMarker' in body))
   a.equal(r.headers.get('X-Quote-Source'),'joined')
  }else a.equal(body.execution,true)
 }
})
test('2311A anonymous early renewal, bounded cache age and no time travel',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1800000000000})
 let hits=0
 const {fees}=await site(async()=>{
  const q=fixture()
  if(++hits===3)q.frame.height--
  return Response.json(q)
 })
 const first=await (await fees()).json()
 t.mock.timers.tick(6800)
 a.equal((await (await fees()).json()).until,first.until)
 t.mock.timers.tick(300)
 const next=await (await fees()).json()
 a(next.until>first.until&&Date.now()<first.until)
 t.mock.timers.tick(7100)
 const old=await fees()
 a.equal(old.status,409)
 a.deepEqual(await old.json(),{error:'INCONSISTENT'})
 a.equal(hits,3)
})
test('2311A respects Retry-After, does not multiply 429 after user edits, recovers',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1800000000000})
 let hits=0
 const {fees}=await site(async()=>++hits===1?Response.json({error:'BUSY'},{status:429,headers:{'Retry-After':'7'}}):Response.json(fixture()))
 a.equal((await fees()).headers.get('Retry-After'),'7')
 t.mock.timers.tick(6900)
 a.equal((await fees()).status,429)
 a.equal(hits,1)
 t.mock.timers.tick(101)
 a.equal((await fees()).status,200)
 a.equal(hits,2)
})
test('2311A 503 safe single retry and economic veto without retry',async()=>{
 for(const [status,reason,expected] of [[503,'SOURCE_UNAVAILABLE',2],[409,'STATE_CHANGED',2],[503,'DISABLED',1],[409,'SOURCE_IDENTITY',1],[409,'RPC_THROTTLED',1],[409,'UNFUNDED',1],[409,'NO_RECYCLE',1]]){
  let calls=0
  const {fees}=await site(async()=>++calls===1?Response.json({error:reason},{status}):Response.json(fixture()))
  const r=await fees()
  a.equal(calls,expected)
  a.equal(r.status,expected===2?200:status)
  a.equal(+r.headers.get('X-Quote-Attempts'),expected)
 }
})
test('2311A overlapping write invalidates old answer, blocks new reads and never retries payment',async()=>{
 const read=Promise.withResolvers(),write=Promise.withResolvers(),entered=Promise.withResolvers()
 let posts=0,reads=0
 const {fees,post}=await site(async(url,o)=>{
  if(o.method==='POST'){
   posts++;entered.resolve()
   return write.promise
  }
  reads++
  return reads===1?read.promise:Response.json(fixture())
 })
 const before=fees()
 const payment=post()
 await entered.promise
 a.equal((await fees()).status,429)
 read.resolve(Response.json(fixture()))
 a.equal((await before).status,409)
 write.resolve(Response.json({error:'STATE_CHANGED'},{status:409}))
 a.equal((await payment).status,409)
 a.equal(posts,1)
 a.equal(reads,1)
 a.equal((await fees()).status,200)
 a.equal(reads,2)
})
async function sandbox(patch){
 const src=`const response=(body,status=200)=>({body,status})
 const svc={safeCode:e=>e.message}
 export default async function lane(m='GET',path='/intent/fees'){
 ${before}
   if(m!=='POST'||path!=='/intent')return response({},405)
   return response({},202)
  }catch(e){return response({error:svc.safeCode(e)},409)}
  finally{this.active--}
 }`
 if(patch){
  a.throws(()=>stage(src.replace('>=5','>=7')),/UNRECOGNIZED/)
  a.throws(()=>stage(stage(src)),/UNRECOGNIZED/)
 }
 return (await fromCode(patch?stage(src):src)).default
}
test('2311A controlled reproduction of 5 fee waiters denying POST, one real read slot after staging',async()=>{
 for(const patch of [false,true]){
  const wrapper=await sandbox(patch),q=Promise.withResolvers()
  let hits=0
  const ctx={active:0,core:{active:()=>true,revision:()=>1,offer:()=>{hits++;return q.promise}}}
  const pending=Array.from({length:5},()=>wrapper.call(ctx))
  const post=await wrapper.call(ctx,'POST','/intent')
  a.equal(post.status,patch?202:429)
  a.equal(ctx.active,patch?1:5)
  q.resolve(fixture())
  for(const r of await Promise.all(pending))a.equal(r.status,200)
  a.equal(hits,1)
  a.equal(ctx.active,0)
 }
})
test('2311A staged admission still enforces upper bound, revision, pause and reader drain',async()=>{
 const lane=await sandbox(true)
 for(const issue of ['revision','pause','RPC_THROTTLED']){
  const q=Promise.withResolvers()
  let active=true,revision=1
  const ctx={active:5,core:{active:()=>active,revision:()=>revision,offer:()=>q.promise}}
  a.equal((await lane.call(ctx)).status,429)
  ctx.active=0
  const readers=Array.from({length:32},()=>lane.call(ctx))
  a.equal((await lane.call(ctx)).status,429)
  if(issue==='revision')revision++
  if(issue==='pause')active=false
  if(issue==='RPC_THROTTLED')q.reject(Error(issue))
  else q.resolve(fixture())
  for(const r of await Promise.all(readers))a.equal(r.status,issue==='pause'?503:409)
  a.equal(ctx.active,0)
  a.equal(ctx.feeReaders,0)
  a.equal(ctx.cached,undefined)
  if(issue==='RPC_THROTTLED')a.equal((await lane.call(ctx)).status,429)
 }
})
