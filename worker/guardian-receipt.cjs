'use strict'
// Fixed explorer origins. No upstream options, credentials, JSON-RPC body or
// arbitrary URL can be supplied. Only public, bounded receipt fields leave here.
const hosts={testnet:'testnet.elysium.kinetiq.xyz',mainnet:'elysium.kinetiq.xyz'}
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
const reply=(status,error)=>Response.json({error},{status,headers})
const {receiptURL}=require('./explorer234.cjs')
const cache=new Map()
async function lookup(net,hash){
 const url='https://'+hosts[net]+'/api?module=proxy&action=eth_getTransactionReceipt&txhash='+hash
 // workerd rejects redirect:'error' before any network I/O. Never follow
 // a redirect or accept its body as independent receipt evidence.
 const request={headers:{accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(7400)}
 let res=await fetch(url,request)
 // Both explorers migrated the proxy to a dedicated API origin. Only an
 // exact, permanent migration can initiate a second, independently built GET.
 if(res.status===308&&!res.redirected&&res.headers.get('location')===receiptURL(net,hash)){
  await res.body?.cancel()
  res=await fetch(receiptURL(net,hash),request)
 }
 if(res.status!==200||res.redirected){
  await res.body?.cancel()
  throw Error()
 }
 const body=await res.json(),r=body?.result
 if(body?.error||r==null)throw Error()
 if(r.transactionHash!==hash||!/^0x[0-9a-f]{64}$/.test(r.blockHash))return null
 const row={transactionHash:hash,blockHash:r.blockHash}
 for(const k of ['transactionIndex','blockNumber','gasUsed','effectiveGasPrice','status']){
  if(typeof r[k]!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(r[k]))return null
  row[k]=r[k]
 }
 return row
}
async function issue(net,hash){
 const key=net+'/'+hash,now=Date.now()
 for(const [k,x] of cache)if(now>=x.until)cache.delete(k)
 if(!cache.has(key)){
  if(cache.size>=32)return reply(429,'LOOKUP_BUSY')
  cache.set(key,{until:now+15000,flight:lookup(net,hash)})
 }
 try{
  const row=await cache.get(key).flight
  return row?Response.json(row,{headers}):reply(409,'INVALID_EVIDENCE')
 }catch{return reply(503,'EXPLORER_UNAVAILABLE')}
}
function feeReceipt(req){
 const q=new URL(req.url).searchParams,network=q.get('network'),hash=q.get('hash')
 if(req.method!=='GET'||q.size!==2||!Object.hasOwn(hosts,network)||!/^0x[0-9a-f]{64}$/.test(hash))
  return reply(400,'INVALID_REQUEST')
 return issue(network,hash)
}
// Older open tabs can finish a read. This alias has no settlement logic.
function guardianReceipt(req){
 if(req.method!=='GET'||new URL(req.url).search)return reply(400,'INVALID_REQUEST')
 return issue('mainnet','0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55')
}
module.exports={guardianReceipt,feeReceipt}
