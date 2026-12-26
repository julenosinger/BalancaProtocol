'use strict'
// EIP-1193 reads only. The independent RPC nonce and final dispatch guards
// are mandatory even after a successful second read from the wallet.
const quantity=value=>typeof value==='string'&&/^0x[0-9a-f]+$/i.test(value)
const message='Pending nonce unavailable. Check your wallet connection and review again.'
async function pending(read,from,chain,valid,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const get=()=>read('eth_getTransactionCount',[from,'pending'])
 let value
 try{value=await get()}
 catch(e){
  if(![429,-32005,-32017].includes(e?.code)||e.retryAfter!=null)throw e
 }
 if(value==null&&valid()){
  await wait(900)
  if(!valid())throw Error(message)
  const [accounts,id]=await Promise.all([read('eth_accounts'),read('eth_chainId')])
  if(!valid()||typeof accounts?.[0]!=='string'||accounts[0].toLowerCase()!==from.toLowerCase()||
   !quantity(id)||BigInt(id)!==BigInt(chain))throw Error('Wallet or network changed.')
  value=await get()
 }
 if(!quantity(value))throw Error(message)
 return value
}
module.exports={pending,quantity,message}
