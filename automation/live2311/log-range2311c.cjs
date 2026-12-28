'use strict'
const E=require('../../vault/node_modules/ethers'),c=require('../live239/release.json')
const {iface}=require('../../vault/intent239.cjs')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const toBlock=32721547
async function inspect(url){
 for(const n of [1000,100,10,1]){
  const filter={address:c.router,topics:iface.encodeFilterTopics('Cancelled',[owner,'4']),fromBlock:E.toQuantity(toBlock-n+1),toBlock:E.toQuantity(toBlock)}
  const req={id:7,jsonrpc:'2.0',method:'eth_getLogs',params:[filter]}
  const res=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(req),signal:AbortSignal.timeout(5500)})
  const row=await res.json()
  console.log('LOG_PROBE',url,n,res.status,JSON.stringify(row).slice(0,400))
  if(res.ok&&Array.isArray(row.result)||res.status===429)break
  await new Promise(r=>setTimeout(r,850))
 }
}
Promise.all(['https://elysium.drpc.org',c.rpc[1],c.rpc[0]].map(inspect)).catch(e=>{console.error(e);process.exitCode=1})
