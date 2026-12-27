'use strict'
// Compare the live ArbSys decision with a canonical parent from the same chain.
// This probe cannot sign, submit, authorize an order or make a token call.
const E=require('../../vault/node_modules/ethers'),fs=require('node:fs'),assert=require('node:assert/strict')
const abi=new E.Interface(['function arbChainID() view returns(uint256)','function arbBlockNumber() view returns(uint256)','function arbBlockHash(uint256) view returns(bytes32)'])
const target=E.getAddress('0x0000000000000000000000000000000000000064')
const nets=[[99901,['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org']],[99801,['https://testnet-rpc.elysium.kinetiq.xyz']]]
const pause=t=>new Promise(r=>setTimeout(r,t))
let i=0
async function ask(url,method,params){
 assert(['eth_chainId','eth_getBlockByNumber','eth_call'].includes(method))
 for(let attempt=1;attempt<=3;attempt++){
  const id=++i
  try{
   const raw=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params})})
   const v=await raw.json()
   if(raw.ok&&v.id===id&&v.jsonrpc==='2.0'&&v.result)return v.result
  }catch{}
  if(attempt<3)await pause(attempt*750)
 }
 throw Error('NO_'+method)
}
async function check([chain,sources]){
 const headers=await Promise.all(sources.map(u=>ask(u,'eth_getBlockByNumber',['latest',false])))
 const n=Math.min(...headers.map(h=>Number(h.number)))-2,at=E.toQuantity(n)
 const results=await Promise.all(sources.map(async u=>{
  const call=async(fn,args=[])=>{
    const result=await ask(u,'eth_call',[{to:target,data:abi.encodeFunctionData(fn,args)},at])
    return abi.decodeFunctionResult(fn,result)[0]
  }
  const b=await ask(u,'eth_getBlockByNumber',[at,false])
  const [id,arb]=await Promise.all([ask(u,'eth_chainId',[]),call('arbChainID')])
  const [height,parent]=await Promise.all([call('arbBlockNumber'),call('arbBlockHash',[n-1])])
  assert.equal(Number(id),chain);assert.equal(Number(arb),chain);assert.equal(Number(height),n)
  assert.equal(Number(b.number),n);assert.equal(parent,b.parentHash);assert.notEqual(parent,E.ZeroHash)
  return {chain,height:n,hash:b.hash,parent,precompile:target}
 }))
 for(const r of results)assert.deepEqual(r,results[0])
 return {...results[0],providers:sources.length}
}
;(async()=>{
 const reports=[]
 for(const net of nets){
  try{reports.push(await check(net))}catch(e){reports.push({chain:net[0],unverified:true,reason:e.code||String(e.message).slice(0,42)});process.exitCode=1}
 }
 console.log('ARBSYS2311',JSON.stringify(reports))
 fs.writeFileSync('arbsys2311.json',JSON.stringify(reports,null,2))
})()