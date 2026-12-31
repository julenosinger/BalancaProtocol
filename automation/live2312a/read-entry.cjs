'use strict'
// Internal endpoint for previously reconciled, finalized historical receipts.
// No order admission, price grant, authorization, signing or send function.
const E=require('../../vault/node_modules/ethers')
const net=require('../live239/network.cjs'),c=require('../live239/release.json')
const {erc}=require('../../vault/intent239.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const {table}=require('./policy.cjs')
const ok=b=>{if(!b)throw Error('PROJECTION')}
const tag=E.toQuantity,addr=c.executor
function rpc(source,read,signal){
 let tail=Promise.resolve(),count=0
 function send(m,p){
  const out=tail.then(async()=>{
   ok(!signal.aborted&&++count<=36)
   const x=await read(source,m,p,signal)
   ok(!signal.aborted&&x!==undefined&&x!==null)
   return x
  })
  tail=out
  return out
 }
 async function getBlock(n){
  const b=await send('eth_getBlockByNumber',[n==='finalized'?n:tag(n),false])
  ok(E.isHexString(b.hash,32)&&Number.isSafeInteger(+b.number)&&Number.isSafeInteger(+b.timestamp))
  return {number:+b.number,timestamp:+b.timestamp,hash:b.hash,baseFeePerGas:BigInt(b.baseFeePerGas)}
 }
 const call=({to,data,blockTag})=>send('eth_call',[{to,data},tag(blockTag)])
 async function state(head){
  const h=tag(head.number),nonce=async x=>String(BigInt(await send('eth_getTransactionCount',[addr,x])))
  async function token(to){
   const s=await call({to,data:erc.encodeFunctionData('balanceOf',[addr]),blockTag:head.number})
   ok(E.isHexString(s,32));return String(BigInt(s))
  }
  const balance={native:String(BigInt(await send('eth_getBalance',[addr,h]))),whype:await token(c.tokens[0]),
   usdc:await token(c.tokens[1]),nonce:await nonce(h)}
  const pending=await nonce('pending')
  ok(await nonce('latest')===pending&&pending===balance.nonce)
  return {balance,pending}
 }
 return {send,getBlock,call,state,getBlockNumber:async()=>Number(await send('eth_blockNumber',[])),
   getCode:(a,n)=>send('eth_getCode',[a,tag(n)]),getStorage:(a,k,n)=>send('eth_getStorageAt',[a,k,tag(n)])}
}
function bind02(records,pin,read,trace=()=>{}){
 const rows=structuredClone(records),last=rows.at(-1)
 ok(c.chain===99901&&last&&E.sha256(E.toUtf8Bytes(JSON.stringify(rows)))===pin&&
  rows.every((r,i)=>r.confirmed===true&&r.nonce===i&&['settle','unwrap'].includes(r.kind)&&(!i||r.block>rows[i-1].block)))
 let busy=false
 return async req=>{
  const reply=(status,obj)=>Response.json(obj,{status,headers:{'cache-control':'no-store'}})
  if(!(req instanceof Request)||req.method!=='GET'||req.url!=='https://private.invalid/intent/fees'||
    req.body!==null||req.signal.aborted||[...req.headers].length||
    (req.credentials!==undefined&&req.credentials!=='omit'))return reply(403,{error:'SCOPE'})
  if(busy)return reply(409,{error:'BUSY'})
  busy=true
  const abort=new AbortController()
  let stage='FINALITY'
  try{
   const signal=AbortSignal.any([abort.signal,req.signal,AbortSignal.timeout(13500)])
   const pair=['PUBLICNODE','DRPC'].map(k=>rpc(k,read,signal))
   await net.paired(pair,async r=>{
    const finalized=await r.getBlock('finalized'),anchor=await r.getBlock(last.block)
    ok(finalized.number>=last.block&&anchor.number===last.block&&anchor.hash===last.blockHash)
    return anchor.hash
   })
   stage='HEAD'
   const block=await net.head(pair)
   ok(block.number>32750801&&block.number>=last.block&&block.base>0n)
   stage='CODE'
   await net.pinCode(pair,block)
   stage='BALANCES_NONCE'
   const {balance,pending}=await net.paired(pair,r=>r.state(block))
   stage='GAS'
   const prices=await Promise.all(pair.map(async r=>BigInt(await r.send('eth_gasPrice',[]))))
   ok(prices.every(p=>p>0n))
   stage='ANCHOR'
   await net.paired(pair,async r=>{
    const z=await r.getBlock(block.number)
    ok(z.number===block.number&&z.hash===block.hash&&z.timestamp===block.time&&z.baseFeePerGas===block.base)
    return z.hash
   })
   stage='ACCOUNTING'
   const rates=table(reconcile(rows,balance,pending),rows,prices.reduce((x,y)=>x>y?x:y,block.base))
   const result={scope:'READ_ONLY_02',chain:99901,blockNumber:block.number,feeSell:String(rates[0].fee),feeBuy:String(rates[1].fee),
    gasSell:String(rates[0].expected),gasBuy:String(rates[1].expected),writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false}
   const now=Date.now()
   stage='FRESHNESS'
   ok(!signal.aborted&&now>=block.time*1000&&now-block.time*1000<15000)
   return reply(200,result)
  }catch(e){
   try{trace({status:409,stage,code:['STATE_CHANGED','STALE_BLOCK','RELEASE','RPC_THROTTLED','BUSY',
    'UNRECONCILED','FEE_CAP','NONCE_OR_FUNDS','NO_NATIVE_COVERAGE'].includes(e?.message)?e.message:'UNVERIFIED'})}catch{}
   return reply(409,{error:'UNVERIFIED'})
  }finally{abort.abort();busy=false}
 }
}
module.exports={bind02}
