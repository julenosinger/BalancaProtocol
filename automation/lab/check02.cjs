'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {price}=require('./read02.cjs')
const {balance,number,hash}=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const fixture=()=>({balance:{...balance},pending:balance.nonce,providers:['PUBLICNODE','DRPC'],
  block:{hash,number:number+1,time:1000,base:500000000n},now:1000001,prices:[500000000n,500050000n]})
test('read-only fee projection never issues a financial offer',()=>{
 const v=price(fixture())
 a.deepEqual([v.feeSell,v.feeBuy,v.gasSell,v.gasBuy],['365839080250000','40600','341887685350000','375541550400000'])
 a.deepEqual([v.executable,v.certified,v.deploymentAllowed,v.maySign,v.writes],[false,0,false,false,0])
})
for(const [k,edit,code] of [
 ['time',x=>x.now=1015000,/STALE_BLOCK/],['future',x=>x.now=999999,/STALE_BLOCK/],
 ['alias',x=>x.providers.fill('DRPC'),/ORIGINS/],['empty gas',x=>x.prices[0]=0n,/ORIGINS/],
 ['cap',x=>x.prices[0]=507000001n,/GAS_PRICE/],['pending',x=>x.pending='13',/NONCE/],
 ['nonce',x=>x.balance.nonce='11',/NONCE/],['unreconciled',x=>x.balance.native='1',/UNRECONCILED/],
 ['token',x=>x.balance.whype='1',/UNRECONCILED/],['stable',x=>x.balance.usdc='1',/UNRECONCILED/]
])test('reject '+k,()=>{const x=fixture();edit(x);a.throws(()=>price(x),code)})

const {locate}=require('./continuity02.cjs')
test('historical nonce boundary, exact height without omitting gaps',async()=>{
 for(const delta of [1,1000,200000]){
   const target=number+delta
   const n=await locate(number,number+200000,12,async h=>h<target?12:13)
   a.equal(n,target)
 }
 await a.rejects(locate(number,number+9999,12,async()=>11),/NON_MONOTONIC/)
})
test('unchanged segment and tampered suffix',()=>{
 a.deepEqual(price(fixture(),[]),price(fixture()))
 a.throws(()=>price(fixture(),[{kind:'unknown',confirmed:true}]),/HISTORY/)
 a.throws(()=>price(fixture(),[{kind:'unwrap',block:1,confirmed:true}]),/HISTORY/)
})

test('mirror intent terms and all three inclusion ages',()=>{
 const {orderTerms}=require('./read02.cjs')
 const v={buy:false,maxIn:6n,minOut:8n,executorFee:1n,size:5n,validAfter:100n,expires:140n}
 const o={buy:false,maxIn:5n,minOut:8n,deadline:130n}
 const p={info:{observedAt:105n},read:{observedAt:109n}}
 const m={feed:{time:110n}}
 orderTerms(v,o,p,m,120n)
 for(const d of [{buy:true},{maxIn:6n},{minOut:7n},{deadline:141n}])
   a.throws(()=>orderTerms(v,{...o,...d},p,m,120n),/ORDER/)
 for(const t of [99n,121n,140n])a.throws(()=>orderTerms(v,o,p,m,t),/FRESHNESS/)
 a.throws(()=>orderTerms(v,o,{...p,read:{observedAt:104n}},m,120n),/FRESHNESS/)
 a.throws(()=>orderTerms(v,o,p,{feed:{time:121n}},120n),/FRESHNESS/)
})
test('recognize withdrawal or burn only with matching token, sender, amount and zero recipient',()=>{
 const E=require('../../vault/node_modules/ethers'),c=require('../live239/release.json'),{burn}=require('./read02.cjs')
 const sender=E.zeroPadValue(c.executor,32)
 for(const topics of [[E.id('Transfer(address,address,uint256)'),sender,E.ZeroHash],[E.id('Withdrawal(address,uint256)'),sender]]){
   const l={address:c.tokens[0],topics,data:E.toBeHex(123,32)}
   burn([l],123n)
   a.throws(()=>burn([l,l],123n))
   a.throws(()=>burn([l],122n))
   a.throws(()=>burn([{...l,address:c.tokens[1]}],123n))
   a.throws(()=>burn([{...l,topics:[topics[0],E.ZeroHash,sender]}],123n))
 }
 a.throws(()=>burn([],123n))
})
