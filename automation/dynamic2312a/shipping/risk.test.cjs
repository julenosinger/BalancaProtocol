'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {measure}=require('../sparse-risk.cjs')
const {compile}=require('./risk-build.cjs')
const scope={scope:'UNSIGNED',network:'testnet',chain:99801,writes:0,maySign:false,
 executable:false,certified:0,deploymentAllowed:false}
const roles=['witness','reporter','verifier','reconciler']
const first=1800000000000
const end=i=>first+i*60000
function series(i){
 return roles.map((role,j)=>({role,account:'0x'+'a'.repeat(40),end:end(i),
  source:end(i)-14000+j*1000,time:end(i)-14000+j*1000,height:String(i*10+j+1),
  lots:'-3',hash:'0x'+(i*10+j+1).toString(16).padStart(64,'0'),
  lo:'67000000000000000000',hi:'67100000000000000000',basis:i===1,empty:i===3}))
}
function pages(i){
 const raw=[i>5?i-4:1,i>5?i-2:3].filter(n=>n<=i).map(n=>({s:'HYPE',i:'1m',t:end(n-1),T:end(n)-1,
  o:'66',l:'66',h:'69',c:n===1?'66':'69',v:'1',n:1}))
 return roles.map(role=>({role,raw:structuredClone(raw),end:end(i),received:end(i)+1000}))
}
let bundle
async function setup(t){
 bundle??=await compile()
 const source=Buffer.from(bundle).toString().replace(/import\s*\{[^}]*\}\s*from\s*["']cloudflare:workers["'];?/,
  'class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}} class WorkerEntrypoint extends DurableObject {}')
 a.doesNotMatch(source,/cloudflare:workers|ethers|\.fetch\(/)
 const {Risk2312A,RiskWindows,RiskSummary2312A}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const storage={sql:{exec(q,...args){
  const s=db.prepare(q)
  if(q.startsWith('SELECT'))return {toArray:()=>s.all(...args)}
  s.run(...args)
 }},transactionSync(fn){
  db.exec('BEGIN')
  try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}
 }}
 let now=first-10000,calls=0
 t.mock.method(Date,'now',()=>now)
 const reader={
  async index(){calls++;return {...scope,series:series(Math.ceil((now-first)/60000))}},
  async pages(){calls++;return {...scope,pages:pages(Math.floor((now-first)/60000))}}
 }
 // Reconstruct the journal object on every invocation, like eviction.
 const env={RISK_WINDOWS:{getByName:()=>new RiskWindows({storage},{READER_SET:reader})}}
 const service=new Risk2312A({},env),summary=new RiskSummary2312A({},env)
 a.equal(typeof summary.observe,'undefined')
 a.equal(typeof service.fetch,'undefined')
 return {summary,run:(ms,...args)=>{now=ms;return service.observe(...args)},reader,calls:()=>calls,advance:n=>{now+=n}}
}
test('bundled six-window acquisition, eviction, gaps and market vetoes',async t=>{
 const {run,calls,summary}=await setup(t)
 for(let i=0;i<6;i++){
  const index=await run(end(i)-10000)
  a.equal(index.status,'INDEXED')
  a.deepEqual(await run(end(i)-9000),index)
  const v=await run(end(i)+2000)
  a.equal(v.executable,false)
  if(i<5){a.equal(v.status,'WARMING');a.equal(v.windows,i+1);continue}
  const values=Array.from({length:6},(_,j)=>series(j).map(r=>({...r,height:BigInt(r.height),
   lots:BigInt(r.lots),lo:BigInt(r.lo),hi:BigInt(r.hi)})))
  a.deepEqual(v.stress,measure(values,pages(i),end(i)+2000))
  a.equal(v.stress.actual,2)
  a.equal(v.stress.tradeJump,'455')
  a.equal(v.stress.candleCredit,0)
  const actual=await summary.current()
  a.equal(actual.stressBps,v.stress.floor)
  a.equal(actual.actual,2);a.equal(actual.missing,4)
  a.equal(actual.executable,false)
  a.equal(await summary.current(0),null)
  a.deepEqual(v.vetoes,['UNSIGNED','BASIS','EMPTY_SIDE','SPARSE_TRADES'])
  a.ok(!JSON.stringify(v).includes('0x'))
 }
 a.equal(calls(),12)
 a.equal((await run(end(7)+2000)).status,'WARMING')
 a.equal(await summary.current(),null)
})
test('caller clock, duplicate attempts, cooldown and delayed responses',async t=>{
 const {run,reader,calls,advance}=await setup(t)
 a.equal((await run(first-10000,first)).error,'ARGUMENTS')
 a.equal((await run(first-16000)).error,'UTC_WINDOW')
 a.equal(calls(),0)
 const orig=reader.index
 reader.index=async()=>{throw Error('private')}
 a.equal((await run(first-10000)).error,'READER_UNAVAILABLE')
 a.equal((await run(first-9000)).error,'RETRY_GUARD')
 reader.index=orig
 a.equal((await run(first-8000)).status,'INDEXED')
 reader.pages=async()=>({...scope,error:'BUSY',retryMs:65000})
 a.equal((await run(first+2000)).error,'COOLDOWN')
 a.equal((await run(end(1)-10000)).error,'COOLDOWN')
 reader.index=async()=>{const r=await orig();advance(11000);return r}
 a.equal((await run(end(2)-10000)).error,'UTC_EXPIRED')
})
test('reject unsafe scope, replay, disagreement and future data',async t=>{
 const {run,reader}=await setup(t)
 const original=reader.index
 for(const [i,mutate] of [(r)=>r.maySign=true,r=>r.series[0].height=1,r=>r.series[3].role='reporter',
     r=>r.series[2].source=r.series[2].end,r=>r.series[2].account='x'].entries()){
  reader.index=async()=>{const r=await original();mutate(r);return r}
  a.equal((await run(end(i)-10000)).error,'INVALID_EVIDENCE')
 }
 reader.index=original
 for(let i=5;i<11;i++)a.equal((await run(end(i)-10000)).status,'INDEXED')
 reader.pages=async()=>{const rs=pages(10);rs[1].raw[0].c='68';return {...scope,pages:rs}}
 a.equal((await run(end(10)+2000)).error,'INVALID_EVIDENCE')
 a.equal((await run(end(9)-10000)).error,'CLOCK_REPLAY')
})
