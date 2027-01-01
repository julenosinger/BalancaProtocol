'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {identity,deliver,reconcile,checkFrame}=require('./client.cjs')
const pool='0x'+'11'.repeat(20),owner='0x'+'22'.repeat(20),market='0x'+'33'.repeat(32)
const cfg={chain:99801,pool,owner,market}
const map=new Map()
const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
const hash='0x'+'01'.repeat(32),digest='0x'+'02'.repeat(32),key=identity(cfg)
test('no fallback across a chain, market, contract or account',()=>{
 for(const other of [{chain:99901},{market:hash},{pool:owner},{owner:pool}])a.notEqual(key,identity({...cfg,...other}))
 a.throws(()=>identity({...cfg,chain:999}))
})
for(const delay of [5,12,16,35,60,120,180]) test('wallet delay '+delay+'s',()=>{
 const read=()=>checkFrame({observed:10,validUntil:25},BigInt(10+delay))
 if(delay>15) a.throws(read,/Expired/)
 else a.doesNotThrow(read)
})
test('timeout never retransmits and requires agreement on intent, receipt and block',async()=>{
 let calls=0
 const send=async()=>{calls++;throw Error('lost response')}
 await a.rejects(deliver({store,key,digest,send}),/lost response/)
 await a.rejects(deliver({store,key,digest,send}),/Reconcile/)
 a.equal(calls,1)
 const r={source:'first',digest,hash,gas:1n,cost:5n,block:hash,revision:3n,kind:'swap'}
 for(const diff of [{gas:2n},{digest:hash},{block:digest},{revision:2n},{cost:6n},{hash:digest}])
   a.throws(()=>reconcile(store,key,r,{...r,source:'second',...diff}))
 a.throws(()=>reconcile(store,key,r,{...r}))
 reconcile(store,key,r,{...r,source:'second'})
 a.equal(map.size,0)
})
test('journal failure prevents delivery',async()=>{
 let sent=false
 await a.rejects(deliver({store:{getItem:()=>null,setItem:()=>{throw Error('storage')}},key,digest,send:()=>{sent=true}}))
 a.equal(sent,false)
})

test('A silent storage refusal prevents handoff and late transport cannot replace another journal',async()=>{
 const journal=new Map(),check={getItem:k=>journal.get(k),setItem:(k,v)=>journal.set(k,v)}
 let sent=0
 await a.rejects(deliver({key,digest,store:{...check,setItem(){}},send:async()=>{sent++;return hash}}),/Journal failure/)
 a.equal(sent,0)
 await a.rejects(deliver({key,digest,store:check,send:async()=>{sent++;journal.set(key,'newer');return hash}}),/DELIVERY_UNCERTAIN/)
 a.equal(sent,1);a.equal(journal.get(key),'newer')
 await a.rejects(deliver({key,digest,store:check,send:async()=>{sent++;return hash}}),/Reconcile/)
 a.equal(sent,1)
})
const {observe}=require('./observation.cjs')
const end=600000
const rows=Array.from({length:6},(_,i)=>({s:'HYPE',i:'1m',c:'67',t:end-360000+i*60000,T:end-300001+i*60000}))
const source={pages:[rows],observed:end+1000,now:end+2100,sourceChain:998,asset:135,readBlock:hash,
 bids:[[67000000n,100n],[66900000n,200n],[60000000n,400n]],asks:[[67010000n,100n]],oracle:67000000n}
test('two complementary reads of the same closed interval, with bounded external depth',()=>{
 const today=observe(source)
 a.deepEqual(observe({...source,pages:[rows.slice(0,4),rows.slice(3)]}),today)
 a.equal(today.bidDepth,300n)
 a.equal(today.bid,66900000n)
 a.equal(today.askDepth,100n)
 a.equal(today.volatilityBps,0n)
})
test('freshness, conflicts, missing rows and minute turnover stop pricing',()=>{
 a.throws(()=>observe({...source,pages:[rows.slice(1)]}),/INCOMPLETE/)
 a.throws(()=>observe({...source,pages:[rows,[{...rows[0],c:'69'}]]}),/CONFLICT/)
 a.throws(()=>observe({...source,observed:end-1}),/Expired/)
 a.throws(()=>observe({...source,now:end+16000}),/Expired/)
 a.equal(observe({...source,observed:end+55000,now:end+56000}).validUntil,659n)
})
test('no mixed chains, empty books, crossed or unordered depth',()=>{
 for(const diff of [{asset:159},{asks:[]},{asks:[[66999999n,1n]]},{bids:[...source.bids].reverse()},{readBlock:'0x'}])
  a.throws(()=>observe({...source,...diff}))
})

