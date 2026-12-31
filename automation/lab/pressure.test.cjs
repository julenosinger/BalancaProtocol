'use strict'
// Zero financial credit for any synthetic case here.
const test=require('node:test'),a=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {control}=require('../live2312a/reliability.cjs')
const {session}=require('./closed-intervals.cjs')
const {rule,workload}=require('./competition.cjs')
const {bracket}=require('./exposure.cjs')
const end=6000000
const prices=()=>Array.from({length:6},(_,i)=>{
 const t=end-(6-i)*60000
 return {s:'HYPE',i:'1m',t,T:t+59999,o:'66',c:String(65+i),h:'70',l:'64',n:5,v:'0.2'}
})
test('V5 binary search brackets one crossing only, with strict endpoints',async()=>{
 for(const n of [1,22,98,99])a.equal(await bracket(0,99,async i=>i>=n),n)
 await a.rejects(()=>bracket(0,99,async()=>false),/NO_BRACKET/)
 await a.rejects(()=>bracket(0,99,async()=>true),/NO_BRACKET/)
})
test('Candle recovery accepts only six real input slots within the same window',()=>{
 const s=session(end,()=>end),p=prices()
 a.equal(s.add(p.slice(1).reverse()).mask,'011111')
 p[1].c='1'
 a.deepEqual(s.add(prices().slice(0,3)).window,prices())
 a.throws(()=>s.add(prices()),/RETRIES/)
})
test('No recovery credit across a rollover, duplicate, conflict or gap',()=>{
 for(const mutate of [x=>x[2].c='69',x=>x[2].n++,x=>x[2].T--,x=>x.push(x[0]),x=>x[1].s='OTHER',x=>x[1].v='0',x=>x[3].l='80']){
   const s=session(end,()=>end),p=prices()
   s.add(p.slice(1))
   mutate(p)
   a.throws(()=>s.add(p))
   a.throws(()=>s.add(prices()),/INVALID_SESSION/)
 }
 let now=end
 const s=session(end,()=>now)
 s.add([])
 a.equal(s.add(prices().slice(0,5)).complete,false)
 const t=session(end,()=>now)
 t.add(prices().slice(1))
 now+=60000
 a.throws(()=>t.add(prices()),/ROLLOVER/)
})
test('Queue charges once, conserves tickets, defers until high load ages out',()=>{
 const {init,cycle}=rule(),s=init()
 let grants=0,holds=0,critical=0,peak=0
 for(const g of workload()){
   for(const op of g.items){
     const r=cycle(s,op)
     if(g.expect!=='DUPLICATE_PENDING')a.equal(r.outcome,g.expect)
     if(op.kind==='take'&&r.outcome==='DEFER')holds++
     if(op.kind==='pulse'&&op.rank===0)critical++
     if(op.kind==='take'&&r.outcome!=='DEFER')grants++
     const rolling=r.weights.reduce((a,b)=>a+b,0)
     a.ok(rolling<=1200)
     peak=Math.max(peak,rolling)
   }
 }
 a.deepEqual([s.served,s.expired,s.cancelled,s.duplicates,grants,holds,critical,peak,s.denied],[4,1,1,1,4,7,225,1200,1])
})
test('A wall minute cannot release ordinary debits. No second resource on another chain.',()=>{
 const {init,cycle}=rule()
 for(const units of [78,80]){
   const s=init()
   const step=(v,now=59999)=>cycle(s,{now,critical:260,review:130,...v}).outcome
   for(let i=0;i<units/2;i++)step({kind:'pulse',units:2,rank:2})
   step({kind:'queue',key:'main-fills',expire:125000,after:60000})
   step({kind:'queue',key:'test-ledger',expire:125000,after:60000})
   a.equal(step({kind:'take'},60000),units===78?'main-fills':'DEFER')
   a.equal(step({kind:'take'},119998),'DEFER')
   if(units===78)a.equal(step({kind:'take'},119999),'DEFER')
   a.equal(step({kind:'take'},120000),units===78?'test-ledger':'main-fills')
 }
})
test('Deferred tickets retain Retry-After and cannot resurrect cancellation',()=>{
 const {init,cycle}=rule(),s=init()
 const run=(now,kind,after=0)=>cycle(s,{now,kind,critical:260,review:130,key:'test-ledger',expire:90000,after}).outcome
 a.equal(run(1,'queue',1000),'PENDING')
 a.equal(run(3,'queue',500),'DUPLICATE')
 a.equal(run(800,'take'),'DEFER')
 a.equal(run(850,'cancel'),'CANCEL')
 a.equal(run(1000,'take'),'EMPTY')
 a.throws(()=>run(900,'take'))
})
function originalQuote(){
 const code=readFileSync(require.resolve('../../worker/parallel2312a.mjs'),'utf8')
 a.equal(require('node:crypto').createHash('sha256').update(code).digest('hex'),'9f10f67d6fd3109aea2c5cfb2a60a60b2c5e8ce1df5a2a115c80197baf7cf9f1')
 return new Function('fetch',code.split('export default {')[0].replace("import app from './candidate.mjs'",'')+';return quote')(()=>{throw Error('NO_NETWORK')})
}
const batch=[{method:'eth_blockNumber',params:[],id:1}]
test('Original Worker folds a provider rate, three timeouts and Retry-After into the same upstream 409 class',async()=>{
 for(const events of [['RPC_THROTTLED'],['TIMEOUT','TIMEOUT','TIMEOUT'],['RPC_UNAVAILABLE']]){
   const quote=originalQuote()
   let t=10000,n=0
   const c=control('PUBLICNODE',()=>{},()=>t)
   for(const reason of events)c.signal(batch,reason,reason==='RPC_THROTTLED'?429:null,null,reason==='RPC_UNAVAILABLE'?'12':null,1,1)
   let reads=0
   const env={PRICE_2312A:{fetch:async()=>{
     n++
     try{await c.run(batch,()=>{reads++;throw Error('LEAK')})}
     catch(e){return Response.json({error:e.message},{status:409})}
   }}}
   // Adapter isolates the upstream mapping. It does not identify a live incident.
   const first=await quote(env),next=await quote(env)
   a.deepEqual([first.status,first.headers.get('X-Quote-Class'),first.headers.get('X-Quote-Attempts')],[409,'rpc','1'])
   a.deepEqual([next.status,next.headers.get('X-Quote-Source'),next.headers.get('X-Quote-Attempts')],[429,'backoff','0'])
   a.equal(reads,0)
   a.equal(n,1)
   t+=c.active()
   c.guard()
 }
})
test('Risk, candles, BUSY and diverging prices remain distinct from RPC throttling',async()=>{
 for(const [error,kind] of [['REDUCTION_ONLY','other'],['INCOMPLETE_CANDLES','candles'],['BUSY','capacity'],['PRICE_DIVERGENCE','divergence']]){
   const r=await originalQuote()({EXECUTOR:{fetch:async()=>Response.json({error},{status:409})}})
   a.deepEqual([r.status,r.headers.get('X-Quote-Class')],[409,kind])
 }
})

