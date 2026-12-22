'use strict'
// Read only. No free-form targets, calldata or RPC URL. Both networks use the same ArbSys ABI.
const {config,post}=require('../../balances/common')
const {Interface,keccak256}=require('../../vault/node_modules/ethers')
const {a}=require('../chain.cjs'),{postRotation:p}=require('../config.cjs')
const {address,codeHash}=require('../group.cjs')
const assert=require('node:assert/strict')
const sys='0x0000000000000000000000000000000000000064'
const arb=new Interface(['function arbBlockNumber() returns(uint256)','function arbChainID() returns(uint256)',
 'function arbBlockHash(uint256) returns(bytes32)','function arbOSVersion() returns(uint256)'])
const multi=new Interface(['function aggregate((address,bytes)[]) returns(uint256,bytes[])'])
const token=new Interface(['function balanceOf(address) returns(uint256)'])
async function probe(key){
 const c=config[key],start=Date.now()
 async function batch(...list){
  const rs=await post(c.elysium,list.map(([method,...params],id)=>({method,params,jsonrpc:'2.0',id})))
  return list.map((_,id)=>{
   const r=rs.find(x=>x.id===id)
   assert(r?.result!=null,JSON.stringify(r?.error));return r.result
  })
 }
 const block=t=>['eth_getBlockByNumber',t,false]
 const [chain,head,gas]=await batch(['eth_chainId'],block('latest'),['eth_gasPrice'])
 assert.equal(+chain,c.chain)
 const tag=head.number,n=+tag-1
 const calls=[['arbChainID',sys,arb],['arbBlockNumber',sys,arb],['arbBlockHash',sys,arb,[n]],['arbOSVersion',sys,arb]]
 if(key==='testnet'){
  calls.push(...['paused','revision','hedgeMandate','reporter','verifier','referenceTime'].map(f=>[f,p.amm,a]))
  for(const t of [p.base,p.usd])calls.push(['ledger',p.amm,a,[t]],['balanceOf',t,token,[p.amm]])
 }
 const data=multi.encodeFunctionData('aggregate',[calls.map(([name,to,i,args])=>[to,i.encodeFunctionData(name,args)])])
 const [again,prev,code,raw]=await batch(block(tag),block('0x'+n.toString(16)),['eth_getCode',address,tag],['eth_call',{to:address,data},tag])
 assert.equal(head.hash,again.hash);assert.equal(prev.hash,head.parentHash);assert.equal(keccak256(code),codeHash)
 const words=multi.decodeFunctionResult('aggregate',raw)[1]
 const values=calls.map(([name,,i],k)=>i.decodeFunctionResult(name,words[k]).map(String))
 const [id,height,parent,arbOS]=values.flat().slice(0,4)
 assert.equal(+height,+tag);assert.equal(parent,prev.hash);assert.equal(+id,c.chain)
 let reserves
 if(key==='testnet'){
  assert.equal(values[6][0],p.mandate)
  reserves=[p.base,p.usd].map((token,k)=>{
   const [reserve,committed,hedge,fees]=values[10+k*2],actual=values[11+k*2][0]
   assert(BigInt(actual)>=BigInt(reserve)+BigInt(fees))
   return {token,reserve,committed,hedge,fees,actual}
  })
 }
 return {start,observed:Date.now(),key,chain:+chain,number:+tag,hash:head.hash,time:+head.timestamp,
  gasPrice:String(BigInt(gas)),arbSys:{address:sys,id,height,parent,arbOS},amm:reserves&&p.amm,
  fields:reserves&&Object.fromEntries(calls.slice(4,10).map(([name],i)=>[name,values[4+i][0]])),reserves,writes:0}
}
if(require.main===module)probe(process.argv[2]).then(v=>console.log(JSON.stringify(v)))
module.exports={probe}