test('book price uses only executable levels, depth remains independent of order size',()=>{
 const book={...source,bids:[[67000000n,50n],[66665000n,50n]],asks:[[67000000n,50n],[67335000n,50n]]}
 for(const buy of [false,true]){
  const tiny=observe({...book,size:1n,buy})
  const all=observe({...book,size:100n,buy})
  a.equal(tiny.bid,67000000n);a.equal(tiny.ask,67000000n)
  a.equal(tiny.book,all.book)
  a.equal(tiny.bidDepth,100n);a.equal(tiny.askDepth,100n)
  a.equal(buy?all.ask:all.bid,buy?67167500n:66832500n)
  a.throws(()=>observe({...book,size:101n,buy}),/depth/)
 }
})
test('a valid time interval cannot straddle the next candle',()=>{
 a.throws(()=>checkFrame({observed:55,validUntil:62},56n),/Expired/)
})

const {failure}=require('./recover.cjs')
test('read errors are distinct from risk, simulation and delivery errors',()=>{
 for(const code of ['QUOTE_STALE','QUOTE_BUSY','QUOTE_TIMEOUT','INCOMPLETE_CANDLES','CANDLE_ROLLOVER','RPC_THROTTLED','TRANSPORT'])
  a.ok(failure({code}).transient)
 for(const code of ['CALL_EXCEPTION','GAS_REVIEW','V5_BOOK_LIMIT','INSOLVENT','DELIVERY_UNCERTAIN','NO_MARKET','CONFLICTING_CANDLES'])
  a.ok(!failure({code,status:503}).transient)
 a.ok(!failure({status:409}).transient)
 a.ok(failure({status:409,code:'NO_MARKET',temporaryCandles:true}).transient)
 a.ok(!failure(Error('missing revert data')).transient)
 a.equal(failure({status:429,retryAfter:'92'}).retryAfterMs,92000)
 a.equal(failure({status:503,retryAfter:'Thu, 01 Jan 1970 00:01:06 GMT'},5000).retryAfterMs,61000)
})

const {validateList,hedgeCheck,mainnet,compatibleFee,policyHash}=require('./mainnet.cjs')
const ethers=require('../../vault/node_modules/ethers')
test('native declarations cover market and long position inputs, otherwise stop',()=>{
 const list=[0x807,0x80e,0x80a,0xe16].map(i=>({address:ethers.zeroPadValue(ethers.toBeHex(i),20),storageKeys:[ethers.zeroPadValue('0x9f',32)]}))
 a.throws(()=>validateList(list,owner))
 list[3].storageKeys=['0x0000130040'+'00'.repeat(12)+'22'.repeat(15),'0x0001'+'22'.repeat(5)+'00'.repeat(25),
  '0x0002'+'00'.repeat(6)+'9f'+'00'.repeat(23)]
 a.equal(validateList(list,owner).length,4)
 a.deepEqual(validateList(list,owner),validateList([...list].reverse(),owner))
 a.throws(()=>validateList(list,pool))
 for(let i=0;i<3;i++){
  const copy=structuredClone(list)
  copy[3].storageKeys[i]=ethers.ZeroHash
  a.throws(()=>validateList(copy,owner))
 }
 a.throws(()=>validateList([...list,{address:pool,storageKeys:Array(251).fill(hash)}],owner))
 for(let i=0;i<4;i++)a.throws(()=>validateList(list.filter((_,j)=>j!==i),owner))
 a.throws(()=>mainnet({chain:99801},[],[]))
})
test('external observations stop for stale or inconsistent position, shared account or pending orders',()=>{
 const r={origin:'Info',provider:'a',account:owner,position:-1n,openOrders:0n,epoch:7,sourceBlock:42n,blockHash:hash,
  asset:159,market,chain:999,observed:90n,pending:false,margin:10n,finalized:true}
 const q={...r,sourceBlock:43n,blockHash:digest,provider:'b',origin:'L1Read',margin:9n}
 const marketCfg={chain:99901,market,hedge:owner,excluded:[pool],epoch:7}
 const f={sourceChain:999,asset:159,first:42n,second:43n,infoBlock:hash,readBlock:digest,
  openOrders:0n,freeInfo:10n,freeRead:9n,infoPosition:-1n,readPosition:-1n}
 a.deepEqual(hedgeCheck(marketCfg,r,q,100n,f),{position:-1n,margin:9n})
 for(const diff of [{observed:80n},{position:1n},{account:pool},{openOrders:1n},{pending:true},{chain:998},{provider:'a'},{margin:0n},{margin:9},{sourceBlock:42n},{blockHash:hash},{provider:''}])
  a.throws(()=>hedgeCheck(marketCfg,r,{...q,...diff},100n,f))
 a.throws(()=>hedgeCheck({...marketCfg,excluded:[owner]},r,q,100n,f))
 a.throws(()=>hedgeCheck(marketCfg,r,q,100n,{...f,freeInfo:11n}))
})
test('Price2312A never reuses historical-market fees and never increases signed charges',()=>{
 const t={message:{buy:true,executorFee:2n,maxIn:9n},total:9n,q:{input:7n},digest,deadline:12n}
 const quote={market,chain:99901,policyHash,digest,validUntil:12n,fee:2n,gasCeiling:9n,input:7n}
 const h=[1,2,3].map(i=>({market,chain:99901,confirmed:true,buy:true,policyHash,hash:ethers.zeroPadValue(ethers.toBeHex(i),32)}))
 a.doesNotThrow(()=>compatibleFee(h,quote,t,{market},10n))
 a.throws(()=>compatibleFee(h.map(x=>({...x,market:hash})),quote,t,{market},10n))
 a.throws(()=>compatibleFee(h,{...quote,fee:3n},t,{market},10n))
 a.throws(()=>compatibleFee(h,quote,t,{market},13n))
 a.throws(()=>compatibleFee([...h.slice(0,2),{...h[2],hash:ethers.ZeroHash}],quote,t,{market},10n))
})

