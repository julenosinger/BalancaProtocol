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
