'use strict'
// Public transaction call graph only. Never export calldata, proofs or output.
const c=require('../live239/release.json'),fs=require('node:fs')
const swaps=require('../../owner-receipt.json')
const out=[]
async function trace(url,hash){
 const row={url,hash}
 const call=async(method,params)=>{
  const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',
   body:JSON.stringify({jsonrpc:'2.0',method,params,id:1}),signal:AbortSignal.timeout(6500)})
  if(!res.ok)throw Error('HTTP_'+res.status)
  const r=await res.json()
  if(r.error||r.id!==1||r.result==null)throw Error('RPC_'+(Number(r.error?.code)||'MISSING'))
  return r.result
 }
 const tag=to=>[c.router,c.amm,c.proofs,c.mandate,...c.tokens].findIndex(a=>String(to).toLowerCase()===a.toLowerCase())
 const walk=(v,d=0)=>{
  if(!v||typeof v.gasUsed!=='string'||!/^0x[a-f0-9]+$/i.test(v.gasUsed)||d>12)throw Error('INVALID')
  const labels=['router','amm','proofs','mandate','WHYPE','USDC']
  return {contract:labels[tag(v.to)]||(Number(v.to)===1?'ecrecover':'other'),
   selector:/^0x[a-f0-9]{8}/i.test(v.input)?v.input.slice(0,10):null,
   gas:Number(BigInt(v.gasUsed)),children:(v.calls||[]).map(child=>walk(child,d+1))}
 }
 try{
  if(Number(await call('eth_chainId',[]))!==99901)throw Error('CHAIN')
  const v=await call('debug_traceTransaction',[hash,{tracer:'callTracer',timeout:'4s'}])
  if(tag(v.to)!==0||v.error)throw Error('ROOT')
  row.root=walk(v)
  const receipt=swaps.find(s=>s.rows[0].result.hash===hash).rows[0].result
  if(row.root.gas!==receipt.gasUsed)throw Error('ROOT_GAS')
  const inclusive={},classify=node=>({
   '0x095ea7b3':'approve','0xa9059cbb':'transfer','0x23b872dd':'transferFrom','0x70a08231':'balanceOf',
   '0xdd62ed3e':'allowance','0x7ecebe00':'nonces'
  }[node.selector]||node.contract)
  function collect(node,parent){
   const name=classify(node)
   if(name!==parent){
    const bucket=inclusive[name]??={calls:0,gas:0}
    bucket.calls++
    bucket.gas+=node.gas
   }
   node.children.forEach(n=>collect(n,name))
  }
  collect(row.root,null)
  row.inclusiveDoNotSum=inclusive
  console.log('NESTED',hash,JSON.stringify(inclusive))
  if(hash===swaps.at(-1).rows[0].result.hash){
   try{
    const details=await call('debug_traceTransaction',[hash,{disableStorage:true,disableStack:true,enableMemory:false,enableReturnData:false,timeout:'4s'}])
    if(!details.structLogs?.length||details.failed)throw Error('TRACE')
    const totals={}
    for(const {op,gasCost} of details.structLogs)if(/^(SLOAD|SSTORE|LOG[0-4]|KECCAK256|ECRECOVER)$/.test(op)){
     const x=totals[op]??={count:0,grossCost:0}
     x.count++;x.grossCost+=Number(gasCost)
    }
    row.instructionTotalsBeforeRefund=totals
    console.log('OPCODES',JSON.stringify(totals))
   }catch{row.opcodes='UNAVAILABLE';console.log('OPCODES UNAVAILABLE')}
  }
 }catch(e){if(e.message==='ROOT_GAS')throw e;row.unavailable=/^(HTTP_|RPC_)[A-Z0-9_-]+$/.test(e.message)?e.message:'TRACE_UNAVAILABLE'}
 out.push(row)
 console.log('CALLS2312',url,hash,row.unavailable||row.root.gas)
 return row
}
;(async()=>{
 for(const url of [c.rpc[1],'https://elysium.drpc.org']){
  for(const s of swaps){
   const row=await trace(url,s.rows[0].result.hash)
   if(row.unavailable)break
   await new Promise(r=>setTimeout(r,900))
  }
 }
 fs.writeFileSync('calls.json',JSON.stringify(out,null,2))
})().catch(()=>{process.exitCode=1})
