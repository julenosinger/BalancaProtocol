'use strict'
// Backfill discrete finalized observations, never interpolate between blocks.
const {postRotation:p,check}=require('../config.cjs')
const C=require('../chain.cjs')
const {stringify}=require('../cycle.cjs')
const {keccak256}=require('../readonly-ethers.mjs')
const {address,codeHash}=require('../group.cjs')
const {profile}=require('../networks.cjs')
const {capture}=require('../snapshot.cjs')
const nap=ms=>new Promise(r=>setTimeout(r,ms))
async function rpc(method,params=[]){
 check(['eth_call','eth_getCode','eth_getBlockByNumber','eth_chainId'].includes(method),'RPC_DENIED')
 for(let n=0;n<4;n++){
  await nap(n?2000*2**n:1150)
  const r=await fetch(profile(p).network.rpcURL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(16000),
   headers:{'content-type':'application/json'},body:stringify({jsonrpc:'2.0',method,id:1,params})})
  if(r.status===429)continue
  const v=await r.json()
  if(v.error?.code===-32017)continue
  check(r.ok&&v.id===1&&!v.error&&v.result!=null,'RPC_UNAVAILABLE')
  return v.result
 }
 throw Error('RPC_THROTTLED')
}
async function run(call=rpc,offsets=[0,600,1200,1800,2400,3000,3600,4800,6000,7200,9000,10800,14400,18000,21600,28800,36000,43200,57600,72000,82800,93000,108000,122000,136000,150000,164000,178000]){
 check(BigInt(await call('eth_chainId'))===BigInt(p.chain),'WRONG_CHAIN')
 const old=await call('eth_getBlockByNumber',['finalized',false])
 const header={number:old.number,timestamp:old.timestamp,hash:old.hash}
 const floor=37511787
 for(const [a,expected] of [[address,codeHash],[p.amm,p.code.amm],[p.mandate,p.code.mandate],[p.base,p.code.base],[p.usd,p.code.usd]])
  check(keccak256(await call('eth_getCode',[a,old.number]))===expected,'BYTECODE_MISMATCH')
 const rows=[]
 // The V4 risk binding predates the rotation. Select heights, never infer timestamps.
 for(const offset of offsets){
  const height=+old.number-offset
  if(height<37164879)break
  const row=await capture(call,height,p)
  rows.push(row)
  console.error('Verified',height,new Date(row.stamp).toISOString(),height>=floor?'post':'pre')
 }
 await C.canonical(call,header)
 return {chain:p.chain,market:p.chain+'-'+p.amm.toLowerCase(),finalized:header,rows}
}
if(require.main===module)run().then(x=>console.log(stringify(x))).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={run,capture}
