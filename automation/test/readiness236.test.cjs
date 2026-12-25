'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const fs=require('fs')
const A=require('../activation21/analytics236.cjs'),C=require('../activation21/finality236.cjs')
const M=require('../activation21/margin236.cjs'),P=require('../../vault/payment236.cjs')
const D=require('../../vault/dashboard.cjs'),quote=require('../v5/economics232.cjs')
const plans=require('../v5/runtime234.cjs').plans()
const now=1800000000000,h='0x'+'a'.repeat(64),end='0x'+'b'.repeat(64)
const cp={hash:h,final_height:8,final_hash:end}
const val=10n**18n
const view={atomic:true,freshInfo:true,started:now-1000,stamp:now-500,mark:70339n*10n**15n,oracle:70339n*10n**15n,market:{fee:10n}}
const fixture=(p,start=now-10000)=>({
 key:p.network,chain:p.chain,started:start,slot:Math.floor(start/300000),completed:start+100,
 ledger:{chain:p.chain,planHash:p.planHash,version:5,verifiedDeployment:true,head:{hash:h,number:'0x6',timestamp:'0x'+(start/1000).toString(16)},
 arbSys:{id:String(p.chain),height:'6'},vault:{account:p.roles.account,operator:'0x00',pending:'0',inventory:'10000000000000000',minMargin:'10000000',maxPosition:String(val),
 rows:['10000000000000000','700000'].map(reserves=>({reserves,available:reserves,fees:'0'})),sequence:'1',revision:'8'}},
 market:{key:p.network,chain:p.chain,dedicated:{at:start,position:'0',free:'0',orders:0,complete:true,fills24h:0},
 prices:{asset:'HYPE',index:p.source.asset,hyperChain:p.source.chain,szDecimals:2,hash:h,agree:true,
  infoAt:start,time:start,mark:String(view.mark),oracle:String(view.oracle),externalMark:String(view.mark),externalOracle:String(view.oracle),validSpread:true}}})
