'use strict'
const {Interface}=require('../automation/readonly-ethers.mjs')
const abi=new Interface([...require('../vault/BalancaAMM.abi.json'),...require('../vault/HedgeMandate.abi.json').filter(x=>x.type==='error')])
const hints={
 stale:'On-chain market or reference price missing or older than 30 seconds. Reporter and Verifier updates required.',
 divergence:'Contract price deviation exceeds 1%.',size:'Check order size and remaining market depth.',
 'stale or divergent position':'A fresh, aligned hedge position and margin are required.',
 'residual exposure':'Residual exposure check failed. Check margin and risk direction.',
 liquidity:'Insufficient available reserves.',risk:'Pricing edge exceeds 500 bps.',
 'paused or risk changed':'Market paused or risk changed.',expiry:'Swap deadline expired.',
 replay:'Revision or swap nonce changed. Request a new quote.',slippage:'Swap limits exceeded.',
 'daily limit':'Daily volume limit reached.','dust or overflow':'Amount outside supported range.'
}
function explain(e){
 const rpc=e?.error||e?.info?.error||e,code=rpc?.rpcCode??rpc?.code
 const data=rpc?.revertData||rpc?.data?.data||rpc?.data
 if(typeof data==='string'&&data.length<=2058&&/^0x([a-f\d]{2}){4,}$/i.test(data)){
  try{
   const d=abi.parseError(data)
   if(d){
    const reason=d.name==='Error'?d.args[0]:d.name==='Panic'?'Panic 0x'+d.args[0].toString(16):d.name
    const safe=Object.hasOwn(hints,reason)||d.name!=='Error'||['inventory ceiling','inventory floor','inventory skew','projected residual','pending hedge','bind risk mandate','market only','report','attestation','market'].includes(reason)
    return {kind:'REVERT',code,selector:d.selector,reason:safe?reason:'Contract rejection',message:safe?(hints[reason]||reason):'Contract rejected this call.'}
   }
  }catch{}
  return {kind:'UNDECODED',code,message:'Undecoded contract response '+data.slice(0,10)}
 }
 const status=e?.status??code
 let kind=[-32017,429].includes(status)||/429|-32017|rate limit/i.test(e?.message)?'RATE_LIMIT':
  status===408||/timeout|timed out/i.test(e?.message)?'TIMEOUT':code===-32602||code==='INVALID_ARGUMENT'?'ARGUMENTS':
  code==='BAD_DATA'||/ABI|decode result/i.test(e?.message)?'ABI':/stale|expired/i.test(e?.message)?'STALE_STATE':
  Number.isInteger(code)?'RPC_REJECTED':'TRANSPORT'
 return {kind,code:Number.isInteger(code)?code:undefined,message:kind==='RPC_REJECTED'?'RPC rejected the call without a decoded reason.':kind.replaceAll('_',' ').toLowerCase()}
}
module.exports={explain}