const Signed=require('./signed-source.cjs')
test('independent path commits to the Info response separately from HyperEVM anchors',()=>{
 const policy={mode:'SIGNED',chain:99901,hedge:owner,excluded:[pool],market,mandate:hash,maxAge:15,
  infoProvider:'Info reader',readProvider:'L1 reader',minimumCostBps:1,minimumMarginBps:2000}
 const stamp=end+4000
 const header={time:stamp,chain:999,finalized:true}
 const hedge={account:owner,market,asset:159,time:stamp,position:0n,openOrders:0n,pending:false,reconciled:true,free:9n}
 const info={...hedge,provider:policy.infoProvider,origin:'Info',responseHash:hash,ordersHash:digest,
  ordersTime:stamp,header:{...header,height:20n,hash}}
 const read={...hedge,provider:policy.readProvider,origin:'L1Read',responseHash:digest,
  header:{...header,height:21n,hash:digest},oracle:67000000n,ask:67010000n,bid:67000000n,marginBps:2000}
 const book={time:stamp,coin:'HYPE',asset:159,bids:source.bids,asks:source.asks,hedgeDepth:10n,costBps:1}
 const p={info,read,book,candles:[rows],revision:0n,buy:false,size:10n,action:digest,anchor:{chain:99901,height:40n,hash:market}}
 const f=Signed.frame(policy,p,stamp)
 a.notEqual(f.infoBlock,hash)
 a.notEqual(f.infoBlock,Signed.frame(policy,{...p,info:{...info,ordersHash:market}},stamp).infoBlock)
 a.equal(f.readBlock,digest)
 for(const change of [{openOrders:1n},{free:0n},{pending:true},{provider:policy.infoProvider},
  {position:1n},{ask:67100000n},{marginBps:1999},{account:pool},{header:info.header},{time:stamp+1}])
  a.throws(()=>Signed.frame(policy,{...p,read:{...read,...change}},stamp))
 a.throws(()=>Signed.frame(policy,p,stamp+15000))
 a.throws(()=>Signed.frame({...policy,mode:'NATIVE'},p,stamp))
 a.throws(()=>Signed.frame({...policy,chain:99801},p,stamp))
 a.throws(()=>Signed.frame(policy,{...p,candles:[rows.slice(1)]},stamp))
})