function local(){
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync(__dirname+'/../activation21/analytics236.sql','utf8'))
 db.exec('CREATE TABLE activation_samples(chain INTEGER,slot INTEGER,completed INTEGER,body TEXT,PRIMARY KEY(chain,slot))')
 return {db,prepare(sql){const q=db.prepare(sql);return{bind(...xs){return{
  async run(){return {meta:q.run(...xs)}},async all(){return {results:q.all(...xs)}},async first(){return q.get(...xs)}
 }}}}}
}
for(const p of Object.values(plans)){
 const label='236 '+p.network+' '
 test(label+'verified zero exposure and missing price are distinct',()=>{
  const d=fixture(p);d.ledger.vault.rows[0].reserves='0';d.ledger.vault.rows[0].available='0'
  d.ledger.vault.inventory='0'
  const a=JSON.parse(A.point(d,p,cp).body)
  assert.equal(a.net,'0');assert.equal(a.ratioBps,null);assert.equal(a.indicative.value,'700000')
  d.market.prices.agree=false
  assert(!JSON.parse(A.point(d,p,cp).body).indicative)
 })
 test(label+'D1 restart reads canonical data and no other network or V4',async()=>{
  const store=local()
  for(const other of Object.values(plans)){
   const d=fixture(other)
   store.db.prepare('INSERT INTO activation_samples VALUES(?,?,?,?)').run(other.chain,d.slot,d.completed,JSON.stringify(d))
   store.db.prepare('INSERT INTO v5_final236 VALUES(?,?,?,?,?)').run(other.chain,d.slot,h,8,end)
  }
  const rows=await A.history(store,p,now)
  assert.equal(rows.history.length,1)
  const sample=JSON.parse(rows.history[0].body)
  assert.equal(sample.amm,p.amm);assert.equal(sample.indicative.value,'1403390');assert.equal(sample.net,'10000000000000000')
  store.db.prepare('UPDATE v5_final236 SET hash=?').run(end)
  assert.equal((await A.history(store,p,now)).history.length,0)
 })
 for(const hours of [1,6,24])test(label+'constant marks, one point and period '+hours+'h',()=>{
  const rows=[10000,301000,86401000].map(x=>A.point(fixture(p,now-x),p,cp))
  const snap={unit:val,summary:{base:{token:p.tokens[0]},quote:{token:p.tokens[1]}}}
  assert.equal(D.series(snap,{history:rows.slice(0,1)},hours,now).pool.length,1)
  const r=D.series(snap,{history:rows},hours,now)
  assert.deepEqual(r.pool.map(x=>x.value),[1403390n,1403390n]);assert.deepEqual(r.hedge.map(x=>x.value),[0n,0n])
  assert.equal(r.net.length,2);assert.equal(r.coverage[0].value,0n)
 })
 test(label+'no stale mark or cross-network valuation',()=>{
  const d=fixture(p);d.market.prices.time-=20000
  assert(!JSON.parse(A.point(d,p,cp).body).indicative)
  d.chain++
  assert(!A.point(d,p,cp))
 })
 test(label+'monitor margin, no pool funds and no overhedge',()=>{
  const a={at:now-200,perp:'0',free:'0',maintenance:'0',equity:'0',maxLeverage:10,registered:false}
  const d=fixture(p),result=M.evaluate(p,d,a,now)
  assert.equal(result.deficit,'10000000')
  assert(result.flags.includes('BELOW_MIN_NOTIONAL')&&result.flags.includes('NO_AUTHORIZED_CAPITAL'))
  assert.equal(result.projected,result.net);assert.equal(result.hedge.delta,'0')
  assert.equal(result.hedge.lot,'10000000000000000')
  assert.throws(()=>M.evaluate(p,d,{...a,free:'1'},now),/POSITION_DISAGREEMENT/)
  assert.throws(()=>M.evaluate(p,d,a,now+60000),/UNVERIFIED_OBSERVATION/)
 })
 test(label+'refuses to convert an insufficient quote budget into a larger spend',()=>{
  const buy=P.input('0,070268',true,view,now)
  const q=quote.price({maxSize:5n*10n**15n,economicExposure:val/100n,target:val/25n},true,buy.size,
   {depth:val,mark:70339000n,oracle:70339000n,spread:1n,volatility:0n,slippage:0n,funding:0n})
  assert(q.input<=70268n);assert.equal(q.output,buy.size)
  const m={required:q.input,atomic:{...q,size:buy.size,buy:true},proof:{order:{maxIn:q.input,minOut:q.output}}}
  assert.equal(P.bound(buy,m),70268n-q.input)
  m.atomic.input=m.required=m.proof.order.maxIn=70269n
  assert.throws(()=>P.bound(buy,m),/exceeds/)
 })
 test(label+'real user side of the trade determines margin rule',()=>{
  const s={maxSize:val/200n,economicExposure:val/100n,target:val/25n,baseLedger:{available:val/100n},quote:{available:700000n},minInventory:0n,maxInventory:val,maxSkew:val,maxGrossExposure:val,maxResidual:val/20n,maxPosition:val/10n,minMargin:10000000n,volumeDay:0,block:{timestamp:now/1000}}
  const feed={depth:val,mark:70339000n,oracle:70339000n,spread:1n,volatility:0n,slippage:0n,funding:0n}
  for(const buy of [false,true]){
   const size=val/1000n,q=quote.price(s,buy,size,feed)
   const run=freeMargin=>{
    const sample={size:0n,freeMargin}
    return quote.assess(s,{buy,size,maxIn:q.input,minOut:q.output},{info:sample,read:sample},{feed,price:feed.oracle})
   }
   if(!buy)assert.throws(()=>run(0n),/INSUFFICIENT_MARGIN/)
   else assert.equal(run(0n).next,val*9n/1000n)
   assert.equal(run(10000000n).next,buy?val*9n/1000n:val*11n/1000n)
  }
 })
 test(label+'no wire after lost reply, journal survives and requires credit and reconciliation',async()=>{
  const db=local(),scope=p.chain+'/'+p.planHash+'/'+p.roles.account
  let calls=0,intent,credited=false,reconciled=false
  const a={account:p.roles.account,chain:p.chain,verified:true,mode:'default',registered:true,at:now,spotFree:20000000n,free:0n,floor:10000000n}
  const auth={verified:true,scope,chain:p.source.chain,user:p.roles.account,asset:'USDC',source:'dedicatedSpot',destination:'perps',start:now-1,end:now+100,limit:10000000,remaining:10000000,encumbered:0,id:'funding',nonce:1}
  const args={p,db,clock:()=>now,observe:async()=>({...a,free:credited?a.floor:0n,reconciled})}
  assert.equal(await M.replenish(args),'NO_AUTHORIZED_CAPITAL')
  args.authority={current:async()=>auth,consume:async()=>true}
  args.transport={simulate:async()=>true,spotToPerps:async msg=>{intent=msg;calls++;throw Error('timeout')},
   lookup:async()=>credited?{...auth,credit:intent.amount,ref:intent.ref,canonical:true,finalized:true,hash:h,time:now}:null}
  auth.stopped=true;await assert.rejects(M.replenish(args),/DENIED/)
  auth.stopped=false;auth.encumbered=10000001;await assert.rejects(M.replenish(args),/DENIED/)
  auth.encumbered=0
  await Promise.allSettled([M.replenish(args),M.replenish(args)])
  assert.equal(calls,1);assert.equal(await M.replenish(args),'VERIFY_CREDIT')
  credited=true;assert.equal(await M.replenish(args),'RECONCILE')
  reconciled=true;assert.equal(await M.replenish(args),'SETTLED')
  assert.equal(await M.replenish(args),'SUFFICIENT');assert.equal(calls,1)
 })
}
test('236 legacy, locale and USDC precision checks',()=>{
 assert.equal(P.input('0,001',false,view,now).size,10n**15n)
 assert.equal(P.input('0.001',false,view,now).size,10n**15n)
 for(const x of ['0,001.5','1e-5','0.0000001','0','-1',''])assert.throws(()=>P.input(x,true,view,now))
 assert.throws(()=>P.input('0.1',true,view,now+60000),/Fresh/)
})
test('236 finalized checkpoint hash pinned before and after historical reads',async()=>{
 const r={h,n:'0x5',t:'0x6',slot:2},f={hash:end,number:'0x7',timestamp:'0x9'}
 const call=async(m,[tag])=>m==='eth_chainId'?'0x1863d':tag==='0x5'?{hash:h,number:r.n,timestamp:r.t}:f
 const chain=Number('0x1863d')
 assert.equal((await C.verify([r],chain,call)).length,1)
 assert.equal((await C.verify([{...r,h:end}],chain,call)).length,0)
 await assert.rejects(C.verify([r],chain,async(m,args)=>args[0]==='0x7'?{hash:h}:call(m,args)),/CHANGED/)
})
test('236 size floors to lot and never inflates a residual',()=>{
 for(let i=1n;i<=200n;i++){
  const n=i*10n**15n
  for(const sign of [-1n,1n]){
   const v=M.sizeOrder(n*sign,70n*val,2,val,0n)
   assert.equal(v.delta%v.lot,0n);assert(v.delta*sign<=0n&&v.delta*sign>=-n)
   if(n*70n<10n*val)assert.equal(v.delta,0n)
  }
 }
})

