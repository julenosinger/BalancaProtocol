'use strict'
// Fixed public explorer lookup for the 99901 setGuardians inclusion. No proxy
// parameters, no wallet credentials and no forwarding of error/extension data.
const hash='0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55'
const url='https://elysium.kinetiq.xyz/api?module=proxy&action=eth_getTransactionReceipt&txhash='+hash
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
let until=0,flight=null
async function lookup(){
 const res=await fetch(url,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6500)})
 if(!res.ok)throw Error()
 const body=await res.json(),r=body?.result
 if(body?.error||!r)throw Error()
 if(r.transactionHash!==hash||!/^0x[0-9a-f]{64}$/.test(r.blockHash))return null
 const row={transactionHash:hash,blockHash:r.blockHash}
 for(const k of ['transactionIndex','blockNumber','gasUsed','effectiveGasPrice','status']){
  if(typeof r[k]!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(r[k]))return null
  row[k]=r[k]
 }
 return row
}
async function guardianReceipt(req){
 if(req.method!=='GET'||new URL(req.url).search)return Response.json({error:'INVALID_REQUEST'},{status:400,headers})
 try{
  if(!flight||Date.now()>=until){
   until=Date.now()+10000
   flight=lookup()
  }
  const row=await flight
  return row?Response.json(row,{headers}):Response.json({error:'INVALID_EVIDENCE'},{status:409,headers})
 }catch{return Response.json({error:'EXPLORER_UNAVAILABLE'},{status:503,headers})}
}
module.exports={guardianReceipt}
