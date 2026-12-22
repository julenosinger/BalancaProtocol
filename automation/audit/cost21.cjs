'use strict'
// Estimate initial storage cost using a measured sample. Old/divergent data never becomes an order or a signing request.
const {postRotation:p,check,reason}=require('../config.cjs')
const {budget}=require('../activation21/guards.cjs')
const C=require('../chain.cjs'),reg=require('../../multi/registry.js')
const {keccak256}=require('../readonly-ethers.mjs')
async function inspect(call,record){
 const spec=record.samples.find(x=>x.chain===p.chain&&x.state?.amm===p.amm&&x.oracle?.market&&x.oracle.reference)
 check(spec?.writes===0&&spec.state.marketId===p.market,'BAD_SAMPLE')
 const {reference:r,market:m}=spec.oracle
 const b=await C.head(call,p)
 const code=await call('eth_getCode',[p.amm,b.number])
 check(keccak256(code)===p.code.amm,'BYTECODE_MISMATCH')
 const price=C.quantity(await call('eth_gasPrice',[]))
 const result={chain:p.chain,amm:p.amm,block:b,price:String(price),sampleAt:spec.completed,scope:'HISTORICAL_COST_ONLY',maySign:false,writes:0,roles:{}}
 for(const role of ['reporter','verifier']){
  const from=await C.read(call,p.amm,C.a,role,b.number)
  check(from===p[role],'WRONG_ROLE_OR_ASSET')
  const [funds,nonce,pending]=await Promise.all([call('eth_getBalance',[from,b.number]),call('eth_getTransactionCount',[from,b.number]),call('eth_getTransactionCount',[from,'pending'])])
  const data=role==='reporter'?C.a.encodeFunctionData('observe',[m]):C.a.encodeFunctionData('attest',[r.price,r.time])
  const tx={from,to:p.amm,data,value:'0x0'}
  const v=result.roles[role]={from,balance:String(BigInt(funds)),nonce:Number(nonce),pending:Number(pending),selector:data.slice(0,10),digest:keccak256(data)}
  try{
   check(await call('eth_call',[tx,b.number])==='0x','SIMULATION_REJECTED')
   v.simulated=true
   const gas=await call('eth_estimateGas',[tx])
   v.gas=budget(C.quantity(gas),price,funds)
  }catch(e){v.error=reason(e)}
 }
 await C.canonical(call,b)
 return result
}
if(require.main===module){
 const call=reg.rpc(reg.get('testnet'),AbortSignal.timeout(130000),undefined,'verify')
 inspect(call,require('../evidence/phase20.json')).then(out=>console.log(JSON.stringify(out))).catch(e=>{console.error(reason(e));process.exitCode=1})
}
module.exports={inspect}
