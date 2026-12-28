'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {rate,active,control,proofFailure,marketCheck,sourceReady,attach,validateOffer}=require('./policy.cjs')
const c=require('../live239/release.json')
const {predict,encode}=require('../../vault/intent239.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const {cap,recycle,unwrap,net,batch}=require('../live2311/cost-policy.cjs')
const f=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const ledger=reconcile(f.records,f.balance,f.balance.nonce)
const fixture=()=>{
  const at=Date.now(),until=at+8500
  return {secretMarker:'never',chain:99901,units:['1200000','980000'],price:'507000000',at,until,
   router:'0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633',executorFees:['700000000000000','53900'],
   frame:{at,until,chain:99901,market:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6',height:100,hash:'0x'+'a'.repeat(64),
   plan:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',
   state:{target:'40000000000000000',whype:'10000000000000000',usdc:'700000',economicExposure:'10000000000000000',maxSize:'5000000000000000'},
   feed:{mark:'70000000',oracle:'70000000',depth:'1000000000000000000',spread:'1',volatility:'1',slippage:'1',time:String(Math.floor(at/1000)),funding:'0'}}}
 }

test('new gate has no implicit legacy authorization or generic header',()=>{
 a.equal(active({}),false)
 a.equal(active({AUTHORIZED_2312:'PROMMX_2312_SINGLE_LANE_1'}),false)
 const {changes,patch}=require('./stage.cjs')
 const {core,gate,entry}=changes(require('../live2311/stage-executor.cjs').changes)
 a.throws(()=>patch('modified','modified'),/EXECUTOR_SOURCE_DRIFT/)
 a.match(entry,/class Price2312A extends WorkerEntrypoint/)
 a.match(entry,/lane\(this.env\)/)
 a.match(gate[1][1],/403/)
 a.ok(core.some(([,code])=>code.includes('policy2312a:grant')))
 a.ok(!core.some(([,code])=>code.includes('eth_sendRawTransaction')))
})
test('no fee below coverage and no duplicated recycling costs',()=>{
 const p=501050000n
 const sale=rate(ledger,f.records,false,p),buy=rate(ledger,f.records,true,p)
 a.equal(sale.fee,sale.units*p+47898n*p)
 a.equal(buy.conversion,0n)
 a.equal(buy.fee,(buy.units*p*batch+net-1n)/net)
 a(sale.fee<684608283000000n&&buy.fee<53900n)
 for(const b of [false,true]){
  const q=n=>rate(ledger,f.records,b,n)
  a(q(500000000n).fee<q(p).fee&&q(p).fee<q(507000000n).fee)
  a.throws(()=>q(507000001n),/GAS_PRICE/)
  a.throws(()=>rate({...ledger,native:cap+recycle+unwrap-1n},f.records,b,p),/NO_NATIVE_COVERAGE/)
  a.throws(()=>rate(ledger,f.records.slice(0,2),b,p),/HISTORY/)
 }
})
test('pre-signature metering separates projection from authorized ceiling',()=>{
 const price=501050000n,n=670013n,l=(n*115n+99n)/100n,ceiling=l*price
 const g={estimate:n,price,limit:l,maxFee:price,ceiling,projected:n*price,chain:99901,legacy:false}
 const r=rate(ledger,f.records,false,price,ceiling,g)
 a.equal(r.rawProjection,n*price);a.notEqual(r.expected,ceiling)
 a.equal(r.expected,((n*r.utilizationPpm+999999n)/1000000n)*price)
 a(r.expected<r.rawProjection)
 const outliers=f.records.map(x=>x.nonce===11?{...x,gas:'860000'}:x)
 a(rate(ledger,outliers,false,price).utilizationPpm>=1000000n)
 a.throws(()=>rate(ledger,f.records,false,price,cap+1n),/GAS_CAP/)
 for(const change of [{chain:99801},{projected:ceiling},{limit:l+1n},{maxFee:price+1n}])
  a.throws(()=>rate(ledger,f.records,false,price,ceiling,{...g,...change}),/GAS_CAP/)
})
test('failure telemetry strips payload, respects retry hints and isolates sources',async()=>{
 let now=0
 const logs=[],r=control('DRPC',x=>logs.push(x),()=>now)
 const q={method:'eth_call',params:[{data:'0x7ecebe00DO_NOT_LOG'},'0x45']}
 r.signal([q],'RPC_THROTTLED',429,-32017,'8',23,2)
 a.equal(r.active(),8000)
 await a.rejects(r.run([q],()=>{}),/RPC_THROTTLED/)
 a.equal(control('PUBLICNODE').active(),0)
 a.deepEqual(logs[0].kinds,['nonce']);a(!JSON.stringify(logs).includes('DO_NOT_LOG'))
 now=8001;r.guard()
 for(const method of ['eth_sendRawTransaction','eth_sendTransaction','personal_sign'])
  await a.rejects(r.run([{method}],()=>{throw Error('transport')}),/READ_ONLY/)
})
test('concurrency shares only a matching pinned state and rebinds JSON RPC ids',async()=>{
 const r=control('DRPC')
 let n=0
 const call=(id,tag)=>r.run([{method:'eth_getBalance',params:[c.executor,tag],id}],async b=>{n++;return [{id:b[0].id,result:'0x1'}]})
 const rows=await Promise.all([call(1,'0x1'),call(2,'0x1'),call(3,'latest'),call(4,'latest')])
 a.equal(n,3);a.deepEqual(rows.flat().map(x=>x.id),[1,2,3,4])
})
test('proof busy, unknown 429 and precise quorum failure remain distinct',()=>{
 for(const [error,status,want] of [['BUSY',429,'BUSY'],['opaque',429,'SOURCE_UNAVAILABLE'],['SERVICE_UNAVAILABLE',429,'SOURCE_UNAVAILABLE'],['WRONG_CHAIN',429,'WRONG_CHAIN'],['RPC_KINETIQ_CALL_THROTTLED',409,'RPC_THROTTLED']]){
  const out=[],got=proofFailure({error,role:'reporter',stage:'gate',raw:'DO_NOT_LOG'},new Response(null,{status,headers:{'Retry-After':'5'}}),x=>out.push(x))
  a.equal(got.error,want);a.equal(got.retryAfterMs,5000)
  a(!JSON.stringify(out).includes('DO_NOT_LOG'))
 }
})
test('candle outage does not trip the quote source breaker',()=>{
 a.throws(()=>marketCheck('candles',new Response(null,{status:429,headers:{'Retry-After':'8'}}),100,()=>{}),/CANDLES_UNAVAILABLE/)
 sourceReady('live',101)
 a.throws(()=>sourceReady('candles',8099),/CANDLES_UNAVAILABLE/)
 sourceReady('candles',8100)
})
test('canonical queue admission binds current offer, owner, market, digest and expiry',async()=>{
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
 const views=attach({one,time:()=>now,enabled:()=>true,get:k=>store.get(k),put:(k,v)=>store.set(k,v),rpcs:[reader(),reader()],
  expenses:k=>k==='withdraw'?f.records.filter(x=>x.kind==='unwrap').map(x=>({...x,owner:c.executor,final:true,kind:'withdraw',gasCost:x.cost})):[],
  recent:()=>f.records.filter(x=>x.kind==='settle').map(x=>({...x,limit:undefined,done:true,executorFee:x.fee,gasCost:x.cost})),
  net:{head:async()=>({number:40000001,hash:offer.frame.hash,base:500000000n}),
   paired:async (rs,fn)=>{const [x,y]=await Promise.all(rs.map(fn));a.deepEqual(x,y);return x},
   balances:async()=>({gas:ledger.native,amounts:[[ledger.whype],[ledger.usdc]],nonce:ledger.nonce,pending:ledger.nonce})}})
 const q=await views.offer(offer)
 a.equal(q.policy,'2312A');a.equal(q.until,offer.until)
 const i={owner,trader,receiver:owner,market:c.amm,tokenIn:c.tokens[0],tokenOut:c.tokens[1],buy:false,size:String(1000000000000000n-BigInt(q.executorFees[0])),maxIn:'1000000000000000',minOut:'1',maxPoolFee:'1',
 executorFee:q.executorFees[0],nonce:'7',marketNonce:'3',validAfter:String(Math.floor(now/1000)),expires:String(Math.floor(now/1000)+300)}
 await a.rejects(views.admit({...i,nonce:'0'}),/FEE_POLICY/)
 await a.rejects(views.admit({...i,nonce:'6'}),/NONCE_CHANGED/)
 const concurrent=views.admit(i)
 now=at+2000
 const q2=await views.offer({...offer,frame:{...offer.frame,at:now,hash:'0x'+'b'.repeat(64),until:now+8500},until:now+8500})
 a.equal(q2.executorFees[0],q.executorFees[0])
 a.equal(q.gasEstimateWei[0],String(BigInt(q.units[0])*BigInt(q.price)))
 const grant=await concurrent
 a.equal(grant.anchor,q.frame.hash)
 a.equal(grant.until,q.until)
 a.equal((await views.admit(i)).at,at)
 a.equal(grant.digest,encode(c,i).digest)
 now=q.until
 await a.rejects(views.admit(i),/FEE_POLICY/)
 row={id:grant.digest,packet:JSON.stringify({policy2312a:grant})}
 a.deepEqual(views.queued(row.id),grant)
 a.throws(()=>views.reserve(),/GAS_RESERVED/)
 a(validateOffer(grant,i,now));a(!validateOffer(grant,{...i,minOut:'2'},now))
 a(!validateOffer(grant,i,at+300000))
})
