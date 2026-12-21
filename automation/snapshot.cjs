'use strict'
// Backfill discrete finalized observations, never interpolate between blocks.
const {check}=require('./config.cjs')
const C=require('./chain.cjs')
const {stringify}=require('./cycle.cjs')
const {Interface,keccak256}=require('./readonly-ethers.mjs')
const {address,codeHash}=require('./group.cjs')
const multi=new Interface(['function aggregate((address target,bytes callData)[]) returns(uint256,bytes[])','function getChainId() view returns(uint256)','function getCurrentBlockTimestamp() view returns(uint256)'])
const tag=n=>'0x'+n.toString(16)
async function capture(call,height,p){
 const b=await call('eth_getBlockByNumber',[tag(height),false])
 check(b?.number===tag(height)&&C.hash(b.hash),'INVALID_BLOCK')
 const reads=[],converters=[]
 function getter(to,iface,name,params=[]){
  reads.push([to,iface.encodeFunctionData(name,params)])
  converters.push(raw=>{const values=iface.decodeFunctionResult(name,raw);check(iface.encodeFunctionResult(name,values)===raw.toLowerCase(),'BAD_ABI');return values})
 }
 getter(address,multi,'getChainId');getter(address,multi,'getCurrentBlockTimestamp')
 for(const k of ['base','usd','unit','target','exposure','paused','referencePrice','referenceTime','hedgeMandate','revision'])getter(p.amm,C.a,k)
 getter(p.mandate,C.h,'marketId')
 for(const t of [p.base,p.usd])for(const method of ['ledger','reconcile'])getter(p.amm,C.a,method,[t])
 const raw=await call('eth_call',[{to:address,data:multi.encodeFunctionData('aggregate',[reads])},b.number])
 const [evmBlock,values]=multi.decodeFunctionResult('aggregate',raw)
 check(evmBlock>0n&&multi.encodeFunctionResult('aggregate',[evmBlock,values])===raw.toLowerCase()&&values.length===reads.length,'BAD_BATCH')
 const [[id],[time],[base],[quote],[unit],[target],[exposure],[paused],[price],[at],[mandate],[revision],[market],a,aa,q,qq]=values.map((x,i)=>converters[i](x))
 check(id===BigInt(p.chain)&&time===BigInt(b.timestamp)&&base===p.base&&quote===p.usd&&unit===10n**18n&&
  exposure===a[0]-target&&mandate===p.mandate&&market===p.market,'WRONG_MARKET')
 function token(address,[reserves,committed,hedge,fees],[actual,tracked]){
  check(reserves>=committed+hedge&&actual>=tracked&&tracked===reserves+fees,'RESERVE_MISMATCH')
  return {token:address,reserves,committed,hedge,fees,available:reserves-committed-hedge}
 }
 const mark=at<=time&&time-at<=30n&&price>0n?price:null
 const nav=a[0]===0n?q[0]:mark==null?null:a[0]*mark/unit+q[0]
 const snapshot={base:token(base,a,aa),quote:token(quote,q,qq),unit,target,exposure,paused,mark,nav,revision,market}
 await C.canonical(call,b)
 return {height,hash:b.hash,stamp:Number(time)*1000,body:stringify(snapshot)}
}
async function finalized(call,p,b){
 await Promise.all([[address,codeHash],[p.amm,p.code.amm],[p.mandate,p.code.mandate],[p.base,p.code.base],[p.usd,p.code.usd]].map(async ([a,k])=>{
  check(keccak256(await call('eth_getCode',[a,b.number]))===k,'BYTECODE_MISMATCH')
 }))
 const result=await capture(call,Number(C.quantity(b.number)),p)
 check(result.hash===b.hash&&result.stamp===Number(C.quantity(b.timestamp))*1000,'BAD_FINALITY')
 return result
}
module.exports={capture,finalized}
