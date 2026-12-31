'use strict'
// Unit and workerd transport fixtures only. No key, grant or address is
// persisted. The actual provider module never imports the test transport.
const {Readable}=require('node:stream'),{EventEmitter}=require('node:events')
const {createHash}=require('node:crypto')
const https=require('node:https')
const localAddress='192.0.2.30'
async function identities(account){
 const pair=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
 const [issuer,adapter]=await Promise.all([pair(),pair()])
 const spki=async p=>Buffer.from(await crypto.subtle.exportKey('spki',p.publicKey)).toString('base64')
 const issue=async v=>Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},issuer.privateKey,Buffer.from(JSON.stringify(v)))).toString('base64')
 const provider=await spki(adapter),authority=await spki(issuer)
 const [liveQuota,archiveQuota]=['a'.repeat(64),'b'.repeat(64)]
 const from=Date.now()-2000,until=from+120000
 const signature=await issue(['PROMMX2312A_HISTORY_V1',liveQuota,archiveQuota,provider,
  'HYPER_INFO','HYPER_INFO_TEST',1200,from,until])
 const certificate=await issue(['PROMMX2312A_BIND_V1',liveQuota,archiveQuota,provider,localAddress,
  from,until,account.mainnet,account.testnet])
 const reviewerSha256=createHash('sha256').update(Buffer.from(authority,'base64')).digest('hex')
 const review={sharedContract:'c'.repeat(64),archiveContract:'d'.repeat(64),sharedEgress:'192.0.2.20',
  archiveEgress:'192.0.2.30',observed:Date.now()}
 review.signature=await issue(['PROMMX2312A_EGRESS_V1',reviewerSha256,signature,certificate,
  review.sharedContract,review.archiveContract,review.sharedEgress,review.archiveEgress,review.observed])
 return {trust:{authority,liveQuota,lease:{provider,archiveQuota,from,until},signature},reviewerSha256,review,
  signingKey:adapter.privateKey,localAddress,certificate}
}
function intercept(mock){
 const state={calls:[],mode:'normal'}
 mock.method(https,'request',(u,opt,cb)=>{
  const req=new EventEmitter(),socket=new EventEmitter()
  const name=new URL(u).hostname
  if(!['https://api.hyperliquid.xyz/info','https://api.hyperliquid-testnet.xyz/info'].includes(u))throw Error('URL')
  Object.assign(socket,{authorized:state.mode!=='unauthorized',localAddress:state.mode==='wrong'?'192.0.2.31':localAddress,
   servername:state.mode==='name'?'other.invalid':name})
  let connected=false
  req.destroy=e=>req.emit('error',e)
  req.end=b=>{
   if(!connected)throw Error('EARLY_WRITE')
   state.calls.push({u,opt,b:Buffer.from(b).toString()})
   const q=JSON.parse(b)
   const row={time:q.endTime,hash:'0x'+'c'.repeat(64),delta:{type:'deposit',usdc:'12.345678'}}
   if(state.mode==='range')row.time++
   const data=q.type==='userFillsByTime'?[]:[row]
   const response=Readable.from([Buffer.from(JSON.stringify(data))],{objectMode:false})
   response.statusCode=state.mode==='limit'?429:200
   response.headers={'content-type':'application/json; charset=utf-8',...(state.mode==='limit'?{'retry-after':'9'}:{})}
   response.socket=socket
   response.complete=true
   cb(response)
  }
  queueMicrotask(()=>{
   req.emit('socket',socket)
   connected=true
   socket.emit('secureConnect')
  })
  return req
 })
 return state
}
module.exports={identities,intercept,localAddress}
