'use strict'
// Independent public RPC audit. Signed requests, private storage and writes are out of scope.
const E=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual}=require('node:util')
const {erc,iface,encode,predict}=require('../../vault/intent239.cjs')
const {check,settleCaps,auxCaps}=require('../live2311/cost-policy.cjs')
const {reconcile,schedule}=require('../live2311/ledger2311a.cjs')
const {verifyEvents}=require('../settlement239/relay.cjs')
const c=require('../live239/release.json')
const amm=require('../v5/compiler232.json').AtomicAMM.abi
const execute=new E.Interface([{type:'function',name:'execute',stateMutability:'nonpayable',outputs:[{type:'bytes32'}],
 inputs:[...JSON.parse(iface.getFunction('validate').format('json')).inputs,...amm.find(x=>x.type==='function'&&x.name==='swapAtomic').inputs]}])
const wrap=new E.Interface(['function withdraw(uint256)'])
const known=[
 ...require('../../reports/prommx-2310/evidence.json').historical.map(x=>[x.block,x.hash]),
 [32412105,'0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b'],
 [32466093,'0x46cf78478d5d2932e677408ae81d6d85fd0108fbaa68e9b1648356c75a549df1'],
 [32470612,'0xe0e02bf4837c5b43b5464aef88f1ad3e72bdcf9b96db53d3342bea3e75e9a374'],
 [32471215,'0x874671728d527d7871d085cb0f4b3f64e62cd0e1ccaeb83beea1e77e5a3f602c'],
 [32476984,'0x586943cb52e03a43357ac407e3f09ac6e40981a0243f92eb6be78874dda4fa2f'],
 [32560773,'0xd939668d9629c398768e5b7880c3d141e340f0c98ab598ae4b2813bcc37759c2'],
 [32568266,'0x9d4e40ac43cc0a5326bc43648617225878f670b3de5749a4d4b074227e807474'],
 [32734738,'0x716141aed88b30f13a7112ec758cea8b33a2594d15e66709d5c5c2afcb49d89d'],
 [32735691,'0x5a3b519ad01c30b6bf785149abd23f9c0c52d21e00d5d5ef7e1ae8fee03b6d20'],
 [32749049,'0xf02f30c331ec3948389a8ed7ab30daecbc1b7f41fcb1159dd74298eb783b89ca'],
 [32751108,'0xcc345cc01d081482dced555cf516cc673e92bffcff911582854e61a1db9e1414']
]
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const providers=['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org']
let seq=0
async function read(url,method,params=[]){
 check(['eth_chainId','eth_gasPrice','eth_getBalance','eth_call','eth_getTransactionByHash','eth_getTransactionCount','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(method),'RPC_METHOD')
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
 const b=await read(u,'eth_getBlockByNumber',[E.toQuantity(n),!known[nonce]])
 const t=known[nonce]?await read(u,'eth_getTransactionByHash',[known[nonce][1]]):
  b.transactions.find(x=>digest(x.from)===c.executor&&Number(x.nonce)===nonce)
 check(t&&digest(t.from)===c.executor&&Number(t.nonce)===nonce&&Number(t.blockNumber)===n,'TX_COUNT')
 const receipt=await read(u,'eth_getTransactionReceipt',[t.hash])
 const atIndex=b.transactions[Number(receipt.transactionIndex)]
 check(receipt.status==='0x1'&&receipt.blockHash===b.hash&&t.blockHash===b.hash&&t.hash===receipt.transactionHash&&
   t.hash===(known[nonce]?.[1]??atIndex.hash)&&digest(t.to)===digest(receipt.to)&&digest(receipt.from)===c.executor&&BigInt(t.value)===0n&&
   Number(t.chainId)===99901&&Number(b.number)===n&&(atIndex.hash??atIndex)===t.hash,'IDENTITY')
 const to=digest(t.to),settlement=to===c.router
 const {capPrice,capUnits}=settlement?settleCaps:auxCaps
 const gas=BigInt(receipt.gasUsed),price=BigInt(receipt.effectiveGasPrice),limit=BigInt(t.gas),maxFee=BigInt(t.maxFeePerGas)
 check(Number(t.type)===2&&gas>0n&&gas<=limit&&limit<=capUnits&&price>0n&&price<=maxFee&&maxFee<=capPrice,'GAS')
 const row={hash:t.hash,block:n,blockHash:b.hash,nonce,gas:String(gas),price:String(price),cost:String(price*gas),
  limit:String(limit),maxFee:String(maxFee),priority:String(BigInt(t.maxPriorityFeePerGas)),ceiling:String(limit*maxFee)}
 for(const e of receipt.logs)check(!e.removed&&e.transactionHash===t.hash&&e.blockHash===b.hash,'LOG')
 if(settlement){
  const [intent,,order,source,,proofs]=execute.decodeFunctionData('execute',t.input)
  const i=Object.fromEntries(Object.entries(intent.toObject()).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))
  const id=encode(c,i).digest
  check(order.buy===i.buy&&order.trader===i.trader&&order.size===intent.size&&order.nonce===intent.marketNonce&&
    order.maxIn+intent.executorFee<=intent.maxIn&&order.minOut>=intent.minOut&&order.deadline<=intent.expires&&
    intent.validAfter<=BigInt(b.timestamp)&&BigInt(b.timestamp)<intent.expires&&BigInt(b.timestamp)<=order.deadline&&
    source.sourceChain===999n&&source.asset===159n&&proofs.length===4&&new Set(proofs).size===4,'EXECUTION_LIMITS')
  const r=verifyEvents(c,i,id,{...receipt,from:c.executor})
  return {...row,kind:i.owner===c.executor?'batch':'settle',buy:i.buy,spent:r.paid,received:r.received,poolFee:r.poolFee,fee:r.executorFee}
 }
 const events=(token,name)=>receipt.logs.filter(e=>digest(e.address)===token&&e.topics[0]===erc.getEvent(name).topicHash).map(e=>erc.parseLog(e).args)
 if(to===c.tokens[0]){
  const [amount]=wrap.decodeFunctionData('withdraw',t.input)
  const burns=events(to,'Transfer')
  check(t.input===wrap.encodeFunctionData('withdraw',[amount])&&burns.length===1&&burns[0].from===c.executor&&
   burns[0].to===E.ZeroAddress&&burns[0].value===amount,'UNWRAP_BURN')
  if(nonce===6)check(amount===1370642757000000n&&price*gas===23996898000000n,'KNOWN_UNWRAP')
  return {...row,kind:'unwrap',amount:String(amount),net:String(amount-price*gas)}
 }
 check(to===c.tokens[1],'UNSUPPORTED_TRANSACTION')
 const [who,amount]=erc.decodeFunctionData('approve',t.input)
 const approvals=events(to,'Approval')
 check(who===predict(c.router,c.implementation,c.executor)&&t.input===erc.encodeFunctionData('approve',[who,amount])&&
   approvals.length===1&&approvals[0].owner===c.executor&&approvals[0].spender===who&&approvals[0].value===amount,'APPROVAL')
 return {...row,kind:'approve',amount:String(amount)}
}
const json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,2)
const header=async n=>pair(async u=>{
 const b=await read(u,'eth_getBlockByNumber',[E.toQuantity(n),false])
 check(Number(b.number)===n&&E.isHexString(b.hash,32),'BLOCK')
 return b.hash
})
async function run(){
 check(Number(await pair(u=>read(u,'eth_chainId')))===99901,'CHAIN')
 const height=async tag=>Math.min(...await Promise.all(providers.map(async u=>Number((await read(u,'eth_getBlockByNumber',[tag,false])).number))))
 const f=await height('finalized'),n=await height('latest')
 check(n>=known.at(-1)[0]&&n>=f,'STALE_RPC')
 const finalized={number:f,hash:await header(f),balance:await pair(u=>account(u,f))}
 const anchor=await header(n),included=await pair(u=>account(u,n)),pending=await pair(u=>at(u,'pending'))
 console.log('HEAD2311A',JSON.stringify({n,anchor,finalized,included,pending}))
 const changes=[]
 check(+included.nonce>=known.length&&+included.nonce<=known.length+24,'RANGE')
 for(let nonce=0;nonce<+included.nonce;nonce++){
  let hi=known[nonce]?.[0]??n
  if(!known[nonce]){
   let lo=changes.at(-1).block-1
   while(hi-lo>1){
    const m=Math.floor((lo+hi)/2)
    if(await at(providers[1],m)>nonce)hi=m;else lo=m
    await delay(160)
   }
   check(await pair(u=>at(u,hi-1))<=nonce&&await pair(u=>at(u,hi))>nonce,'NONCE_SPAN')
  }
  const row=await pair(u=>addition(u,hi,nonce))
  row.confirmed=hi<=f
  row.stage=row.confirmed?'FINALIZED':'INCLUDED'
  changes.push(row)
  console.log('ADDITION2311A',JSON.stringify(row))
  await delay(220)
 }
 check(await header(n)===anchor&&await header(f)===finalized.hash,'REORG')
 const ledger=reconcile(changes.filter(r=>r.confirmed),finalized.balance,finalized.balance.nonce)
 // Compare the included account separately. Never credit unsettled tokens.
 const provisional=reconcile(changes.map(r=>({...r,confirmed:true})),included,included.nonce)
 const complete=changes.every(r=>r.confirmed)&&String(pending)===included.nonce
 const gasPrices=await Promise.all(providers.map(async u=>String(BigInt(await read(u,'eth_gasPrice')))))
 let illustrative
 if(complete)try{illustrative=schedule(ledger,gasPrices.map(BigInt).reduce((a,b)=>a>b?a:b))}
 catch(e){illustrative={blocked:e.message}}
 const report={chain:99901,providers,finalized,includedBlock:n,anchor,included,pending,changes,complete,ledger,
  includedNative:provisional.native,gasPrices,illustrative,executable:false,privateQueue:'NOT_QUERIED',authorizedSpend:null,
  capacity:complete?String(ledger.afterReserve):null}
 console.log('LEDGER2311A',json({...report,changes:changes.length}))
 require('node:fs').writeFileSync('final-ledger.json',json(report))
}
run().catch(e=>{console.error(/^[A-Z0-9_]+$/.test(e.message)?e.message:'READ_FAILED');process.exitCode=1})
