'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {indicative}=require('../../vault/sale2311.cjs')
const {quote}=require('../live239/execution-price.cjs')
const c=require('../live239/release.json'),now=1800000000000
 const frame={market:c.amm,plan:c.planHash,chain:c.chain,at:now,until:now+10000,hash:E.id('fixture'),height:833,
  state:{economicExposure:'10000000000000000',target:'20000000000000000',maxSize:c.maxSize,whype:'10000000000000000',usdc:'700000'},
  feed:{oracle:'69400000',mark:'69400000',time:String(Math.floor(now/1000)),depth:'2000000000000000000',volatility:'2',funding:'1',slippage:'5',spread:'2'}}

const offer={frame,until:now+9000,executorFees:['684608283000000','53900']}
test('2311 provisional V5 sell includes the accepted fee and cannot feed an order',()=>{
 const p=indicative('0.002',offer,now)
 a.deepEqual(Object.keys(p).sort(),['fee','until','value'])
 a.equal(p.value,quote(frame,false,2000000000000000n-p.fee,now).value)
 a.equal(p.fee,684608283000000n)
 for(const s of ['0','0.0001','1','-0.002','1e-3','0.0000000000000000001'])a.equal(indicative(s,offer,now),null)
})
test('2311 provisional V5 display rejects expired, mismatched and overbudget offers',()=>{
 for(const bad of [{until:now+500},{until:frame.until+1},{executorFees:['800000000000001','1']}]){
  a.equal(indicative('0.002',{...offer,...bad},now),null)
 }
 a.throws(()=>indicative('0.002',{...offer,frame:{...frame,chain:99801}},now))
})
test('2311 depth transition keeps a fresh non-executable estimate for the current sell only',()=>{
 const {duringDepth}=require('../../vault/sale2311.cjs')
 const view={atomic:true,chain:99901,market:{paused:false}}
 const p=duringDepth(view,false,'0.002',offer,now)
 a.deepEqual(p,{estimate:indicative('0.002',offer,now)})
 a.notEqual(duringDepth(view,false,'0.003',offer,now).estimate.value,p.estimate.value)
 a.equal(duringDepth(view,true,'0.002',offer,now),null)
 a.equal(duringDepth(view,false,'0.002',offer,offer.until-500),null)
 for(const x of [{chain:99801},{market:{paused:true}},{atomic:false},{market:null}]){
  a.equal(duringDepth({...view,...x},false,'0.002',offer,now),null)
 }
})
