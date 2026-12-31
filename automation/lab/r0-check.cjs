'use strict'
// Public fixtures for the arithmetic and rejection paths only. Canonical
// state here is a stub. No signer or consumer is loaded.
const {test}=require('node:test'),a=require('node:assert/strict')
const O=require('../v5/operations232.cjs')
const {roles}=require('../v5/quorum23.cjs')
const {empty,sample}=require('../test/pilot-fixture23.cjs')
const plans=require('../v5/runtime234.cjs').plans()
for(const network of ['mainnet','testnet'])for(const buy of [true,false])
test('unsigned V5 backend fixtures '+network+' '+(buy?'buy':'sell'),async()=>{
 const p=plans[network],trader=p.roles.treasury
 const origin=1780000000000,clock=()=>origin+2000
 const s={...p.limits,...empty(p,origin,'0x'+'ab'.repeat(32)),verified:true,paused:false,planHash:p.planHash,
   economicExposure:BigInt(p.limits.target),baseLedger:{available:BigInt(p.limits.target)},quote:{available:5000000n},dailyVolume:0n,volumeDay:0n}
 const v={purpose:'SWAP_ATOMIC',trader,buy,size:'500000000000000',maxIn:buy?'40000':'500000000000000',
   minOut:buy?'500000000000000':'30000',nonce:String(s.nonce),sequence:String(BigInt(s.sequence)+1n),revision:String(s.revision),end:clock()+30000}
 const samples=Object.fromEntries(roles.map((k,i)=>{
   const z=sample(p,origin+[0,2000,450,900][i],k==='witness')
   z.t.account.free=z.t.external.free=String(p.limits.minMargin)
   return [k,z]
 }))
 a.equal(new Set(roles.map(k=>samples[k].t)).size,4)
 const digests=new Set()
 for(const role of roles){
  const check=(rows=samples,valid=true)=>O.verifyLane({p,v,role,clock,samples:rows,block:s.block,g:{},
   readState:async t=>{a.equal(t,trader);return s},canonical:async(b,z)=>valid&&b.hash===s.block.hash&&z===rows})
  const {d}=await check()
  a.equal(d.maySign,false);a.equal(d.writes,0)
  a.ok(d.until>clock()&&d.quote.input<=BigInt(v.maxIn)&&d.quote.output>=BigInt(v.minOut))
  a.match(d.typed[role].digest,/^0x[0-9a-f]{64}$/)
  digests.add(d.typed[role].digest)
  await a.rejects(check(samples,false),/REORG/)
  for(const [edit,why] of [
    [t=>t.chain=0,/WRONG_OBSERVATION/],
    [t=>t.external.account=null,/ACCOUNT_CHANGED/],
    [t=>t.orders.all=1,/OPEN_ORDERS/],
    [t=>t.started=clock()-15000,/STALE_READING/]
  ]){
    const rows=structuredClone(samples);edit(rows[role].t)
    await a.rejects(check(rows),why)
  }
 }
 a.equal(digests.size,4)
})

test('risk attribution uses actual residual and hedge direction, no fixed trade ceilings added',()=>{
 const {risk}=require('./r0-public.cjs')
 const s={minMargin:1n,maxResidual:2n,maxPosition:3n,economicExposure:1000000000000000n}
 const check=(position,free=1n)=>{
   const v={position,free}
   return risk(s,{witness:{t:{account:v}},reconciler:{t:{external:v}}})
 }
 a.deepEqual(check(0n),{positionLimit:false,residualLimit:true,deficit:false,reduceBuy:true,reduceSell:false})
 a.equal(check(-s.economicExposure).residualLimit,false)
 a.equal(check(-s.economicExposure).positionLimit,true)
 a.equal(check(0n,0n).deficit,true)
 a.equal(check(-2n*s.economicExposure).reduceSell,true)
})

const {decimal,minutes,make}=require('./role-oracle.cjs')
test('independent decimal and closed series match production on varied windows',()=>{
 const {history}=require('../../market/oracle.cjs')
 const end=1800000000000
 a.equal(decimal('-0.000000000000000001'),-1n)
 for(const bad of ['3e1','0.0000000000000000001',null,2])a.throws(()=>decimal(bad))
 for(let seed=0;seed<64;seed++){
   const rows=Array.from({length:6},(_,i)=>{
      const t=end-(6-i)*60000
      return {s:'HYPE',i:'1m',t,T:t+59999,o:'60',h:'90',l:'5',c:String(45+((i+3)*seed*7)%41)}
   })
   a.equal(minutes(rows,end,end+100),history(rows,'mainnet',end).rmsBps)
   a.throws(()=>minutes(rows,end,end+60000),/REFERENCE_TIME/)
   a.throws(()=>minutes(rows.slice(1),end,end),/REFERENCE_COUNT/)
   a.throws(()=>minutes(rows.toReversed(),end,end),/REFERENCE_WINDOW/)
   rows[1].h='3'
   a.throws(()=>minutes(rows,end,end),/REFERENCE_OHLC/)
 }
})
test('one observation never borrows a response from another role',()=>{
 const a1=make('testnet','account'),a2=make('testnet','account')
 const b={type:'clearinghouseState',user:'account'}
 a1.capture('INFO',b,{})
 a.throws(()=>a1.capture('INFO',b,{}),/DUPLICATE_INPUT/)
 a.throws(()=>a2.capture('INFO',{...b,user:'other'},{}))
 a.throws(()=>a2.check({},0),/REFERENCE_COUNT/)
 a.throws(()=>a2.capture('HYPER',{id:1,method:'eth_call'},{id:2,result:'0x',jsonrpc:'2.0'}),/REFERENCE_BATCH/)
})

