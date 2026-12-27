'use strict'
const E=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual}=require('node:util')
const {erc,iface}=require('../../vault/intent239.cjs')
const {inventory,check}=require('./cost-policy.cjs')
const c=require('../live239/release.json')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const providers=['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org']
let seq=0
async function read(url,method,params=[]){
 check(['eth_chainId','eth_getBalance','eth_call','eth_getTransactionByHash','eth_getTransactionCount','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(method),'RPC_METHOD')
 for(let n=0;n<3;n++){
  const id=++seq
  try{
   const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',
    body:JSON.stringify({id,jsonrpc:'2.0',method,params}),signal:AbortSignal.timeout(5500)})
   if(res.ok){
    const r=await res.json()
    if(r?.jsonrpc==='2.0'&&r.id===id&&!r.error&&r.result!=null)return r.result
   }else await res.body?.cancel()
  }catch{}
  if(n<2)await delay(800*(n+1))
 }
 throw Error('PUBLIC_RPC_READ')
}
async function pair(fn){
 const [a,b]=await Promise.all(providers.map(fn))
 check(isDeepStrictEqual(a,b),'RPC_DISAGREEMENT')
 return a
}

const at=async(u,n)=>Number(await read(u,'eth_getTransactionCount',[c.executor,typeof n==='string'?n:E.toQuantity(n)]))
async function account(u,n){
 const tag=E.toQuantity(n)
 const [whype,usdc,native,nonce]=await Promise.all([...c.tokens.map(to=>read(u,'eth_call',[{to,data:erc.encodeFunctionData('balanceOf',[c.executor])},tag])),read(u,'eth_getBalance',[c.executor,tag]),at(u,n)])
 return {whype:String(BigInt(whype)),usdc:String(BigInt(usdc)),native:String(BigInt(native)),nonce:String(nonce)}
}
const digest=x=>E.getAddress(x)
async function addition(u,n,nonce){
 const b=await read(u,'eth_getBlockByNumber',[E.toQuantity(n),true])
 const matches=b.transactions.filter(t=>digest(t.from)===c.executor&&Number(t.nonce)===nonce)
 check(matches.length===1,'TX_COUNT')
 const t=matches[0]
 const receipt=await read(u,'eth_getTransactionReceipt',[t.hash])
 check(receipt.status==='0x1'&&receipt.blockHash===b.hash&&t.blockHash===b.hash&&t.hash===receipt.transactionHash&&
   digest(t.to)===c.router&&digest(receipt.to)===c.router&&digest(receipt.from)===c.executor&&BigInt(t.value)===0n&&
   Number(t.chainId)===99901&&Number(b.number)===n&&b.transactions[Number(receipt.transactionIndex)].hash===t.hash,'IDENTITY')
 const events=(contract,abi,name)=>receipt.logs.filter(e=>digest(e.address)===contract&&e.topics[0]===abi.getEvent(name).topicHash).map(e=>{
  check(!e.removed&&e.transactionHash===t.hash&&e.blockHash===b.hash,'LOG')
  return abi.parseLog(e).args
 })
 const settled=events(c.router,iface,'Settled'),s=settled[0]
 check(settled.length===1&&s.executor===c.executor&&s.executorFee>0n&&s.received>0n,'SETTLED')
 const flows=c.tokens.map(token=>events(token,erc,'Transfer'))
 const change=(xs,who)=>xs.reduce((n,t)=>n+(t.to===who?t.value:0n)-(t.from===who?t.value:0n),0n)
 const buy=change(flows[1],s.owner)<0n
 check(change(flows[+buy],s.owner)===-s.spent&&change(flows[+!buy],s.owner)===s.received&&
  change(flows[+buy],c.executor)===s.executorFee&&change(flows[+!buy],c.executor)===0n,'ASSET_DELTAS')
 const gas=BigInt(receipt.gasUsed),price=BigInt(receipt.effectiveGasPrice)
 check(gas<=BigInt(t.gas)&&BigInt(t.gas)<=1420000n&&price<=507000000n,'GAS')
 return {hash:t.hash,block:n,blockHash:b.hash,nonce,buy,spent:String(s.spent),received:String(s.received),
  poolFee:String(s.poolFee),fee:String(s.executorFee),gas:String(gas),price:String(price),cost:String(price*gas),confirmed:true}
}
async function run(){
 const baseline=require(process.argv[2])
 const cid=await pair(u=>read(u,'eth_chainId',[]));check(Number(cid)===99901,'CHAIN')
 const f=Math.min(...await Promise.all(providers.map(async u=>Number((await read(u,'eth_getBlockByNumber',['finalized',false])).number))))
 const n=Math.min(...await Promise.all(providers.map(async u=>Number((await read(u,'eth_getBlockByNumber',['latest',false])).number))))-5
 check(n>baseline.auditBlock&&n>=f,'STALE_RPC')
 const finalized={number:f,hash:await pair(async u=>(await read(u,'eth_getBlockByNumber',[E.toQuantity(f),false])).hash),balance:await pair(u=>account(u,f))}
 const anchor=await pair(async u=>(await read(u,'eth_getBlockByNumber',[E.toQuantity(n),false])).hash)
 const included=await pair(u=>account(u,n)),pending=await pair(u=>at(u,'pending'))
 console.log('HEAD2311',JSON.stringify({n,anchor,finalized,included,pending,priorBlock:baseline.auditBlock}))
 const rows=baseline.confirmedHistory.slice()
 check(rows.length===3&&Number(included.nonce)-rows.length<=6,'RANGE')
 const changes=[]
 for(let nonce=rows.length;nonce<Number(included.nonce);nonce++){
  let lo=Number(baseline.auditBlock),hi=n
  check(await pair(u=>at(u,lo))<=nonce,'EARLY')
  while(hi-lo>1){
   const m=Math.floor((lo+hi)/2)
   if(await at(providers[1],m)>nonce)hi=m;else lo=m
   await delay(160)
  }
  const prev=await pair(u=>at(u,hi-1)),next=await pair(u=>at(u,hi))
  console.log('SPAN2311',JSON.stringify({nonce,hi,prev,next}))
  check(prev<=nonce&&next>nonce,'NONCE_SPAN')
  const row=await pair(u=>addition(u,hi,nonce))
  console.log('ADDITION2311',JSON.stringify(row))
  row.stage=hi<=f?'FINALIZED':'INCLUDED'
  changes.push(row);rows.push(row)
 }
 check(Number(included.nonce)===pending,'PENDING_AHEAD')
 check(await pair(async u=>(await read(u,'eth_getBlockByNumber',[E.toQuantity(n),false])).hash)===anchor,'REORG')
 const complete=changes.every(r=>r.stage==='FINALIZED')
 const ledger=inventory(rows.filter(r=>r.block<=f),finalized.balance,finalized.balance.nonce)
 const observed=inventory(rows,included,String(pending))
 check(observed.nonce>=ledger.nonce,'INCLUSION')
 // Always separate the inclusion snapshot from finalized inventory.
 for(const row of changes)if(row.stage==='INCLUDED')row.confirmed=false
 const report={chain:99901,finalized,includedBlock:n,anchor,included,pending,changes,complete,observedCapacity:String(observed.capacity),
  capacity:complete?String(ledger.capacity):null,afterReserve:complete?String(ledger.afterBatchReserve):null,batchGap:complete?String(ledger.shortfall):null}
 console.log('FINAL_LEDGER2311',JSON.stringify(report))
 require('node:fs').writeFileSync('final-ledger.json',JSON.stringify(report,null,2))
}
run().catch(e=>{console.error(/^[A-Z0-9_]+$/.test(e.message)?e.message:'READ_FAILED');process.exitCode=1})