const cold=require('./startup.cjs')
const money=require('../live2311/cost-policy.cjs')
const coldCfg={chain:99901,pool,owner,market,mode:'SIGNED',startupPolicy:digest,firstNonce:9n,executor:'0x'+'44'.repeat(20)}
function initial(){
 return {...coldCfg,policyHash,reconciled:true,exclusive:true,pending:false,at:2000,native:money.cap+money.recycle+money.unwrap,
  usdc:0n,whype:0n,approval:0n,output:0n,nonce:9n,pendingNonce:9n,receipts:[],
  slots:[false,true].map(buy=>({buy,count:0,cost:0n,fees:0n}))}
}
function readers(){
 const send=async(method,args)=>{
  switch(method){
   case 'eth_chainId':return ethers.toQuantity(99901)
   case 'eth_getBlockByNumber':return {number:'0x18',hash,baseFeePerGas:'0x64'}
   case 'eth_feeHistory':return {oldestBlock:'0x14',baseFeePerGas:Array(6).fill('0x64'),reward:Array(5).fill(['0x2'])}
   case 'eth_maxPriorityFeePerGas':return '0x2'
   case 'eth_gasPrice':return '0x66'
   default:throw Error('read scope')
  }
 }
 return [{origin:'unit A',rpc:{send}},{origin:'unit B',rpc:{send}}]
}
test('startup without receipts separates maximum exposure from gas estimates on both sides',async()=>{
 const h=await cold.observeFees(readers(),()=>2000)
 const state=initial()
 a.equal(h.maxFee,102n)
 const sell=cold.propose(coldCfg,state,false,h,2001),buy=cold.propose(coldCfg,state,true,h,2001)
 a.equal(sell.fee,102n*money.settleCaps.capUnits+money.unwrap)
 a.equal(buy.fee,(102n*money.settleCaps.capUnits*money.batch+money.net-1n)/money.net)
 a.equal(sell.estimatedConsumption,null)
 a.equal(buy.submissionEnabled,false)
 a.equal(state.receipts.length,0)
 a.throws(()=>cold.propose(coldCfg,state,true,h,17000))
 a.throws(()=>cold.propose(coldCfg,state,true,{...h,maxFee:money.settleCaps.capPrice+1n},2001))
 for(const diff of [{reconciled:false},{exclusive:false},{pending:true},{market:hash},{native:state.native-1n},
  {nonce:8n},{pendingNonce:10n},{approval:1n},{output:1n},{policyHash:hash},{usdc:1n}])
  a.throws(()=>cold.propose(coldCfg,{...state,...diff},false,h,2001))
})
test('receipt transition is per direction, contiguous, includes conversion and rejects historic markets',async()=>{
 const h=await cold.observeFees(readers(),()=>2000)
 const s=initial()
 function append(buy,kind='settle'){
  const r={...coldCfg,policyHash,kind,nonce:s.nonce++,buy,confirmed:true,reconciled:true,
   hash:ethers.zeroPadValue(ethers.toBeHex(s.nonce),32),block:10+s.receipts.length,blockHash:digest,
   cost:30000000n,gas:300000n,limit:345000n,fee:buy?100n:money.unwrap+30000000n}
  s.receipts.push(r);s.pendingNonce=s.nonce
  if(kind==='settle'){
   const slot=s.slots[+buy]
   slot.count++;slot.fees+=r.fee;slot.cost+=r.cost
   if(buy)s.usdc+=r.fee
   else s.whype+=r.fee
  }
  return r
 }
 for(const side of [true,false]){
  for(let i=0;i<3;i++){
   a.equal(cold.propose(coldCfg,s,side,h,2001).mode,'STARTUP_MAXIMUM')
   append(side)
  }
  a.equal(cold.propose(coldCfg,s,side,h,2001).mode,side?'Price2312A':'STARTUP_MAXIMUM')
 }
 const unwrapRow=append(false,'unwrap')
 unwrapRow.gas=30000n;unwrapRow.converted=money.unwrap
 s.whype-=unwrapRow.converted;s.slots[0].cost+=unwrapRow.cost
 a.equal(cold.propose(coldCfg,s,false,h,2001).mode,'Price2312A')
 const last=s.receipts.at(-1)
 last.market=hash
 a.throws(()=>cold.propose(coldCfg,s,false,h,2001))
 last.market=market;last.hash=s.receipts[1].hash
 a.throws(()=>cold.propose(coldCfg,s,false,h,2001))
})

const {adapter}=require('./adapter.cjs')
test('409 is a response class and never overrides a financial refusal',()=>{
 for(const code of ['DELIVERY_UNCERTAIN','ACTION_REJECTED','GAS_REVIEW','NO_MARKET','UNVERIFIED_HEDGE','CALL_EXCEPTION'])
  for(const status of [409,429,503])a.equal(failure({code,status}).transient,false)
 a.equal(failure({status:409,code:'RPC_THROTTLED'}).transient,true)
 a.equal(failure({status:409,code:'CALL_EXCEPTION',reason:'stale'}).transient,true)
 a.equal(failure({status:503,code:'SERVER_ERROR',message:'missing revert data'}).transient,false)
})
function wallet(change){
 const journal=new Map()
 const storage={getItem:k=>journal.get(k),setItem:(k,v)=>journal.set(k,v)}
 let now=1000000,account=key,calls=0,nonce=1,open=true
 const amount=ethers.parseEther('0.001')
 const t={s:{key},kind:'exit',n:amount,a:amount,b:100000n,approvals:[],deadline:1015n}
 const client={key,review:async()=>t,recheck:async()=>t,bind:async()=>({kind:'exit',nonce,digest:nonce===1?digest:hash})}
 const api=adapter({config:cfg,client,session:async()=>account,clock:()=>now,store:storage,estimate:async()=>'local',
  plan:async(kind,side,shares)=>({kind,shares}),exclusive:async(k,f)=>f(),authorize:async()=>{
   now+=change.delay||0
   if(change.account)account='other'
   if(change.nonce)nonce++
   if(change.cancel)open=false
   if(change.decline)throw Object.assign(Error('rejected'),{code:4001})
   return async()=>{calls++;if(change.lost)throw Error('timeout');return hash}
  }})
 return {api,journal,count:()=>calls,live:()=>open}
}
for(const seconds of [5,12,16,35,60,120,180])test('wallet handoff after '+seconds+'s rechecks the actual reviewed terms',async()=>{
 const w=wallet({delay:seconds*1000})
 const review=await w.api.review('exit','0.001')
 const submit=()=>w.api.confirm(review.id,w.live)
 if(seconds<15)await submit()
 else await a.rejects(submit(),/Expired/)
 await a.rejects(submit())
 a.equal(w.count(),seconds<15?1:0)
 a.equal(w.journal.size,w.count())
})
test('session, nonce, cancellation and explicit pre-delivery refusal never write',async()=>{
 for(const change of [{account:true},{nonce:true},{cancel:true},{decline:true}]){
  const w=wallet(change)
  const review=await w.api.review('exit','0.001')
  await a.rejects(w.api.confirm(review.id,w.live))
  a.equal(w.count()+w.journal.size,0)
 }
})
test('ambiguous handoff remains locked even with a fresh review',async()=>{
 const w=wallet({lost:true})
 const review=await w.api.review('exit','0.001')
 await a.rejects(w.api.confirm(review.id,w.live),/DELIVERY_UNCERTAIN/)
 await a.rejects(w.api.review('exit','0.001'),/DELIVERY_UNCERTAIN/)
 a.equal(w.count(),1)
 a.equal(w.journal.size,1)
})

