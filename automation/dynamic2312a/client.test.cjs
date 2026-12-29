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
