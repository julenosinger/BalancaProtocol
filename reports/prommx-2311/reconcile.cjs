'use strict'
const E=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual}=require('node:util')
const {erc,iface}=require('../../vault/intent239.cjs')
const {inventory,check}=require('../../automation/live2311/cost-policy.cjs')
const c=require('../../automation/live239/release.json')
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
async function readConversion(u,n){
 const block=await read(u,'eth_getBlockByNumber',[E.toQuantity(n),true])
 const found=block.transactions.filter(tx=>digest(tx.from)===c.executor&&Number(tx.nonce)===6)
 check(found.length===1,'COUNT')
 const tx=found[0],r=await read(u,'eth_getTransactionReceipt',[tx.hash])
 const before=await account(u,n-1),after=await account(u,n)
 const price=BigInt(r.effectiveGasPrice),gas=BigInt(r.gasUsed),cost=price*gas
 check(tx.hash===r.transactionHash&&r.status==='0x1'&&r.blockHash===block.hash&&tx.blockHash===block.hash&&Number(block.number)===n&&Number(tx.chainId)===99901&&
  block.transactions[Number(r.transactionIndex)].hash===tx.hash&&digest(r.from)===c.executor&&digest(r.to)===digest(tx.to)&&BigInt(tx.value)===0n,'INCLUSION')
 const abi=new E.Interface(['function withdraw(uint256)','event Withdrawal(address indexed src,uint256 wad)','event Transfer(address indexed from,address indexed to,uint256 value)'])
 const value=BigInt(before.whype)-BigInt(after.whype)
 const logs=r.logs.filter(l=>digest(l.address)===c.tokens[0]).map(l=>{
  check(l.blockHash===block.hash&&l.transactionHash===tx.hash&&!l.removed,'LOG')
  return abi.parseLog(l)
 })
 const withdrawals=logs.filter(e=>e?.name==='Withdrawal'&&e.args.src===c.executor&&e.args.wad===value)
 const burns=logs.filter(e=>e?.name==='Transfer'&&e.args.from===c.executor&&e.args.to===E.ZeroAddress&&e.args.value===value)
 console.log('RECEIPT2311',JSON.stringify({hash:tx.hash,to:tx.to,selector:tx.input.slice(0,10),gas:String(gas),price:String(price),events:logs.map(e=>e?.name),before,after}))
 check(digest(tx.to)===c.tokens[0]&&value>0n&&tx.input===abi.encodeFunctionData('withdraw',[value])&&(withdrawals.length===1||burns.length===1),'WITHDRAWAL')
 check(before.nonce==='6'&&after.nonce==='7'&&before.usdc===after.usdc&&BigInt(before.native)+value===BigInt(after.native)+cost,'DELTA')
 check(gas<=BigInt(tx.gas)&&cost<=60000000000000n,'ACTUAL_COST')
 return {hash:tx.hash,block:n,blockHash:block.hash,contract:digest(tx.to),nonce:6,action:'WHYPE.withdraw',value:String(value),
   before,after,gas:String(gas),price:String(price),gasLimit:String(BigInt(tx.gas)),priceLimit:String(BigInt(tx.maxFeePerGas??tx.gasPrice)),cost:String(cost),net:String(value-cost),
   withdrawals:withdrawals.length,burns:burns.length}
}
async function run(){
 const previous=require(process.argv[2])
 check(Number(await pair(u=>read(u,'eth_chainId')))===99901,'CHAIN')
 const head=async t=>Math.min(...await Promise.all(providers.map(async u=>Number((await read(u,'eth_getBlockByNumber',[t,false])).number))))
 const f=await head('finalized'),n=(await head('latest'))-5
 check(n>=32476984&&f>=32471215,'STALE')
 const anchor=async number=>({number,hash:await pair(async u=>(await read(u,'eth_getBlockByNumber',[E.toQuantity(number),false])).hash),balance:await pair(u=>account(u,number))})
 const finalized=await anchor(f),included=await anchor(n)
 const changes=[]
 for(const old of previous.changes){
  const row=await pair(u=>addition(u,old.block,old.nonce))
  check(row.hash===old.hash&&row.blockHash===old.blockHash&&row.block<=f,'REORG')
  changes.push({...row,stage:'FINALIZED'})
 }
 const conversion=await pair(u=>readConversion(u,32476984))
 check(isDeepStrictEqual(conversion.before,previous.included),'FEE_BASE')
 conversion.stage=f>=conversion.block?'FINALIZED':'INCLUDED'
 const pending=await pair(u=>at(u,'pending'))
 check(isDeepStrictEqual(await anchor(n),included)&&isDeepStrictEqual(await anchor(f),finalized),'ANCHOR')
 const matched=pending===7&&isDeepStrictEqual(included.balance,conversion.after)&&isDeepStrictEqual(finalized.balance,conversion.stage==='FINALIZED'?conversion.after:conversion.before)
 const report={chain:99901,finalized,included,changes,conversion,pending,matched}
 console.log('UPDATED2311',JSON.stringify(report))
 require('node:fs').writeFileSync('receipts.json',JSON.stringify(report,null,2))
}
run().catch(e=>{console.error(/^[A-Z0-9_]+$/.test(e.message)?e.message:'READ_FAILED');process.exitCode=1})
