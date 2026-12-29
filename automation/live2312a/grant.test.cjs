'use strict'
// Local random owners only. No RPC, remote state, signatures in output or relay calls.
const {test}=require('node:test'),a=require('node:assert/strict')
const {Wallet}=require('../../vault/node_modules/ethers')
const {validateOffer,selectGrant}=require('./policy.cjs')
const {encode,terms,verify,types}=require('../../vault/intent239.cjs')
const c=require('../live239/release.json')
const epoch=1900000000000
function example(buy=false){
 const w=Wallet.createRandom()
 const fee=buy?'40596':'365802500000000',size=634197500000000n
 const i=terms({...c,executorFees:[fee,fee]},w.address,{buy,budget:buy?85000n:1000000000000000n,
  size,minOut:buy?size:42000n,maxPoolFee:50n},{paused:false,nonce:7,marketNonce:8,timestamp:epoch/1000+1})
 const row=delay=>{
  const from=epoch+delay,until=from+12000,anchor='0x'+'23'.repeat(32)
  return {policy:'PROMMX_2312A_SINGLE_LANE_1',chain:c.chain,router:c.router,market:c.amm,side:buy,fee,from,at:from+500,anchor,until,
   frame:{at:from,until,hash:anchor,market:c.amm,chain:c.chain,plan:c.planHash,height:100+delay,
    feed:{mark:'69000000',oracle:'69000000',depth:'1000000000000000000',funding:'0',time:String(from/1000),spread:'1',volatility:'1',slippage:'1'},
    state:{maxSize:c.maxSize,economicExposure:'0',target:'0',whype:'10000000000000000',usdc:'1000000'}}}
 }
 const {frame,...issued}=row(0)
 return {w,i,row,issued,fresh:row(65000),now:epoch+67000}
}
for(const buy of [false,true])test('review 35s plus wallet 30s: separate grant, same signed digest '+buy,async()=>{
 const {w,i,issued,fresh,now}=example(buy)
 const {domain,digest}=encode(c,i)
 const signature=await w.signTypedData(domain,types,i)
 const check=()=>a.equal(verify(c,{intent:i,signature},now/1000),digest)
 check()
 a.equal(validateOffer(issued,i,now),false)
 a.equal(validateOffer(fresh,i,now),false)
 a.equal(selectGrant([issued],[issued],i,now),null)
 a.equal(selectGrant([fresh],[],i,now),null)
 const g=selectGrant([fresh],[issued],i,now)
 a.equal(g.origin.until,epoch+12000)
 a.equal(g.until,fresh.until)
 a.equal(validateOffer(g,i,now),true)
 a.equal(validateOffer(g,i,g.until),false)
 const bound={...g,digest,accepted:now+100}
 a.equal(validateOffer(bound,i,now+20000),true)
 for(const delta of [{accepted:g.until},{digest:'0x'+'00'.repeat(32)},{origin:{...issued,fee:'1'}}])
  a.equal(validateOffer({...bound,...delta},i,now+20000),false)
 a.equal(validateOffer(bound,{...i,nonce:'8'},now+20000),false)
 a.equal(validateOffer(bound,i,epoch+301000),false)
 check()
})
test('neither an unrelated issue nor a changed or stale market renews a grant',()=>{
 const {i,issued,fresh,now}=example()
 for(const delta of [{fee:'1'},{side:true},{chain:1},{router:c.amm},{market:c.router},{policy:'legacy'},{from:epoch+2000},{until:epoch+12001}]){
  a.equal(selectGrant([fresh],[{...issued,...delta}],i,now),null)
  a.equal(selectGrant([{...fresh,...delta}],[issued],i,now),null)
 }
 a.equal(selectGrant([fresh],[issued],i,fresh.until),null)
 a.equal(selectGrant([{...fresh,frame:null}],[issued],i,now),null)
 a.throws(()=>selectGrant([fresh],[issued],{...i,minOut:'44000'},now),/NEW_CONSENT/)
 a.throws(()=>selectGrant([fresh],[issued],{...i,maxPoolFee:'1'},now),/NEW_CONSENT/)
 const b=example(true)
 a.throws(()=>selectGrant([b.fresh],[b.issued],{...b.i,maxIn:'43000'},now),/NEW_CONSENT/)
})
test('prefer the longest eligible live window and preserve original admission',()=>{
 const {i,issued,fresh,now,row}=example()
 a.equal(selectGrant([issued],[],i,epoch+2000),issued)
 a.equal(selectGrant([row(60000),fresh],[issued],i,now).until,fresh.until)
 a.equal(selectGrant([fresh],[issued],{...i,expires:String(epoch/1000+302)},now),null)
})
test('an overlapping issue is never a replacement, including after the original lapses',()=>{
 const {i,issued,row}=example()
 const early=row(11000),next=row(12000)
 a.equal(selectGrant([early,issued],[issued],i,epoch+11750),issued)
 a.equal(selectGrant([early],[issued],i,epoch+13000),null)
 a.equal(validateOffer({...early,origin:issued},i,epoch+13000),false)
 a.equal(selectGrant([next],[issued],i,epoch+13000).at,next.at)
})