test('Delayed ticket never blocks eligible later ticket, impossible duplicate expires',()=>{
 const {init,cycle}=rule(),s=init()
 const run=(kind,key,after=1,expire=60000)=>cycle(s,{kind,key,now:1,critical:472,review:130,after,expire}).outcome
 a.equal(run('queue','main-fills',3000,5000),'PENDING')
 a.equal(run('queue','test-fills'),'PENDING')
 a.equal(run('take'),'test-fills')
 a.equal(run('queue','main-fills',6000,9000),'NO_INTERVAL')
 a.equal(s.pending.length,0)
 a.equal(s.expired,1)
})
test('An overlapping seventh early pulse fits only with a carry-in aware reserve',()=>{
 const {init,cycle}=rule(),s=init()
 const run=(now,op)=>cycle(s,{now,critical:472,review:130,...op}).outcome
 const read=(now,rank)=>run(now,{kind:'pulse',rank,units:20})
 for(let j=0;j<22;j++)a.equal(read(1000+j*300,0),'CHARGE')
 for(let j=0;j<6;j++)a.equal(read(8000+j*300,1),'CHARGE')
 run(11000,{kind:'queue',key:'main-fills',after:11000,expire:100000})
 a.equal(run(11000,{kind:'take',remaining:[140,0]}),'DEFER')
 for(let j=0;j<7;j++)a.equal(read(12000+j*300,0),'CHARGE')
 a.equal(run(71000,{kind:'take'}),'main-fills')
})
test('Per-response mask does not credit missing rows recovered on another read',()=>{
 const s=session(end,()=>end)
 a.equal(s.add(prices()).mask,'111111')
 const r=s.add([])
 a.deepEqual([r.mask,r.responseMask,r.complete,r.responseComplete],['111111','000000',true,false])
})

test('Combined 260 + 344 window defers a 520 history until the declared demand really drops',()=>{
 const {init,cycle}=rule(),s=init()
 const op=(now,x)=>cycle(s,{critical:604,review:130,now,...x}).outcome
 a.equal(op(1,{kind:'queue',key:'test-ledger',expire:100000,after:1}),'PENDING')
 a.equal(op(1,{kind:'take'}),'DEFER')
 let now=10
 for(let i=0;i<8;i++){
   for(const units of [20,2,2,20,21,...i%2?[21]:[]]){
     now+=180
     a.equal(op(now,{kind:'pulse',rank:0,units}),'CHARGE')
   }
   if(i<6)a.equal(op(now+=180,{kind:'pulse',rank:1,units:20}),'CHARGE')
   if(i<5)a.equal(op(now+=180,{kind:'pulse',rank:1,units:2}),'CHARGE')
 }
 a.equal(s.rows.reduce((a,b)=>a+b.units,0),734)
 a.equal(op(now+60001,{kind:'take'}),'DEFER')
 a.equal(op(now+60002,{kind:'take',critical:260}),'test-ledger')
 a.equal(s.pending.length,0)
})
