'use strict'
// No key, network, transaction or running service required. The same suite
// can target the compiled policy via PROMMX_DISCOVERY_MODULE in CI.
const a=require('node:assert/strict')
const {test}=require('node:test')
const {pathToFileURL}=require('node:url')
const c=require('../live239/release.json')
const {predict,encode}=require('../../vault/intent239.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const f=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const ledger=reconcile(f.records,f.balance,f.balance.nonce)
const epoch=1900000000000
const head={number:40000001,time:epoch/1000,base:500000000n,hash:'0x'+'b'.repeat(64)}
const moduleUnderTest=async()=>process.env.PROMMX_DISCOVERY_MODULE?
 (await import(pathToFileURL(process.env.PROMMX_DISCOVERY_MODULE))).default:require('./policy.cjs')
const offer={chain:c.chain,router:c.router,at:epoch,until:epoch+12000,executorFees:['700000000000000','53900'],
 frame:{chain:c.chain,plan:c.planHash,market:c.amm,at:epoch,until:epoch+12000,height:head.number,hash:head.hash,
  state:{target:'40000000000000000',whype:'10000000000000000',usdc:'700000',economicExposure:'10000000000000000',maxSize:c.maxSize},
  feed:{mark:'70000000',oracle:'70000000',depth:'1000000000000000000',spread:'1',volatility:'1',slippage:'1',time:String(head.time),funding:'0'}}}
function fixture(attach){
 const storage=new Map()
 for(const x of f.records){
  if(x.kind==='unwrap')storage.set('aux2311a/'+x.hash,{anchor:x.blockHash,cost:x.cost,gas:x.gas})
  else storage.set('2312a/limit/'+x.hash,{anchor:x.blockHash,limit:x.limit})
 }
 const state={now:epoch+100,heads:0,full:0,gas:0,paired:0,token:0,auth:0,txNonce:0,
  price:501050000n,pending:Number(ledger.nonce),canonical:true,authNonce:7}
 const word=x=>'0x'+x.toString(16).padStart(64,'0')
 const rpc=()=>({
  send:async m=>{a.equal(m,'eth_gasPrice');state.gas++;return state.price},
  getBalance:async(owner,h)=>{a.equal(owner,c.executor);a.equal(h,head.number);return ledger.native},
  getTransactionCount:async(owner,h)=>{
   a.equal(owner,c.executor);a(h===head.number||h==='pending');state.txNonce++
   return h==='pending'?state.pending:Number(ledger.nonce)
  },
  getBlock:async n=>{
   a.equal(n,head.number)
   return {number:n,hash:state.canonical?head.hash:'0x'+'e'.repeat(64),timestamp:head.time}
  },
  getCode:async()=> '0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3',
  call:async({to,data,blockTag})=>{
   a.equal(blockTag,head.number)
   if(to===c.router){a.match(data,/^0x7ecebe00/);state.auth++;return word(state.authNonce)}
   a(c.tokens.includes(to));a.match(data,/^0x70a08231/);state.token++
   return word(to===c.tokens[0]?ledger.whype:ledger.usdc)
  }
 })
 const net={
  head:async()=>{state.heads++;return {...head}},
  paired:async(rs,fn)=>{
   state.paired++
   a.equal(rs.length,2);a.notEqual(rs[0],rs[1])
   const [x,y]=await Promise.all(rs.map(fn))
   a.deepEqual(x,y)
   return x
  },
  balances:async()=>{
   state.full++
   return {gas:ledger.native,nonce:ledger.nonce,pending:state.pending,amounts:[[ledger.whype],[ledger.usdc]]}
  }
 }
 const books=attach({net,time:()=>state.now,enabled:()=>true,rpcs:[rpc(),rpc()],one:()=>null,
  get:k=>storage.get(k),put:(k,v)=>storage.set(k,JSON.parse(JSON.stringify(v))),
  recent:()=>f.records.filter(x=>x.kind==='settle').map(x=>({...x,limit:undefined,done:true,executorFee:x.fee,gasCost:x.cost})),
  expenses:k=>k==='withdraw'?f.records.filter(x=>x.kind==='unwrap').map(x=>({...x,owner:c.executor,final:true,kind:'withdraw',gasCost:x.cost})):[]})
 return {state,books,storage}
}
for(const buy of [false,true])test('paired discovery matches full tariff and admission always rechecks '+(buy?'buy':'sale'),async()=>{
 const {attach}=await moduleUnderTest(),{books,state}=fixture(attach)
 const base=await fixture(attach).books.offer(offer)
 books.rememberHead(head,offer.frame)
 const q=await books.offer(offer)
 a.deepEqual(q,base)
 a.equal(state.heads,0);a.equal(state.full,0);a.equal(state.token,4)
 a.equal(state.gas,2);a.equal(state.paired,1);a.equal(state.txNonce,4)
 const owner='0x0000000000000000000000000000000000000001'
 const fee=q.executorFees[+buy],size=buy?'600000000000000':String(1000000000000000n-BigInt(fee))
 const i={owner,trader:predict(c.router,c.implementation,owner),receiver:owner,market:c.amm,
  tokenIn:c.tokens[+buy],tokenOut:c.tokens[+!buy],buy,size,maxIn:buy?'90000':'1000000000000000',
  minOut:buy?size:'42000',maxPoolFee:'54',executorFee:fee,nonce:'7',marketNonce:'3',
  validAfter:String(head.time),expires:String(head.time+300)}
 // Even a new hint already present at admission must never skip the full audit.
 books.rememberHead(head,offer.frame)
 const grant=await books.admit(i)
 a.equal(grant.digest,encode(c,i).digest)
 a.equal(state.full,1);a.equal(state.heads,1);a.equal(state.auth,2);a.equal(state.gas,4)
 state.authNonce=8
 await a.rejects(books.admit(i),/NONCE_CHANGED/)
 a.equal(state.full,2);a.equal(state.heads,2)
})
test('discovery rejects noncanonical balances and pending costs without silently retrying a full snapshot',async()=>{
 const {attach}=await moduleUnderTest()
 for(const reorg of [true,false]){
  const {state,books,storage}=fixture(attach)
  if(reorg)state.canonical=false
  else state.pending++
  books.rememberHead(head,offer.frame)
  await a.rejects(books.offer(offer),reorg?/STATE_CHANGED/:/NONCE/)
  a.equal(state.full,0);a.equal(state.heads,0)
  a(![...storage.keys()].some(k=>k.startsWith('2312a/offer/')||k.startsWith('2312a/issued/')))
 }
})
test('gas is read anew even inside the short paired window, stale head falls back to full verification',async()=>{
 const {attach}=await moduleUnderTest(),{state,books}=fixture(attach)
 books.rememberHead(head,offer.frame)
 const a1=await books.offer(offer)
 state.price+=1000n
 books.rememberHead(head,offer.frame)
 const a2=await books.offer(offer)
 a.notEqual(a1.price,a2.price);a.equal(state.gas,4)
 a.equal(state.full,0)
 books.rememberHead(head,offer.frame)
 state.now+=1600
 await books.offer(offer)
 a.equal(state.gas,6);a.equal(state.heads,1);a.equal(state.full,1)
})
