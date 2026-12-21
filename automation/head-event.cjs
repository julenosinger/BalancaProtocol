'use strict'
const {profiles}=require('./networks.cjs')
const {fresh}=require('../vault/positions.cjs')
const {hash,quantity}=require('./chain.cjs')
// Short, bounded transport canary. Never use a notification as a proof.
// A single head event wakes the HTTP comparison. No background socket or reconnect loop.
async function wake(key,request=fetch,env='testnet'){
 let ws,timer
 try{
  const signal=AbortSignal.timeout(4000)
  const r=await request(profiles[env].alchemy+'/v2/'+key,{headers:{Upgrade:'websocket'},redirect:'manual',signal})
  ws=r.webSocket
  if(!ws){await r.body?.cancel();return 'UNAVAILABLE'}
  ws.accept()
  return await new Promise(resolve=>{
   let id
   timer=setTimeout(()=>resolve('TIMEOUT'),3500)
   ws.addEventListener('error',()=>resolve('UNAVAILABLE'))
   ws.addEventListener('close',()=>resolve('CLOSED'))
   ws.addEventListener('message',e=>{
    try{
     if(typeof e.data!=='string'||e.data.length>32768)return resolve('INVALID')
     const v=JSON.parse(e.data)
     if(v.jsonrpc!=='2.0')return resolve('INVALID')
     if(v.id===1&&typeof v.result==='string'&&v.result.length>0&&!id){id=v.result;return}
     const b=v.params?.result
     resolve(id&&v.method==='eth_subscription'&&v.params?.subscription===id&&hash(b.hash)&&
       quantity(b.number)>0n&&fresh(Number(quantity(b.timestamp))*1000)?'NEW_HEAD':'INVALID')
    }catch{resolve('INVALID')}
   })
   ws.send(JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_subscribe',params:['newHeads']}))
  })
 }catch{return 'UNAVAILABLE'}
 finally{clearTimeout(timer);try{ws?.close(1000)}catch{}}
}
module.exports={wake}
