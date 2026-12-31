'use strict'
// CI exercises the build and rejects bad inputs. No handler or secret is loaded.
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {test,after}=require('node:test')
const a=require('node:assert/strict')
const dir=require('./review-build.cjs').build()
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const lib=k=>require(path.join(dir,k+'.cjs'))
const {review,approved,exercise}=lib('exercise')
const {profile,sha,PIN}=lib('seal')
const {validate}=lib('plan')
const {negativePlan}=lib('c5')
const legacy=['ENVIRONMENT','CHAIN_ID','AMM_ADDRESS','HEDGE_MANDATE_ADDRESS','MARKET_ID',
  'DEDICATED_ACCOUNT','AUTOMATION_ENABLED','DRY_RUN','AUTO_HEDGE_ENABLED','GAS_CEILING','MAX_DAILY_WRITES']
const t=Array.from({length:14},(_,i)=>({plain:[3,9,11].includes(i)?legacy:['CHAIN_ID','DRY_RUN']}))
const m={consumers:t.map((_,i)=>({service:'public-test-'+i}))}
function sample(){
 const rows=negativePlan({...lib('seal'),...lib('plan')},t)
 const cases=rows.map(({plain,arg},i)=>{
  const suffix=profile(i).chain===99801?'_TEST':''
  const tape=['KINETIQ','HYPER_EVM','HYPER_INFO'].map(s=>({source:s+suffix,
    requestHash:sha(i+'-'+s),ordinal:0,rank:0,status:200,retryAfter:null,body:{}}))
  return {...profile(i),service:m.consumers[i].service,deadlineMs:10000,plain:{...plain},argument:arg,
     tape,expect:{fields:['mid','size'],digest:sha('structural test only '+i)}}
 })
 return {cases,manifest:PIN,mode:'read-only'}
}
const attempt=p=>review(validate(p,m,t),t)
test('all original audit assertions also pass with the candidate modules',()=>{
 // A child inheriting NODE_TEST_CONTEXT may exit 0 without running --test.
 // Start from a small explicit environment and require every TAP counter.
 const env={}
 for(const k of ['PATH','SystemRoot','WINDIR','COMSPEC','USERPROFILE','HOME','TEMP','TMP','TMPDIR','SystemDrive','PATHEXT'])
   if(process.env[k])env[k]=process.env[k]
 const r=spawnSync(process.execPath,['--test','--test-reporter=tap','audit.test.cjs'],{env,cwd:dir,encoding:'utf8',timeout:30000})
 a.equal(r.status,0,r.stdout.slice(-1300))
 a.match(r.stdout,/# tests 36\b/);a.match(r.stdout,/# fail 0\b/);a.match(r.stdout,/# cancelled 0\b/)
 a.match(r.stdout,/# pass 36\b/);a.match(r.stdout,/# skipped 0\b/)
 console.log('ORIGINAL_GUARDS 36')
})
test('04 before and after. Strict historical selector, schema only',()=>{
 const p=sample()
 a.throws(()=>require('../dynamic2312a/audit/plan.cjs').validate(p,m,t),/ENVIRONMENT/)
 attempt(p)
 for(const i of [3,9,11])for(const key of legacy){
    const q=sample();q.cases[i].plain[key]+='x'
    a.throws(()=>attempt(q))
 }
 for(const i of [3,9,11]){
    const q=sample();q.cases[i].plain.ENVIRONMENT='testnet'
    a.throws(()=>attempt(q),/ENVIRONMENT/)
 }
})
test('rank-3 observation or missing evidence for any role on either network cannot pass',()=>{
 for(let i=6;i<14;i++){
  for(let j=0;j<3;j++){
    const p=sample()
    p.cases[i].tape[j].rank=3
    a.throws(()=>attempt(p),/PROOF/)
    p.cases[i].tape[j].rank=0;p.cases[i].tape[j].status=503
    a.throws(()=>attempt(p),/PROOF/)
    p.cases[i].tape.splice(j,1)
    a.throws(()=>attempt(p),/PROOF/)
  }
 }
})
test('refuse an ordinal gap, unapproved settings, or borrowing a network',()=>{
 const p=sample()
 p.cases[0].tape[0].ordinal=1
 a.throws(()=>attempt(p),/ORDINAL/)
 const q=sample();q.cases[1].plain.MODE='LIVE'
 a.throws(()=>attempt(q))
 const r=sample();r.cases[8].tape=r.cases[9].tape
 a.throws(()=>attempt(r),/NETWORK_SCOPE/)
})
test('no inputs arm the candidate, including a self-generated SHA or the original manifest',async()=>{
 for(const hash of [null,'',PIN,'0'.repeat(64),sha(JSON.stringify(sample()))]){
   a.equal(approved(hash),false)
   await a.rejects(exercise(dir,dir,hash,false),/SPEC_PIN/)
 }
})
test('reproducible public staging, no rewrite of signed inputs',()=>{
 const {source}=require('./review-build.cjs')
 const files=source()
 for(const [n,s] of Object.entries(files)){
   a.equal(sha(fs.readFileSync(path.join(dir,n+'.cjs'))),sha(s))
   if(['plan','exercise','driver','reservation','meter'].includes(n))console.log('REVIEW_ONLY',n,sha(s))
 }
})

const {transport}=lib('reservation'),{meter}=lib('meter'),{stamp,checkedEvidence}=lib('exercise')
const make=()=>({op:'start',id:require('node:crypto').randomUUID(),source:'HYPER_INFO_TEST',rank:3,units:2,weight:1,candle:false})
const opt={ended:()=>false}
const release=x=>({op:'release',source:x.source,id:x.id,inconclusive:true})
const io=(m,cb)=>m.physical('https://api.hyperliquid-testnet.xyz/info',{type:'l2Book',coin:'HYPE'},cb)
test('10 unacknowledged handoff expires locally without forging an ACK or passing the run',async()=>{
 let t=0
 const ops=[],g=transport({clock:()=>t,call:async x=>{ops.push(x.op);return x.op==='start'?{admit:true}:{closed:true}}})
 const m=meter(9,new Set()),lost=make()
 await g.dispatch(m,lost,opt)
 t=12499;a.throws(()=>g.finish());t++
 const n=meter(3,new Set()),y=make()
 await g.dispatch(n,y,opt)
 await io(n,()=>null)
 await g.dispatch(n,release(y),opt)
 a.deepEqual(ops,['start','start','release'])
 a.equal(n.finish().closed,1);a.throws(()=>m.finish());a.throws(()=>g.finish())
})
test('a handoff after a delayed timer cannot revive a timed out waiter',async()=>{
 let t=0,n=0
 const g=transport({clock:()=>t,call:async x=>{n++;return x.op==='start'?{admit:true}:{closed:true}}})
 const m=meter(3,new Set()),x=make()
 await g.dispatch(m,x,opt)
 const wait=g.dispatch(meter(3,new Set()),make(),opt)
 await io(m,()=>null)
 t=1800
 await g.dispatch(m,release(x),opt)
 await a.rejects(wait,/LOCAL_DEADLINE/);a.equal(n,2)
})
test('in-flight IO and two racing releases cannot double-close or reuse one lease',async()=>{
 for(const race of ['read','early','close']){
   const m=meter(3,new Set()),x=make()
   let done,n=0
   const block=new Promise(r=>{done=r})
   await m.gate(x,()=>({admit:true}))
   const close=()=>m.gate(release(x),async()=>{n++;await block;return {closed:true}})
   const pending=io(m,()=>race==='close'?null:block)
   if(race==='close'){
     await pending
     const first=close()
     await a.rejects(close(),/RELEASE/)
     done();await first
   }else{
     if(race==='read')await a.rejects(io(m,()=>null),/UNMETERED/)
     else await a.rejects(close(),/RELEASE/)
     done();await pending;await close()
   }
   a.equal(n,1);a.throws(()=>m.finish(),/INCOMPLETE/)
 }
})
test('R0 each mandatory path needs its own successful response, even alongside a 200 chain ID',()=>{
 for(let i=6;i<14;i++){
   const suffix=profile(i).chain===99801?'_TEST':''
   const events=['HYPER_INFO','HYPER_EVM','KINETIQ'].map((source,j)=>{
      const type=j?'eth_call':'clearinghouseState'
      const e={rank:0,source:source+suffix,types:[type],requestHash:sha(source+suffix),ordinal:0,at:124}
      const q={status:200,body:j?{jsonrpc:'2.0',result:'0x'+'1'.repeat(64)}:
        {time:123,marginSummary:{accountValue:'1.0',totalMarginUsed:'0'},assetPositions:[]}}
      stamp(e,q,{type,user:'0x'+'2'.repeat(40)})
      return e
   })
   checkedEvidence(i,events)
   for(let k=0;k<3;k++)for(const status of [200,409,429,503]){
     const v=structuredClone(events)
     v.push({...v[k],types:['eth_chainId'],validCalls:[]})
     stamp(v[k],{status,body:{jsonrpc:'2.0',result:'0x'}},{})
     a.throws(()=>checkedEvidence(i,v),/PROOF/)
   }
   // Successful unrelated read at the same origin with a different hash.
   const missed={...events[1],requestHash:sha('different'),status:503,validCalls:[]}
   a.throws(()=>checkedEvidence(i,[missed,...events]),/PROOF/)
   checkedEvidence(i,[{...events[1],status:429,validCalls:[]},events[0],{...events[1],ordinal:1},events[2]])
   const stale={...events[0],at:15123}
   stamp(stale,{status:200,body:{time:123,assetPositions:[],marginSummary:{accountValue:'2',totalMarginUsed:'0'}}},
     {type:'clearinghouseState',user:'0x'+'2'.repeat(40)})
   a.throws(()=>checkedEvidence(i,[stale,...events.slice(1)]),/PROOF/)
   const bad=structuredClone(events)
   bad[1].types.push('eth_call')
   stamp(bad[1],{status:200,body:[{jsonrpc:'2.0',result:'0x'+'a'.repeat(64)},{jsonrpc:'2.0',error:{}}]},[])
   a.throws(()=>checkedEvidence(i,bad),/PROOF/)
   a.throws(()=>checkedEvidence(i,[...events,{rank:3}]),/PROOF/)
 }
})

test('10 local orphan expiry wakes an eligible waiter without outside traffic',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1})
 const ids=new Set(),ops=[]
 const g=transport({call:async x=>{ops.push(x.op);return x.op==='start'?{admit:true}:{closed:true}}})
 const lost=meter(9,ids),next=meter(3,ids),y=make()
 await g.dispatch(lost,make(),opt)
 t.mock.timers.tick(12499)
 const p=g.dispatch(next,y,opt)
 t.mock.timers.tick(1)
 a.equal((await p).admit,true)
 await io(next,()=>null)
 await g.dispatch(next,release(y),opt)
 a.deepEqual(ops,['start','start','release'])
 a.equal(next.finish().closed,1)
 a.throws(()=>lost.finish(),/INCOMPLETE/)
 a.throws(()=>g.finish(),/LEASE_INPUT/)
})