test('cold-start fee history does not double count suggested tips or ignore high actual prices',async()=>{
 const p=readers()
 const send=p[0].rpc.send
 p[0].rpc.send=(name,args)=>name==='eth_maxPriorityFeePerGas'?'0x3b9aca00':send(name,args)
 const h=await cold.observeFees(p,()=>2000)
 a.equal(h.maxFee,102n)
 p[1].rpc.send=(name,args)=>name==='eth_gasPrice'?'0x3b9aca00':send(name,args)
 const expensive=await cold.observeFees(p,()=>2000)
 a.throws(()=>cold.propose(coldCfg,initial(),true,expensive,2001),/Gas observation/)
 p[1].rpc.send=async(name,args)=>name==='eth_getBlockByNumber'?{...await send(name,args),hash:digest}:send(name,args)
 await a.rejects(cold.observeFees(p,()=>2000),/reorg/)
})

test('finalized parent, age and next minute budget are checked without assuming a hedge',async()=>{
 const top={number:'0x81',hash:digest,parentHash:hash,timestamp:'0x7a'}
 const parent={number:'0x80',hash,timestamp:'0x79'}
 const read=async(m,[tag])=>{
  a.equal(m,'eth_getBlockByNumber')
  if(tag==='finalized')return top
  a.equal(tag,'0x80')
  return parent
 }
 a.equal((await Signed.headerWindow(read,()=>124000)).remainingMs,12000)
 a.equal((await Signed.headerWindow(read,()=>136000)).status,'OUTSIDE_WINDOW')
 await a.rejects(Signed.headerWindow(read,()=>121000),/Header time/)
 parent.timestamp='0x77'
 a.equal((await Signed.headerWindow(read,()=>122000)).remainingMs,0)
 parent.hash=digest
 await a.rejects(Signed.headerWindow(read,()=>122000),/Parent mismatch/)
 await a.rejects(Signed.headerWindow(async()=>null),/Finalized unavailable/)
})

test('cold accounts reject unearned credits, conflicting canonical blocks and malformed rewards',async()=>{
 const s=initial(),p=readers()
 const r={...coldCfg,policyHash,kind:'settle',nonce:9n,buy:true,confirmed:true,reconciled:true,
  hash,block:11,blockHash:hash,cost:30000000n,gas:300000n,limit:345000n,fee:100n}
 s.nonce=s.pendingNonce=10n
 s.receipts.push(r)
 s.slots[1]={buy:true,count:1,fees:100n,cost:r.cost}
 a.throws(()=>cold.inspect(coldCfg,s,true,2000),/Fee balance/)
 s.usdc=100n
 a.equal(cold.inspect(coldCfg,s,true,2000).count,1)
 s.slots[1].cost=0n
 a.throws(()=>cold.inspect(coldCfg,s,true,2000),/Settlement totals/)
 s.receipts.push({...r,hash:digest,blockHash:digest,nonce:10n})
 a.throws(()=>cold.inspect(coldCfg,s,true,2000),/Inconsistent block/)
 const send=p[1].rpc.send
 p[1].rpc.send=async(m,args)=>m==='eth_feeHistory'?{...await send(m,args),reward:Array(5).fill([null])}:send(m,args)
 await a.rejects(cold.observeFees(p),/Gas reward/)
 p[0].origin='UNIT B'
 await a.rejects(cold.observeFees(p),/Gas sources/)
})

test('a recycled USDC epoch cannot be reused as sale coverage or carried as an unpaid credit',()=>{
 const s=initial()
 const add=(kind,detail)=>{
  const nonce=s.nonce++
  s.pendingNonce=s.nonce
  const row={...coldCfg,policyHash,kind,nonce,confirmed:true,reconciled:true,hash:ethers.zeroPadValue(ethers.toBeHex(nonce),32),
   block:12,blockHash:digest,cost:30000000n,gas:30000n,...detail}
  s.receipts.push(row)
  return row
 }
 const fee=money.batch/4n
 for(let n=0;n<4;n++)add('settle',{buy:true,fee,limit:34500n})
 s.usdc=money.batch
 s.slots[1]={buy:true,count:4,cost:120000000n,fees:money.batch}
 a.equal(cold.inspect(coldCfg,s,true,2000).standard,true)
 add('approve',{amount:money.batch})
 a.throws(()=>cold.inspect(coldCfg,s,true,2000))
 add('batch',{buy:true,fee:0n,spent:money.batch,received:money.floor})
 a.throws(()=>cold.inspect(coldCfg,s,true,2000))
 add('unwrap',{converted:money.floor})
 s.usdc=0n
 a.throws(()=>cold.inspect(coldCfg,s,true,2000),/Settlement totals/)
 s.slots[1].fees=0n;s.slots[1].cost=0n
 a.equal(cold.inspect(coldCfg,s,true,2000).standard,true)
 a.equal(cold.inspect(coldCfg,s,false,2000).standard,false)
})

