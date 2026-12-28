'use strict'
// Only public, read-only calls. A digest is not a transaction hash.
const a=require('node:assert/strict'),fs=require('node:fs')
const E=require('../../../vault/node_modules/ethers')
const RPC=require('../../../vault/rpc2311c.cjs')
const {iface,erc,predict}=require('../../../vault/intent239.cjs')
const c=require('../../../automation/live239/release.json')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const id='0x75c55c03a5799c22f677f7e6e2913b65f11412a9a7238ca3b2e016b8461d6d90'
const expires=Date.parse('2026-12-28T14:57:43Z')/1000,nonce=7n
const trader=predict(c.router,c.implementation,owner)
const origin='https://prommx-2312-preview.julenosinger.workers.dev'
const hosts=[c.rpc[1],'https://elysium.drpc.org']
const from=32765134
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let sequence=0
async function get(url,method,...params){
 a(['eth_chainId','eth_getBlockByNumber','eth_getTransactionReceipt','eth_getCode','eth_call','eth_getLogs','eth_getTransactionCount'].includes(method))
 for(let k=0;k<2;k++){
  const index=++sequence
  const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
   headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method,params,id:index})})
  if(!k&&r.status===503&&!r.headers.has('retry-after')){await wait(1000);continue}
  a(r.ok,method+' HTTP '+r.status)
  const x=await r.json()
  a.equal(x.id,index)
  if(x.error||x.result==null)throw Error(method+' failed '+x.error?.code)
  return x.result
 }
}
async function pair(fn){
 const [x,y]=await Promise.all(hosts.map(fn))
 a.deepEqual(x,y,'inconsistent RPC state')
 return x
}
async function header(height){
 return pair(async host=>{
  const b=await get(host,'eth_getBlockByNumber',E.toQuantity(height),false)
  a.equal(Number(b.number),height)
  return {height,hash:b.hash,time:Number(b.timestamp)}
 })
}
async function state(height){
 const anchor=await header(height),tag=E.toQuantity(height)
 const result=await pair(async u=>{
  const call=async(to,data)=>{
   const v=await get(u,'eth_call',{to,data},tag)
   a(E.isHexString(v,32))
   return BigInt(v).toString()
  }
  a.equal(E.keccak256(await get(u,'eth_getCode',c.router,tag)),c.codeHash)
  const userNonce=await call(c.router,iface.encodeFunctionData('nonces',[owner]))
  const allowance=await call(c.tokens[0],erc.encodeFunctionData('allowance',[owner,trader]))
  const executorNonce=Number(await get(u,'eth_getTransactionCount',c.executor,tag))
  return {userNonce,executorNonce,allowance}
 })
 a.deepEqual(anchor,await header(height))
 return {...anchor,...result}
}
async function main(){
 const report={id,expires,hosts,trader,from}
 try{
  const r=await fetch(origin+'/intent/'+id,{redirect:'error',signal:AbortSignal.timeout(8000)})
  report.http=r.status
  if(r.ok){
   const entry=await r.json()
   a.equal(entry.id,id);a.equal(entry.chain,c.chain);a.equal(entry.router,c.router)
   a(!entry.hash||E.isHexString(entry.hash,32))
   report.order={stage:entry.stage,reason:entry.reason,hash:entry.hash||null}
  }
  console.log('RELAY',JSON.stringify(report))
  a.equal(await pair(async u=>Number(await get(u,'eth_chainId'))),99901)
  for(const tag of ['latest','finalized']){
   const heights=await Promise.all(hosts.map(async u=>Number((await get(u,'eth_getBlockByNumber',tag,false)).number)))
   report[tag]=await state(Math.min(...heights))
   console.log('ANCHOR',tag,JSON.stringify(report[tag]))
  }
  report.initial=await state(from)
  a(report.initial.time<expires-300)
  a.equal(report.initial.userNonce,'7')
  let end=report.latest.height
  if(report.latest.time>expires+60){
   let lo=from
   while(lo+1<end){
    const n=Math.floor((lo+end)/2)
    if((await header(n)).time>expires)end=n
    else lo=n
    await wait(100)
   }
  }
  const stop=await state(end)
  report.stop=stop
  report.events=[]
  report.approvals=[]
  a(end-from<16000)
  for(let start=from;start<=end;start+=900){
   const until=Math.min(start+899,end)
   const readers=RPC.pair(c,true)
   try{
    const ref=await header(until)
    const [x,y]=await Promise.all(readers.map(async reader=>{
     const anchor=await reader.getBlock(until)
     a.equal(anchor.hash,ref.hash)
     const lists=await RPC.eventWindow(reader,c,anchor,start,[
      {address:c.router,topics:[[iface.getEvent('Settled').topicHash,iface.getEvent('Cancelled').topicHash]]},
      {address:c.tokens[0],topics:erc.encodeFilterTopics('Approval',[owner,trader])}
     ])
     a.equal((await reader.getBlock(until)).hash,ref.hash)
     return lists.map(rows=>rows.map(l=>({address:l.address,topics:[...l.topics],data:l.data,block:l.blockNumber,hash:l.transactionHash})))
    }))
    a.deepEqual(x,y)
    for(const v of x[0]){
     const e=iface.parseLog(v)
     if(e.args.owner===owner&&(e.args.nonce===nonce||e.args.authorization===id))
      report.events.push({name:e.name,nonce:String(e.args.nonce),id:e.args.authorization,hash:v.hash,block:v.block})
    }
    for(const v of x[1]){
     const event=erc.parseLog(v)
     a.equal(event.args.owner,owner);a.equal(event.args.spender,trader)
     const block=await header(v.block)
     const tx=await pair(async u=>{
      const r=await get(u,'eth_getTransactionReceipt',v.hash)
      a.equal(r.blockHash,block.hash);a.equal(r.transactionHash,v.hash)
      a.equal(Number(r.status),1)
      return {hash:v.hash,height:v.block,amount:String(event.args.value),from:r.from,to:r.to,
       gas:Number(r.gasUsed),paidWei:String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)),finalized:v.block<=report.finalized.height}
     })
     report.approvals.push(tx)
    }
   }finally{readers.forEach(r=>r.destroy())}
   await wait(300)
  }
  for(const v of [report.initial,stop,report.latest,report.finalized])a.equal((await header(v.height)).hash,v.hash)
  report.finalExpiry=report.finalized.time>expires&&stop.time>expires
  report.noFillThroughExpiry=report.finalExpiry&&stop.userNonce==='7'&&!report.events.length&&!report.order?.hash
  report.complete=true
 }finally{
  console.log('DIAGNOSIS',JSON.stringify(report))
  fs.writeFileSync('incident.json',JSON.stringify(report,null,2))
 }
}
main().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})
