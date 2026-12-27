'use strict'
// This module is bundled separately. No signer or network transport of its own.
const {settleCaps,auxCaps,cap,unwrap,recycle,batch,floor,check}=require('./cost-policy.cjs')
const {coverage,reconcile,schedule}=require('./ledger2311a.cjs')
const gas=require('../../vault/gas2311.cjs')
const price=require('../live239/execution-price.cjs')
const c=require('../live239/release.json')
const max=(a,b)=>a>b?a:b
const pending="stage IN ('QUEUED','PREPARING','PENDING','UNCERTAIN','INCLUDED')"
function exclusive(one){
 check(!one('SELECT id FROM queue WHERE '+pending+' LIMIT 1'),'GAS_RESERVED')
 check(!one("SELECT k FROM journal WHERE (k LIKE 'withdraw/%' OR k LIKE 'batch/%') AND json_extract(body,'$.final')=0 LIMIT 1"),'AUX_PENDING')
}
function activate(env,approved){
 if(env.AUTHORIZED_2311A==null)return false
 check(approved&&env.AUTHORIZED_2311A==='PROMMX_2311A_SINGLE_LANE_V1','AUTHORIZATION')
 return true
}
async function envelope(readers,call,aux=false,previous=null){
 check(readers.length===2&&readers[0]!==readers[1]&&call.from===c.executor&&BigInt(call.value??0)===0n&&
  (aux?c.tokens.includes(call.to):call.to===c.router),'GAS_SCOPE')
 const g=await gas.quote({chain:c.chain,tx:{...call,value:'0x0'},rpc:readers.map(r=>(m,p)=>r.send(m,p)),
  ...aux?auxCaps:settleCaps,capWei:aux?unwrap:cap})
 check(!g.legacy,'GAS_FORMAT')
 if(previous)gas.within(previous,g)
 return g
}
const terms=g=>({gasLimit:BigInt(g.limit),maxFeePerGas:BigInt(g.maxFee),maxPriorityFeePerGas:BigInt(g.priority)})
function afterBuy(frame,i,now){
 if(!i.buy)return
 const n=BigInt(i.size),available=BigInt(frame.state.whype),exposure=BigInt(frame.state.economicExposure)
 check(available>=floor+n&&exposure>=n,'RESERVE_FOR_RECYCLE')
 const after={...frame,state:{...frame.state,whype:String(available-n),economicExposure:String(exposure-n)}}
 check(price.fundedSize(after,batch,floor,now)>=floor,'BATCH_AFTER_SWAP')
}
function attach({get,put,one,net,rpcs,expenses,recent,time,enabled}){
 const finalized=async x=>{
  const cached=get('aux2311a/'+x.hash)
  if(cached&&cached.anchor===x.blockHash&&cached.cost===x.gasCost)return cached.gas
  const gas=await net.paired(rpcs,async r=>{
   const [receipt,block,f,t]=await Promise.all([r.getTransactionReceipt(x.hash),r.getBlock(x.block),r.getBlock('finalized'),r.getTransaction(x.hash)])
   check(receipt?.status===1&&receipt.hash===x.hash&&receipt.from===c.executor&&receipt.blockHash===x.blockHash&&
    block.hash===x.blockHash&&block.transactions[receipt.index]===x.hash&&f.number>=block.number&&
    t.hash===x.hash&&t.chainId===99901n&&t.nonce===x.nonce&&t.from===c.executor&&t.value===0n&&
    t.to===c.tokens[+(x.kind==='approve')]&&String(receipt.fee)===x.gasCost,'AUX_RECEIPT')
   return String(receipt.gasUsed)
  })
  put('aux2311a/'+x.hash,{anchor:x.blockHash,cost:x.gasCost,gas})
  return gas
 }
 async function snapshot(b){
  const swaps=recent().map(x=>{
   check(x.done===true,'FILL')
   return {...x,confirmed:true,kind:x.recycle?'batch':'settle',fee:x.executorFee,cost:x.gasCost,spent:x.paid}
  })
  const aux=await Promise.all([...expenses('batch'),...expenses('withdraw')].map(async x=>{
   check(x.owner===c.executor&&x.final===true&&['approve','withdraw'].includes(x.kind),'AUX_OWNER')
   return {...x,confirmed:true,kind:x.kind==='approve'?'approve':'unwrap',gas:await finalized(x),cost:x.gasCost}
  }))
  const rows=swaps.concat(aux).sort((a,b)=>a.block-b.block)
  rows.forEach((x,j)=>{
   // Historical fills lacked executor nonces. The single writer emits one
   // transaction per block at most. Stop if the order is ambiguous.
   check((j===0||rows[j-1].block<x.block)&&(x.nonce==null||x.nonce===j),'HISTORY_ORDER')
   x.nonce=j
  })
  const s=await net.balances(rpcs,c.executor,b)
  return reconcile(rows,{native:String(s.gas),whype:String(s.amounts[0][0]),usdc:String(s.amounts[1][0]),nonce:String(s.nonce)},String(s.pending))
 }
 // A validated snapshot is only reusable for unsigned discovery, for up
 // to 30 seconds, with matching two-RPC native balance. Admission and
 // pre-signature protection always take a new snapshot regardless.
 let discovery=null
 async function offer(b,frame,balance){
  const reusable=discovery&&time()-discovery.at<30000&&discovery.ledger.native===balance
  const [ledger,prices]=await Promise.all([reusable?discovery.ledger:snapshot(b),
   Promise.all(rpcs.map(async r=>BigInt(await r.send('eth_gasPrice',[]))))])
  check(ledger.native===balance,'STATE_CHANGED')
  if(!reusable)discovery={at:time(),ledger}
  const at=time()
  price.validate(frame,at)
  const size=price.fundedSize(frame,batch,floor,at)
  check(frame.until>at+500&&prices.every(x=>x>0n),'OFFER_WINDOW')
  return {...schedule(ledger,max(b.base,prices.reduce(max))),at,until:frame.until,size:String(size)}
 }
 async function precheck(i){
  const ledger=await snapshot(await net.head(rpcs))
  // Only the existing lane writes the QUEUED row. That row is the durable
  // reservation. The synchronous fence immediately before INSERT is final.
  check(coverage(ledger,i.buy,1n,cap).required<=BigInt(i.executorFee),'NEW_CONSENT_REQUIRED')
  return ledger.nonce
 }
 async function guard(call,g,nonce,previous=null){
  const [left,right]=await Promise.all(rpcs.map(async r=>{
   const [latest,pending,balance]=await Promise.all([r.getTransactionCount(c.executor,'latest'),
    r.getTransactionCount(c.executor,'pending'),r.getBalance(c.executor)])
   check(latest===nonce&&pending===nonce&&balance>=BigInt((previous??g).ceiling),'NONCE_OR_FUNDS')
   return balance
  }))
  check(left===right&&enabled(),'STATE_CHANGED')
  if(call.to===c.router)check(left>=cap+recycle+unwrap||get('recycle'),'NO_NATIVE_COVERAGE')
 }
 async function meter(call,nonce,previous=null){
  const g=await envelope(rpcs,call,call.to!==c.router,previous)
  await guard(call,g,nonce,previous)
  return g
 }
 async function protect(i,frame,g,balance,id){
  const ledger=await snapshot(await net.head(rpcs))
  check(ledger.native===balance,'STATE_CHANGED')
  afterBuy(frame,i,time())
  const need=coverage(ledger,i.buy,BigInt(g.projected),BigInt(g.ceiling))
  check(need.required<=BigInt(i.executorFee),'NEW_CONSENT_REQUIRED')
  put('meter2311a/'+id,{nonce:ledger.nonce,fee:i.executorFee,required:need.required,at:time(),gas:g})
 }
 return {offer,precheck,protect,meter,terms,reserve:()=>exclusive(one),snapshot}
}
module.exports={activate,attach,exclusive,envelope,terms,afterBuy}