test('mixed wallet and transport errors preserve the journal and all mandatory waits',()=>{
 a.equal(failure({status:429,retryAfter:'7',retryAfterMs:'broken'}).retryAfterMs,7000)
 const e=failure({status:409,code:'DELIVERY_UNCERTAIN',reasonCode:'QUOTE_BUSY'})
 a.equal(e.transient,false);a.match(e.publicReason,/Do not resend/)
 a.equal(failure({code:'CALL_EXCEPTION',reason:'stale',message:'missing revert data'}).transient,false)
 a.equal(failure({status:503,code:'QUOTE_BUSY',info:{error:{message:'Missing revert data'}}}).transient,false)
 a.doesNotMatch(failure({status:409,code:'RPC_THROTTLED'}).publicReason,/market state changed/)
})
test('the third receipt transitions through the actual Price2312A function on both sides without trusting cached peaks',()=>{
 for(const buy of [true,false]){
  const state=initial()
  const add=(kind,extra)=>{
   const nonce=state.nonce++
   state.pendingNonce=state.nonce
   state.receipts.push({...coldCfg,policyHash,kind,nonce,confirmed:true,reconciled:true,
    hash:ethers.zeroPadValue(ethers.toBeHex(nonce),32),block:31,blockHash:digest,...extra})
  }
  const d=state.slots[+buy]
  for(let i=0;i<3;i++){
   const fee=buy?100n:money.unwrap+30000000n
   add('settle',{buy,fee,gas:300000n,cost:30000000n,limit:345000n})
   d.fees+=fee;d.cost+=30000000n;d.count++
  }
  if(buy)state.usdc=d.fees
  else{
   add('unwrap',{converted:money.unwrap,cost:3000000n,gas:30000n})
   d.cost+=3000000n;state.whype=d.fees-money.unwrap
  }
  const g={chain:99901,legacy:false,estimate:300000n,limit:345000n,price:100n,maxFee:100n,ceiling:34500000n,projected:30000000n}
  const fee=buy?(30000000n*money.batch+money.net-1n)/money.net:33000000n
  const ticket={s:{key:identity(coldCfg)},message:{buy,executorFee:fee,maxIn:1n+fee},q:{input:1n},digest,deadline:10n,total:1n+fee}
  const quote={market,chain:99901,policyHash,digest,validUntil:10n,fee,gasCeiling:g.ceiling,input:1n}
  const r=cold.standardRate(coldCfg,state,ticket,quote,g,2001)
  a.equal(r.estimate.fee,fee);a.equal(r.submissionEnabled,false)
  a.equal(d.peak,undefined)
  d.peak=1n
  a.throws(()=>cold.standardRate(coldCfg,state,ticket,quote,g,2001),/Settlement totals/)
 }
})

