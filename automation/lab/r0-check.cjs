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
