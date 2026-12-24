'use strict'
const assert=require('node:assert/strict')
const test=require('node:test')
const {portfolio}=require('../../worker/portfolio234.mjs')
const {Interface}=require('../../vault/node_modules/ethers')
const group=require('../group.cjs')
const plans=require('../v5/runtime234.cjs').plans()
const abi=new Interface(['function tryAggregate(bool,(address target,bytes callData)[]) payable returns ((bool,bytes)[])',
 'function ledger(address) view returns(uint128,uint128,uint128,uint128)','function available(address) view returns(uint256)',
 'function reconcile(address) view returns(uint256,uint256)','function balanceOf(address) view returns(uint256)',
 'function resume()','function deposit(address,uint128)'])
for(const p of Object.values(plans)){
 test(p.network+' portfolio batches only the 12 pinned account and reserve calls, rejects unknown code',async()=>{
  const seen=[]
  const raw=async(method,[a,tag])=>{
   if(method==='eth_getBlockByNumber')return {number:a,timestamp:'0x1'}
   if(method==='eth_getCode'){assert.equal(a,group.address);return '0x01'}
   assert.equal(method,'eth_call');assert.equal(a.to,group.address)
   seen.push([tag,abi.decodeFunctionData('tryAggregate',a.data)[1]])
   return '0x'
  }
  const read=portfolio(raw,p),rows=[],tag='0x3'
  for(const owner of [p.roles.account,p.roles.treasury]){
   rows.push(read('eth_getBalance',[owner,tag]))
   for(const to of p.tokens)rows.push(read('eth_call',[{to,data:'0x70a08231'+owner.slice(2).padStart(64,'0')},tag]))
  }
  for(const t of p.tokens)for(const fn of ['ledger','available','reconcile']){
   rows.push(read('eth_call',[{to:p.amm,data:abi.encodeFunctionData(fn,[t])},tag]))
  }
  const outcome=await Promise.allSettled(rows)
  assert.equal(outcome.length,12)
  assert(outcome.every(x=>x.status==='rejected'&&x.reason.message==='BYTECODE_MISMATCH'))
  assert.equal(seen.length,1)
  assert.equal(seen[0][0],tag)
  assert.equal(seen[0][1].length,14)
 })
 test(p.network+' portfolio never transforms caller-specific data, other chains, tags or simulations',async()=>{
  const seen=[],other=Object.values(plans).find(t=>t.chain!==p.chain)
  const read=portfolio((method,args)=>{seen.push([method,args]);return 'direct'},p)
  const t=p.tokens[0],to=p.amm,data=abi.encodeFunctionData('ledger',[t])
  const cases=[['eth_call',[{to,data,from:p.roles.treasury},'0xa']],
    ['eth_call',[{to,data},'latest']],['eth_call',[{to,data},'0xa',{}]],
    ['eth_getBalance',[other.roles.treasury,'0xa']],
    ['eth_call',[{to,data:abi.encodeFunctionData('available',[other.roles.account])},'0xa']],
    ['eth_call',[{to,data:abi.encodeFunctionData('resume')},'0xa']],
    ['eth_call',[{to,data:abi.encodeFunctionData('deposit',[t,1n])},'0xa']],
    ['eth_estimateGas',[{to,data},'0xa']]]
  for(const row of cases)assert.equal(await read(...row),'direct')
  assert.deepEqual(seen,cases)
 })
}