test('signed admission reads raw HYPE data, two finalized headers and an exclusive reconciled account',async()=>{
 const {collect,infoState}=require('./evidence-read.cjs')
 const abi=ethers.AbiCoder.defaultAbiCoder()
 const policy={mode:'SIGNED',chain:99901,hedge:owner,excluded:[pool],market,mandate:hash,maxAge:15,
  infoProvider:'a',readProvider:'c',headerProviders:['b','c'],minimumCostBps:1,minimumMarginBps:2000}
 const stamp=end+4000
 const act={revision:0n,buy:false,size:10n,action:digest,second:21n,anchor:{chain:99901,height:40n,hash:market}}
 const response={time:stamp,withdrawable:'0.1',assetPositions:[{position:{coin:'HYPE',szi:'-0.01'}}]}
 const book={coin:'HYPE',time:stamp,levels:[[{px:'67',sz:'2'}],[{px:'67.01',sz:'1'}]]}
 const info={origin:'a',async read({type,user}){
  if(type!=='l2Book')a.equal(user,owner)
  return JSON.stringify({l2Book:book,openOrders:[],clearinghouseState:response}[type])
 }}
 const top={number:'0x15',timestamp:ethers.toQuantity(stamp/1000),hash:digest,parentHash:hash}
 const lower={number:'0x14',timestamp:ethers.toQuantity(stamp/1000-1),hash}
 const ledger={market,account:owner,chain:99901,time:stamp,exclusive:true,pending:false,position:-(10n**16n),
  legacyAccount:pool,anchor:market,reconciled:true,openOrders:0n}
 let divergence=false
 function transport(origin){
  return {origin,rpc:{async send(m,params){
   if(m==='eth_chainId')return '0x3e7'
   if(m==='eth_getBlockByNumber')return params[0]==='0x14'?(divergence&&origin==='b'?{...lower,hash:market}:lower):top
   a.equal(m,'eth_call');a.equal(params[1],'0x15')
   switch(Number(params[0].to)){
    case 0x80a:return abi.encode(['tuple(string,uint32,uint8,uint8,bool)'],[['HYPE',1,2,10,false]])
    case 0x807:return abi.encode(['uint64'],[670000])
    case 0x80e:return abi.encode(['uint64','uint64'],[670000,670100])
    case 0x813:return abi.encode(['int64','uint64','int64','uint32','bool'],[-1,1,0,1,false])
    case 0x803:return abi.encode(['uint64'],[100000])
    default:throw Error('Unexpected read')
   }
  }}}
 }
 const inputs={info,registry:async()=>ledger,sources:[transport('b'),transport('c')],closedCandles:async()=>[rows],
  risk:async x=>({...x,mandate:hash,marginBps:2000,costBps:2,hedgeDepth:10n**18n})}
 const read=()=>collect(policy,act,inputs,()=>stamp+50)
 const r=await read()
 a.equal(r.submissionEnabled,false);a.equal(r.frame.readPosition,-(10n**16n))
 a.equal(r.frame.freeInfo,100000n);a.equal(r.frame.ask,67010000n)
 a.throws(()=>infoState(JSON.stringify(response),'[{}]'),/Outstanding/)
 a.throws(()=>infoState(JSON.stringify({...response,assetPositions:[{position:{coin:'BTC'}}]}),'[]'),/Other asset/)
 const peer=inputs.sources[0].rpc,send=peer.send,risk=inputs.risk
 for(const [n,x] of [[0x803,100001],[0x807,670001]]){
  peer.send=async(m,p)=>m==='eth_call'&&Number(p[0].to)===n?abi.encode(['uint64'],[x]):send(m,p)
  await a.rejects(read(),/Hedge sources disagree/)
  peer.send=send
 }
 for(const diff of [{margin:100001n},{position:0n}]){
  inputs.risk=async x=>({...await risk(x),...diff})
  await a.rejects(read(),/Mandate mismatch/)
  inputs.risk=risk
 }
 divergence=true;await a.rejects(read(),/Header fork/);divergence=false
 ledger.exclusive=false;await a.rejects(read(),/Hedge reconciliation/);ledger.exclusive=true
 response.assetPositions[0].position.szi='-0.02';await a.rejects(read(),/Hedge reconciliation/)
 response.assetPositions[0].position.szi='-0.01'
 book.levels[0][0].px='66.99';await a.rejects(read(),/Book conflict/)
})

test('gas cost, transaction ceiling and reviewed compensation stay separate before receipts exist',()=>{
 const g={chain:99901,legacy:false,estimate:300000n,limit:345000n,price:500000000n,maxFee:500100000n,ceiling:172534500000000n,projected:150000000000000n}
 for(const buy of [true,false]){
  const offer=cold.propose(coldCfg,initial(),buy,{chain:99901,sources:['A','B'],block:1n,hash,maxFee:500100000n,at:2000},2000)
  const estimate=cold.measuredCost(offer,g)
  a.equal(estimate.status,'GAS_REVIEW')
  a.equal(estimate.actualCost,null);a.equal(estimate.submissionEnabled,false)
  a.ok(offer.fee>estimate.fullCoverage&&estimate.ceiling<offer.ceiling)
  a.equal(offer.fee,estimate.reviewedFee)
  for(const diff of [{maxFee:500100001n},{chain:99801},{limit:344000n},{projected:10n}])
   a.throws(()=>cold.measuredCost(offer,{...g,...diff}),/GAS_REVIEW/)
 }
})

test('a final revert needs both sources and a closed expired intent with gas reconciled',async()=>{
 const {closeReverted}=require('./client.cjs')
 const journal=new Map(),s={getItem:k=>journal.get(k),setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)}
 const first={source:'a',outcome:'REVERTED',key,kind:'swap',digest,hash,block:digest,gas:5n,cost:10n,txNonce:4,orderNonce:1n}
 const second={...first,source:'b'}
 const row={...first,status:'EXPIRED',pending:false,gasReconciled:true}
 const pending=JSON.stringify({digest,kind:'swap',status:'DELIVERY_UNCERTAIN'})
 s.setItem(key,pending)
 a.throws(()=>reconcile(s,key,first,second))
 for(const change of [{cost:9n},{hash:digest},{source:'A'},{orderNonce:2n}]){
  await a.rejects(closeReverted(s,key,first,{...second,...change},async()=>row))
 }
 for(const change of [{pending:true},{status:'FINALIZED'},{gasReconciled:false},{txNonce:3}]){
  await a.rejects(closeReverted(s,key,first,second,async()=>({...row,...change})))
  a.equal(s.getItem(key),pending)
 }
 const done=await closeReverted(s,key,first,second,async()=>row)
 a.equal(done.submissionEnabled,false);a.equal(s.getItem(key),undefined)
 a.equal(JSON.parse(s.getItem(key+'/failed/'+hash)).cost,'10')
 await a.rejects(closeReverted(s,key,first,second,async()=>row))
})

