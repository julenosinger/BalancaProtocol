'use strict'
// Read-only preflight, fixed chain and destination. Never signs or sends.
const R=require('../../multi/registry.js')
const M=require('../activation21/route237.cjs')
const E=require('../../vault/node_modules/ethers')
async function inspect(network){
 const r=M.scope(network),c=R.get('hyperevm-'+network)
 let count=0
 const raw=async(method,params)=>{
  if(!/^eth_(call|chainId|getBlockByNumber|getStorageAt|getBalance|getCode|gasPrice)$/.test(method))throw Error('READ_ONLY')
  const id=++count
  for(let i=0;i<3;i++){
   try{
    const res=await fetch(c.rpcURL,{method:'POST',headers:{'Content-Type':'application/json'},redirect:'manual',
     signal:AbortSignal.timeout(13000),body:JSON.stringify({jsonrpc:'2.0',id,method,params})})
    const data=await res.json()
    if(res.ok&&data?.id===id&&data.result!=null)return data.result
   }catch{}
   await new Promise(resolve=>setTimeout(resolve,800*(1+i)))
  }
  throw Error(method+' unavailable')
 }
 const b=await raw('eth_getBlockByNumber',['finalized',false])
 const q=await M.probe(raw,r,b,r.treasury)
 const prices=await raw('eth_gasPrice',[])
 const balance=async fn=>M.abi.decodeFunctionResult(fn,await raw('eth_call',[{to:r.token.address,
  data:M.abi.encodeFunctionData(fn,[r.user])},b.number]))[0]
 const userUSDC=await balance('balanceOf')
 return {chain:r.chain,source:c.chain,treasury:r.treasury,user:r.user,height:+b.number,hash:b.hash,utc:new Date(+b.timestamp*1000),
  token:r.token,wallet:r.wallet,forwarding:true,dex:0,registered:q.exists,decimals:6,spotCreationFee8:q.fee8,
  balance:q.balance,allowance:q.allowance,native:q.native,userUSDC,userNative:BigInt(await raw('eth_getBalance',[r.user,b.number])),
  gasPrice:E.toBigInt(prices),writes:0}
}
;(async()=>{for(const key of ['mainnet','testnet']){
 try{console.log(JSON.stringify(await inspect(key),(_,v)=>typeof v==='bigint'?v.toString():v))}
 catch(e){console.error(key,e.message);process.exitCode=1}
}})()