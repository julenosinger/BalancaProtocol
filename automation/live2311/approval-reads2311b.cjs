'use strict'
// Two live read-only snapshots of the same WHYPE approval, never a wallet RPC.
const {writeFileSync}=require('node:fs')
const c=require('../live239/release.json'),Gas=require('../../vault/gas2311.cjs')
const {predict,erc}=require('../../vault/intent239.cjs')
const owner='0x003337e5FC6E292518Fe382F549ea3233e5Cc98a'
const spender=predict(c.router,c.implementation,owner)
const tx={from:owner,to:c.tokens[0],data:erc.encodeFunctionData('approve',[spender,10n**15n])}
const rpc=c.rpc.map(url=>async(method,params)=>{
 if(!['eth_call','eth_chainId','eth_getBlockByNumber','eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas','eth_estimateGas'].includes(method))throw Error('NOT_READ')
 const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},
  body:JSON.stringify({method,params,id:1,jsonrpc:'2.0'})})
 if(!response.ok)throw Error('HTTP '+response.status)
 const reply=await response.json()
 if(reply.id!==1||reply.error||reply.result==null)throw Error(method+' '+reply.error?.code)
 return reply.result
})
const report={readOnly:true,at:new Date(),owner,spender,tx,providers:c.rpc,samples:[]}
async function inspect(){
 const data=erc.encodeFunctionData('allowance',[owner,spender])
 report.allowances=await Promise.all(rpc.map(async r=>BigInt(await r('eth_call',[{to:tx.to,data},'latest'])).toString()))
 for(let i=0;i<2;i++){
  if(i)await new Promise(r=>setTimeout(r,3200))
  const g=await Gas.quote({chain:c.chain,rpc,tx,capUnits:c.approvalGasCap,capPrice:c.approvalPriceCap})
  report.samples.push(g)
  console.log('APPROVAL2311B',JSON.stringify(g))
 }
 try{Gas.within(...report.samples);report.decision='WITHIN'}catch(e){report.decision=e.message}
 console.log('ALLOWANCE2311B',report.allowances,report.decision)
}
inspect().catch(e=>{report.failure=e.message;console.log('APPROVAL_UNAVAILABLE',e.message);process.exitCode=1})
 .finally(()=>writeFileSync('approval-reads.json',JSON.stringify(report,null,2)))
