'use strict'
// Public, synthetic queue and ledger from the historical service test.
// Import the exact built ESM and use JSON round trips like the storage API.
const a=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const c=require('../live239/release.json')
const {predict,encode}=require('../../vault/intent239.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const f=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const ledger=reconcile(f.records,f.balance,f.balance.nonce)
const fixture=()=>{
  const at=Date.now(),until=at+8500
  return {chain:99901,units:['1200000','980000'],price:'507000000',at,until,
   router:'0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633',executorFees:['700000000000000','53900'],
   frame:{at,until,chain:99901,market:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6',height:100,hash:'0x'+'a'.repeat(64),
   plan:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',
   state:{target:'40000000000000000',whype:'10000000000000000',usdc:'700000',economicExposure:'10000000000000000',maxSize:'5000000000000000'},
   feed:{mark:'70000000',oracle:'70000000',depth:'1000000000000000000',spread:'1',volatility:'1',slippage:'1',time:String(Math.floor(at/1000)),funding:'0'}}}
 }
async function run(attach,buy){
 const offer=fixture(),store=new Map(),at=offer.at
 let row=null,now=at
 const owner='0x0000000000000000000000000000000000000001'
 const trader=predict(c.router,c.implementation,owner)
 const one=(query,id)=>query.includes('SELECT packet')&&id===row?.id?row:row&&query.includes('FROM queue')?row:null
 const reader=()=>({
  send:async()=>501050000n,getTransaction:async hash=>{
   const x=f.records.find(r=>r.hash===hash)
   return {hash,blockHash:x.blockHash,blockNumber:x.block,gasLimit:BigInt(x.limit),to:x.kind==='settle'?c.router:c.tokens[0],from:c.executor,chainId:99901n,nonce:x.nonce,value:0n}
  },
  getCode:async()=> '0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3',
  call:async()=> '0x'+'7'.padStart(64,'0'),
  getTransactionReceipt:async hash=>{const x=f.records.find(r=>r.hash===hash);return {hash,status:1,from:c.executor,blockHash:x.blockHash,index:0,fee:BigInt(x.cost),gasUsed:BigInt(x.gas)}},
  getBlock:async n=>{const x=f.records.find(r=>r.block===n);return {number:n==='finalized'?40000000:n,hash:x?.blockHash||offer.frame.hash,transactions:[x?.hash]}}
 })
 const views=attach({one,time:()=>now,enabled:()=>true,get:k=>store.get(k),put:(k,v)=>store.set(k,JSON.parse(JSON.stringify(v))),rpcs:[reader(),reader()],
  expenses:k=>k==='withdraw'?f.records.filter(x=>x.kind==='unwrap').map(x=>({...x,owner:c.executor,final:true,kind:'withdraw',gasCost:x.cost})):[],
  recent:()=>f.records.filter(x=>x.kind==='settle').map(x=>({...x,limit:undefined,done:true,executorFee:x.fee,gasCost:x.cost})),
  net:{head:async()=>({number:40000001,hash:offer.frame.hash,base:500000000n}),
   paired:async (rs,fn)=>{const [x,y]=await Promise.all(rs.map(fn));a.deepEqual(x,y);return x},
   balances:async()=>({gas:ledger.native,amounts:[[ledger.whype],[ledger.usdc]],nonce:ledger.nonce,pending:ledger.nonce})}})
 const q=await views.offer(offer)
 a.equal(q.policy,'2312A');a.equal(q.until,offer.until)
 const i={owner,trader,receiver:owner,market:c.amm,tokenIn:c.tokens[0],tokenOut:c.tokens[1],buy:false,size:String(1000000000000000n-BigInt(q.executorFees[0])),maxIn:'1000000000000000',minOut:'1',maxPoolFee:'1',
 const fee=q.executorFees[+buy]
 a.equal(q.renewal,1)
 const size=buy?'600000000000000':String(1000000000000000n-BigInt(fee))
 const i={owner,trader,receiver:owner,market:c.amm,tokenIn:c.tokens[+buy],tokenOut:c.tokens[+!buy],buy,size,maxIn:buy?'90000':'1000000000000000',
  minOut:buy?size:'42000',maxPoolFee:'54',executorFee:fee,nonce:'7',marketNonce:'3',
  validAfter:String(Math.floor(now/1000)),expires:String(Math.floor(now/1000)+300)}
 const digest=encode(c,i).digest
 now=at+35000
 await a.rejects(views.admit(i),/FEE_POLICY/)
 const until=now+8500
 const current=await views.offer({...offer,at:now,until,frame:{...offer.frame,at:now,until,height:115,hash:'0x'+'b'.repeat(64),
  feed:{...offer.frame.feed,time:String(Math.floor(now/1000))}}})
 a.equal(current.executorFees[+buy],fee)
 await a.rejects(views.admit({...i,maxPoolFee:'1'}),/NEW_CONSENT_REQUIRED/)
 const grant=await views.admit(i)
 a.equal(grant.digest,digest);a.equal(grant.origin.at,at);a.equal(grant.origin.until,offer.until)
 a.equal(grant.until,until);a.equal(grant.accepted,now)
 a(views.validate(grant,i));a(!views.validate({...grant,accepted:until},i))
 row={id:digest,packet:JSON.stringify({policy2312a:grant})}
 now+=20000
 a(views.validate(views.queued(digest),i))
 a.throws(()=>views.reserve(),/GAS_RESERVED/)
 a(!views.validate(grant,{...i,marketNonce:'4'}))
 now=at+300000
 a(!views.validate(grant,i))
 console.log('BUILT_POLICY_LOCAL_ONLY',buy?'BUY':'SELL','FRESH_GRANT_OK')
}
;(async()=>{
 const {default:P}=await import(pathToFileURL(process.argv[2]))
 await run(P.attach,false)
 await run(P.attach,true)
})().catch(e=>{console.error('BUILT_POLICY_CHECK_FAILED',e.code||String(e.message).slice(0,50),e.stack.split('\n').filter(x=>x.includes('built-grant.cjs:')).slice(0,4));process.exitCode=1})