test('sub-micro USDC estimates both round up to one atomic unit and still cannot activate a fee',()=>{
 const g={chain:99901,legacy:false,estimate:300000n,limit:345000n,price:100n,maxFee:110n,ceiling:37950000n,projected:30000000n}
 const offer=cold.propose(coldCfg,initial(),true,{chain:99901,sources:['A','B'],block:1n,hash,maxFee:110n,at:2000},2000)
 const comparison=cold.measuredCost(offer,g)
 a.equal(offer.fee,1n)
 a.equal(comparison.fullCoverage,1n)
 a.equal(comparison.status,'ECONOMIC_AUTHORIZATION_REQUIRED')
 a.equal(comparison.submissionEnabled,false)
 a.ok(comparison.ceiling<offer.ceiling)
})
test('feeHistory is pinned to the observed RPC height even if latest advances before the history request',async()=>{
 const p=readers()
 for(const origin of p){
  const raw=origin.rpc.send
  origin.rpc.send=async(method,args)=>{
   if(method==='eth_feeHistory')a.equal(args[1],'0x18')
   return raw(method,args)
  }
 }
 const h=await cold.observeFees(p,()=>2000)
 a.equal(h.block,24n)
 const send=p[1].rpc.send
 p[1].rpc.send=async(m,args)=>m==='eth_feeHistory'?{...await send(m,args),oldestBlock:'0x15'}:send(m,args)
 await a.rejects(cold.observeFees(p,()=>2000),/Gas history height/)
})

{
 const E=require('../../vault/node_modules/ethers')
 const L=require('../live239/release.json'),{bindLegacy,coverage}=require('./mainnet.cjs')
 const addr=i=>E.getAddress(E.zeroPadValue(E.toBeHex(i),20)),pin=E.id('test-block')
 function pair(){
  const roles=[...L.tokens,...[81,82,83,84,85,86].map(addr)],excluded=[addr(87),addr(88)],pool=addr(89)
  const market=E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['uint256','address','address[8]','address[]'],[99901,pool,roles,excluded]))
  const cfg={mode:'SIGNED',chain:99901,pool,market,excluded,base:roles[0],usd:roles[1],guardian:roles[2],hedge:roles[3],observers:roles.slice(4)}
  const rows=[0,1].map(()=>({hash:pin,ammHash:L.expected.amm,mandateHash:L.expected.mandate,mandate:L.mandate,account:excluded[0]}))
  return {cfg,rows}
 }
 test('signed market binds both legacy readings and full exclusion list',()=>{
  const {cfg,rows}=pair()
  a.doesNotThrow(()=>bindLegacy(cfg,pin,rows))
  a.throws(()=>bindLegacy(cfg,pin,rows.slice(1)),/Legacy sources/)
  for(const diff of [{chain:99801},{pool:L.amm},{hedge:cfg.excluded[0]},{excluded:cfg.excluded.slice(0,1)},
    {observers:[...cfg.observers].reverse()}])a.throws(()=>bindLegacy({...cfg,...diff},pin,rows),/Market segregation/)
 })
 for(const i of [0,1])test('signed admission rejects fork or reassigned hedge on provider '+i,()=>{
  const {cfg,rows}=pair()
  for(const patch of [{hash:E.id('other')},{ammHash:E.ZeroHash},{mandateHash:E.ZeroHash},{mandate:addr(90)},
   {account:cfg.hedge},{account:cfg.excluded[1]}]){
   const copy=rows.map((r,j)=>i===j?{...r,...patch}:r)
   a.throws(()=>bindLegacy(cfg,pin,copy),/Legacy identity|Hedge reassigned/)
  }
 })
 test('segregated collateral bounds both directions and full redemption at 2x through 1000x',()=>{
  for(const scale of [1n,2n,10n,100n,1000n]){
   const w=10n**18n*scale,x=2n*w,f={oracle:50000000n,freeInfo:100000000n*scale,freeRead:80000000n*scale,
    infoPosition:-w,readPosition:-w,openOrders:0n,volatilityBps:10,costBps:10,marginBps:2000,
    hedgeDepth:4n*w,bidDepth:3n*w,askDepth:5n*w}
   const buy={kind:'swap',s:{x},message:{buy:true},q:{output:w}},sell={...buy,message:{buy:false},q:{input:w}}
   a.deepEqual(coverage(f,buy),{residual:0n,capacity:3n*w})
   a.deepEqual(coverage(f,sell),{residual:2n*w,capacity:3n*w})
   a.throws(()=>coverage({...f,freeRead:1n},sell),/Hedge coverage/)
   a.throws(()=>coverage({...f,hedgeDepth:w-1n},{kind:'join',s:{x:0n},a:w}),/Hedge coverage/)
   a.throws(()=>coverage({...f,openOrders:1n},buy),/Hedge frame/)
  }
 })
}