const el=require('../activation21/el1read236.cjs')
test('236 EL1Read declarations sort, deduplicate and encode selectorless and dispatcher inputs',()=>{
 const reads=el.bundle(plans.testnet),items=el.declarations(reads)
 assert.deepEqual(items,el.declarations([...reads,...reads].reverse()))
 const keys=items.find(x=>x.address.endsWith('0e16')).storageKeys
 assert(keys.every(x=>/^0x[\da-f]{64}$/.test(x)))
 assert(keys[0].startsWith('0x00000f0040'))
 assert(keys[3].startsWith('0x0100130040'))
 assert(keys[6].startsWith('0x0200ef002414818eaf'))
 assert.equal(items.find(x=>x.address.endsWith('0806')).storageKeys[0],'0x'+'87'.padStart(64,'0'))
 assert.throws(()=>el.decode(['uint64'],'0x'),/NATIVE_BAD_RESPONSE/)
})
test('236 empty native status is no native evidence',async()=>{
 const p=plans.mainnet
 const x=await el.observe(p,async m=>m==='eth_chainId'?99901:'0x')
 assert.equal(x.state,'NO_STATUS_DATA');assert.equal(el.compare(x,fixture(p)),'EXTERNAL_ONLY')
 await assert.rejects(el.observe(p,async m=>m==='eth_chainId'?99801:'0x'),/NATIVE_IDENTITY/)
})
test('236 native counterpart changes only the matching environment risk decision',()=>{
 const p=plans.testnet,doc=fixture(p),x={state:'PINNED',chain:p.chain,asset:p.source.asset,account:p.roles.account,ms:now,
  mark18:String(view.mark),oracle18:String(view.oracle),free:'0',position:'0',spreadOK:true}
 assert.equal(el.compare(x,doc),'NATIVE_MATCH')
 assert.equal(el.compare({...x,position:'1'},doc),'NATIVE_ACCOUNT_CHANGED')
 assert.equal(el.compare({...x,spreadOK:false},doc),'NATIVE_PRICE_DIVERGENCE')
 assert.equal(el.compare(x,fixture(plans.mainnet)),'NATIVE_UNPAIRED')
})
test('236 exact price shock never lifts the spending cap',()=>{
 for(let i=3;i<10000;i+=137){
  const amount=String(i/1000000).replace(/(\.\d{6}).*/,'$1')
  const input=P.input(amount,true,view,now)
  const px=73855950n
  const cost=(px*input.size+val-1n)/val
  assert(cost+(cost+999n)/1000n<=input.budget)
 }
})
test('236 Workers refuse redirects without unsupported Request options',async()=>{
 const p=plans.mainnet
 let calls=0
 const send=async(url,init)=>{
  ++calls
  assert.equal(init.redirect,'manual')
  return new Response(null,{status:302,headers:{location:'https://example.com'}})
 }
 await assert.rejects(require('../activation21/events236.cjs').transport(p,send)('eth_chainId',[]),/RPC_UNAVAILABLE/)
 await assert.rejects(M.read(p,send,now),/STALE_ACCOUNT/)
 assert.equal(calls,7)
})
test('236 visual clock cannot extend the actual wallet inclusion window',()=>{
 const R=require('../../vault/review235.cjs'),at=now/1000
 const proof={order:{deadline:at+25},pair:{info:{observedAt:at-6},read:{observedAt:at-4}},prices:null}
 assert.equal(R.duration('swap'),60000)
 assert.equal(R.duration('reconcileAtomic'),180000)
 assert.equal(R.inclusionHeadroom({proof},now),25000)
 proof.prices={time:at-10,feed:{time:at-13}}
 assert.equal(R.inclusionHeadroom({proof},now),17000)
 assert(R.inclusionHeadroom({proof},now+17001)<0)
})
for(const error of ['L1_PRICE_CHANGED','STALE_CANDLES','INSUFFICIENT_MARGIN']){
 test('236 retry policy · '+error,async()=>{
  const R=require('../../vault/review235.cjs')
  let calls=0
  const read=async(path,config)=>{
   assert.equal(path,'/api/v5/quote')
   assert.equal(config.body,'same request')
   return ++calls<2?Response.json({error},{status:409}):Response.json({fresh:true})
  }
  const job=R.requestProof(false,'same request',new AbortController().signal,read,async()=>{})
  if(error==='INSUFFICIENT_MARGIN'){
   await assert.rejects(job,/margin/)
   assert.equal(calls,1)
  }else{
   assert((await job).fresh)
   assert.equal(calls,2)
  }
 })
}
const Venue=require('../activation21/capital236.cjs')
const E=require('../../vault/node_modules/ethers')
for(const [net,p] of Object.entries(plans)){
 const user=p.roles.account,ref=p.chain+'/'+p.planHash+'/'+user+'/grant/1'
 const intent={ref,amount:'10000000',user,toPerp:true,chain:p.source.chain}
 const a=Venue.action(p,intent,now,now)
 test('236 '+net+' segregated spot to perps action uses exact Q6, signer and venue domain',async()=>{
  assert.equal(a.hyperliquidChain,net==='mainnet'?'Mainnet':'Testnet')
  assert.equal(a.type,'usdClassTransfer')
  assert.equal(a.amount,'10.0')
  assert.equal(a.toPerp,true)
  assert.equal(a.signatureChainId,'0x66eee')
  assert.equal(Venue.action(p,{...intent,amount:'10000001'},now,now).amount,'10.000001')
  const wallet=E.Wallet.createRandom()
  const signature=E.Signature.from(await wallet.signTypedData(Venue.domain,Venue.types,a))
  const body=Venue.signedEnvelope(wallet.address,a,signature)
  assert.deepEqual(Object.keys(body),['action','nonce','signature'])
  assert.throws(()=>Venue.signedEnvelope(user,a,signature),/CAPITAL_SIGNATURE/)
  assert.throws(()=>Venue.signedEnvelope(wallet.address,{...a,toPerp:false},signature),/CAPITAL_SIGNATURE/)
  assert.throws(()=>Venue.action(p,{...intent,user:p.roles.treasury},now,now),/CAPITAL_INTENT/)
  assert.throws(()=>Venue.action(p,{...intent,toPerp:false},now,now),/CAPITAL_INTENT/)
  assert.throws(()=>Venue.action(p,intent,now,now+15000),/CAPITAL_INTENT/)
  assert.throws(()=>Venue.action(p,{...intent,ref:'wrong'},now,now),/CAPITAL_INTENT/)
 })
 test('236 '+net+' credit requires matching canonical finality, exact ledger delta and a unique receipt',async()=>{
  const proof={ref,user,chain:p.source.chain,asset:'USDC',credit:'10000000',destination:'perps',canonical:true,finalized:true,time:now,hash:h}
  const row={time:now,hash:h,delta:{type:'accountClassTransfer',usdc:'10.000000',toPerp:true}}
  const ok=await Venue.ledger(p,now-1,now+1,async(url,c)=>{
   assert.equal(url,require('../networks.cjs').profiles[net].network.infoURL)
   assert.equal(c.redirect,'manual')
   assert.deepEqual(JSON.parse(c.body),{type:'userNonFundingLedgerUpdates',user,startTime:now-1,endTime:now+1})
   return Response.json([row])
  })
  assert.equal(Venue.acceptedCredit(p,ref,proof,ok),proof)
  for(const bad of [{user:p.roles.witness},{credit:'9999999'},{canonical:false},{finalized:false},{hash:end},{destination:'spot'}])
   assert.equal(Venue.acceptedCredit(p,ref,{...proof,...bad},ok),null)
  for(const rows of [[],[row,row],[{...row,delta:{...row.delta,toPerp:false}}],[{...row,delta:{...row.delta,type:'deposit'}}]])
   assert.equal(Venue.acceptedCredit(p,ref,proof,rows),null)
 })
}
test('236 sponsor stress prices use a supported redirect policy and reject redirects',async()=>{
 const {benchmark}=await import('../../worker/stress233.mjs')
 let mode
 const refused=await benchmark(async(url,opts)=>{
  mode=opts.redirect
  return new Response(null,{status:302,headers:{location:'https://example.org'}})
 },now)
 assert.equal(mode,'manual')
 assert.equal(refused,null)
 const x=await benchmark(async()=>Response.json({hyperliquid:{usd:70,usd_24h_change:-8,last_updated_at:(now+70000)/1000}}),now+70000)
 assert.equal(x.chain,99901)
 assert.equal(x.changeBps,-800)
 assert.equal(require('../v5/readiness233.cjs').stress(99801,x,70n*val,val,now+70000),null)
})