test('closed windows are compared for conflict but never stitched',()=>{
 const {retain}=require('./role-oracle.cjs')
 const end=1800000000000
 const b=n=>({req:{coin:'HYPE',interval:'1m',startTime:n-360000,endTime:n-1}})
 const rows=n=>Array.from({length:6},(_,i)=>{const t=n-(6-i)*60000;return {s:'HYPE',i:'1m',t,T:t+59999,o:'2',h:'3',c:'2',l:'1'}})
 const first=retain(null,b(end),rows(end).slice(0,4))
 const again=retain(first,b(end),rows(end))
 a.equal(again.r.length,6)
 const n=end+60000
 const partial=retain(first,b(n),rows(n).slice(3))
 a.throws(()=>minutes(partial.r,n,n),/REFERENCE_COUNT/)
 a.throws(()=>retain(again,b(n),rows(n)),/REFERENCE_RETRIES/)
 const bad=rows(n);bad[0].c='3'
 a.throws(()=>retain(first,b(n),bad),/REFERENCE_CONFLICT/)
})
test('rolling logical call counts per origin, bounded payload and cancellation',async()=>{
 const {rolling,bounded}=require('./r0-public.cjs')
 let now=0
 const start=rolling(()=>now,async ms=>{now+=ms}),ac=new AbortController()
 for(const n of [3,5])await start('HYPER',n,ac.signal)
 await start('KINETIQ',4,ac.signal)
 a.equal(now,0)
 await start('HYPER',1,ac.signal)
 a.equal(now,1000)
 await a.rejects(start('HYPER',9,ac.signal))
 await a.rejects(bounded(new Response('[]'),1,ac.signal))
 ac.abort();await a.rejects(start('HYPER',1,ac.signal))
})
test('closed interval read precedes queued long deadline work with at most two active',async()=>{
 const {infoQueue}=require('./r0-public.cjs')
 const q=infoQueue(async()=>{}),s=new AbortController().signal
 let busy=0,peak=0,order=[]
 const call=i=>q(async()=>{busy++;peak=Math.max(peak,busy);order.push(i);await Promise.resolve();busy--},s,i===4)
 await Promise.all([0,1,2,3,4].map(call))
 a.equal(peak,2);a.deepEqual(order,[0,1,4,2,3])
})

test('recheck every role after rollover without changing the time of the original observations',async()=>{
 const {refresh}=require('./r0-public.cjs')
 const end=1800000000000,now=end+301
 const fresh={time:now-5000}
 const samples=()=>Object.fromEntries(roles.map(k=>[k,{t:{started:fresh.time,key:'mainnet',context:{received:fresh.time},
    book:fresh,account:fresh,orders:{at:fresh.time},external:fresh},c:{end:end-60000,key:'mainnet',count:6}}]))
 const read=async()=>({end,key:'mainnet',count:6}),clock=()=>now
 const v=samples(),seen=[]
 a.equal(await refresh(v,read,k=>{seen.push(k);return true},clock),4)
 a.deepEqual(seen,roles)
 a.equal(new Set(roles.map(k=>v[k].c)).size,4)
 a.equal(await refresh(v,()=>a.fail(),()=>false,clock),0)
 for(const k of roles){
   const rows=samples()
   await a.rejects(refresh(rows,j=>j===k?null:read(),()=>true,clock),/STALE_CANDLES/)
   await a.rejects(refresh(rows,read,j=>j!==k,clock),/INVALID_PROOF/)
   await a.rejects(refresh(rows,read,()=>true,()=>now+10000),/STALE_SOURCE/)
   a.deepEqual(rows,samples())
 }
})

test('an observation that expires during collection must renew even if the initial window was complete',async()=>{
 const {refresh}=require('./r0-public.cjs')
 const end=1800000000000,at=end-2000
 const samples=Object.fromEntries(roles.map(k=>[k,{t:{started:at,context:{received:at},book:{time:at},account:{time:at},
   orders:{at},external:{time:at},key:'testnet'},c:{end:end-60000,count:6,key:'testnet'}}]))
 const original=structuredClone(samples)
 let calls=0
 await a.rejects(refresh(samples,async k=>{
   calls++
   if(k==='witness')throw Error('INCOMPLETE_CANDLES')
   return {end,key:'testnet',count:6}
 },()=>true,()=>end+30),/INCOMPLETE_CANDLES/)
 a.equal(calls,4)
 a.deepEqual(samples,original)
})