test('236 Testnet index serializes concurrent reads and honors bounded backoff on HTTP and RPC throttle',async()=>{
 let t=0
 const at=[]
 const call=require('../activation21/events236.cjs').transport(plans.testnet,async(url,x)=>{
  const {id}=JSON.parse(x.body)
  at.push(t)
  if(id===1)return new Response(null,{status:429,headers:{'retry-after':'2'}})
  if(id===2)return Response.json({id,error:{code:-32017}})
  return Response.json({id,result:id})
 },async ms=>{t+=ms},()=>t)
 assert.deepEqual(await Promise.all([call('eth_chainId',[]),call('eth_getBlockByNumber',['finalized',false])]),[3,4])
 assert.deepEqual(at,[1050,3050,5550,6600])
 await assert.rejects(call('eth_sendRawTransaction',[]),/READ_ONLY/)
})
for(const failure of ['timeout','budget','revert','identity'])test('236 index handles '+failure+' without skipping untrusted events',async()=>{
 let t=0,count=0
 const call=require('../activation21/events236.cjs').transport(plans.mainnet,async(url,x)=>{
  count++
  const {id}=JSON.parse(x.body)
  if(failure==='timeout')throw new DOMException('slow','TimeoutError')
  if(failure==='budget')return new Response(null,{status:429,headers:{'retry-after':'60'}})
  if(failure==='revert')return Response.json({id,error:{code:3}})
  return Response.json({id:id+1,result:[]})
 },async ms=>{t+=ms},()=>t)
 await assert.rejects(call('eth_getLogs',[{}]),/INDEX_BUDGET|RPC_UNAVAILABLE/)
 await assert.rejects(call('eth_chainId',[]),/INDEX_BUDGET|RPC_UNAVAILABLE/)
 assert.equal(count,failure==='timeout'?3:1)
})
