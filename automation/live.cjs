'use strict'
// Public projection of the existing observer. A price read never enters a signer, quote or grant.
const {check,reason}=require('./config.cjs')
const {profiles}=require('./networks.cjs')
const C=require('./chain.cjs')
const {parseBook,parseContext}=require('../market/sources.js')
const {accountState,native}=require('../vault/positions.cjs')
const {parseUnits,AbiCoder}=require('./readonly-ethers.mjs')
const {pricesForIndex}=require('./controlled/bridge.cjs')
const {stringify}=require('./cycle.cjs')
const contexts=['testnet','mainnet']
const plain=x=>JSON.parse(stringify(x))
async function annotate(call,c,b,g){
 const state={},p=profiles[c.env].deployment
 const jobs=[]
 if(g){
  const list=[[p.amm,C.a,'maxSize minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit dailyVolume FEE referencePrice referenceTime'],
   [p.mandate,C.h,'maxPosition maxResidual dailyLimit dailyUsed funding costs']]
  for(const [address,abi,keys] of list)for(const name of keys.split(' ')){
   jobs.push(C.read(call,address,abi,name,b.number).then(x=>state[name]=x))
  }
 }
 const to='0x0000000000000000000000000000000000000064'
 const sys=Promise.all(['0xa3b1b31d','0xd127f54a','0x051038f2'].map(async data=>{
  const value=await call('eth_call',[{to,data},b.number])
  check(/^0x[0-9a-f]{64}$/i.test(value),'BAD_ABI')
  return BigInt(value)
 })).then(([height,id,version])=>{
  check(height===BigInt(b.number)&&id===BigInt(c.chain)&&version>0n,'WRONG_CHAIN')
  return {height,id,version}
 }).catch(()=>null)
 const [arb]=await Promise.all([sys,...jobs])
 await C.canonical(call,b)
 return {arb,state:g?{...state,amm:p.amm,mandate:p.mandate,account:p.account,market:p.market,revision:g.revision,unit:g.unit,
  sequence:g.sequence,epoch:g.epoch,positionAt:g.positionAt,marginAt:g.marginAt,position:g.position,margin:g.margin,minMargin:g.minMargin,
  maxAge:g.MAX_AGE,marginFresh:g.marginFresh,positionFresh:g.positionFresh,riskBreach:g.riskBreach,marginDeficit:g.marginDeficit,
  firstAt:g.first.observedAt,pending:g.pending,operator:g.operator,witness:g.witness,reconciler:g.reconciler,guardian:g.guardian}:null}
}
async function json(url,body,signal,request){
 let r
 try{r=await request(url,{method:'POST',redirect:'manual',credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal})}
 catch(e){
  if(body.type!=='metaAndAssetCtxs'||signal.aborted||reason(e)==='TIMEOUT')throw e
  if(['RPC_THROTTLED','RPC_FORBIDDEN'].includes(reason(e)))check(false,reason(e))
  check(false,'INFO_FAILED')
 }
 if(!r.ok||r.redirected){
  await r.body?.cancel()
  const retry=r.headers?.get?.('retry-after')
  if(r.status===429&&retry){
   const ms=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
   throw Object.assign(Error('RPC_THROTTLED'),{status:429,retryMs:Number.isFinite(ms)?Math.max(500,ms):Infinity})
  }
  check(false,r.status===429?'RPC_THROTTLED':'INFO_FAILED')
 }
 let raw='',size=0
 const decoder=new TextDecoder()
 for await(const part of r.body){
  size+=part.length;check(size<=2097152,'RESPONSE_TOO_LARGE')
  raw+=decoder.decode(part,{stream:true})
 }
 return JSON.parse(raw+decoder.decode())
}
async function external(spec,signal){
 const {network,hyper,deployment:p,index}=spec
 const io=C.clients(signal,undefined,network.env)
 let anchor,observed
 if(p){
  const s=await native(network,io.l1,p.account)
  anchor={height:s.height,hash:s.hash,time:s.time}
  observed={account:p.account,position:s.position,free:s.free}
 }else{
  const [chain,b]=await Promise.all([io.l1('eth_chainId',[]),io.l1('eth_getBlockByNumber',['latest',false])])
  check(C.quantity(chain)===BigInt(hyper.chain)&&C.hash(b.hash),'WRONG_CHAIN')
  anchor={height:b.number,hash:b.hash,time:Number(C.quantity(b.timestamp))*1000}
  const coder=AbiCoder.defaultAbiCoder(),types=['tuple(string,uint32,uint8,uint8,bool)']
  const raw=await io.l1('eth_call',[{to:'0x000000000000000000000000000000000000080a',data:coder.encode(['uint32'],[index])},b.number])
  const [meta]=coder.decode(types,raw)
  check(coder.encode(types,[meta])===raw.toLowerCase()&&meta[0]==='HYPE'&&meta[2]===2n,'WRONG_MARKET')
 }
 const q=await pricesForIndex(io,anchor,index)
 return {...anchor,...observed,chain:hyper.chain,index,mark:q.mark*10n**14n,oracle:q.oracle*10n**14n}
}
function fills(list,start,end){
 check(Array.isArray(list),'BAD_OBSERVATION')
 const seen=new Set(),rows=[]
 for(const f of list){
  if(f.coin!=='HYPE')continue
  check(Number.isSafeInteger(f.time)&&f.time>=start&&f.time<=end&&Number.isSafeInteger(f.tid)&&!seen.has(f.tid)&&
   /^-?\d{1,25}(\.\d{1,18})?$/.test(f.closedPnl)&&typeof f.closedPnl==='string','BAD_OBSERVATION')
  seen.add(f.tid)
  rows.push({coin:f.coin,tid:f.tid,time:f.time,closedPnl:f.closedPnl,fee:f.fee,px:f.px,sz:f.sz,side:f.side})
 }
 return {start,end,complete:list.length<2000,rows}
}
async function observe(key,request=fetch,readExternal=external,release,{atomic=false}={}){
 check(contexts.includes(key),'INVALID_ENVIRONMENT')
 const source=profiles[key]
 if(release)check(release.schema==='balanca.atomic/5'&&release.chain===source.network.chain&&release.network===key&&
  release.roles?.account&&release.source?.chain===source.hyper.chain&&release.source.asset===source.index,'SOURCE_IDENTITY')
 const spec=release?{...source,deployment:{account:release.roles.account}}:source,{network,index,deployment:p}=spec
 const started=Date.now(),signal=AbortSignal.timeout(11500)
 const query=(type,args={})=>json(network.infoURL,{type,...args},signal,request)
 const result={key,chain:network.chain,index,coin:'HYPE',started,errors:{}}
 const work={
  context:async()=>{
   const row=parseContext(await query('metaAndAssetCtxs'),'HYPE')
   check(row.index===index&&row.szDecimals===2,'WRONG_MARKET')
   return {...row,received:Date.now()}
  },
  book:async()=>{const data=await query('l2Book',{coin:'HYPE'});return parseBook(data,'HYPE',Date.now())},
  external:()=>readExternal(spec,signal)
 }
 if(p){
  const user=p.account
  work.account=async()=>{
   const s=await query('clearinghouseState',{user}),v=accountState(s,'HYPE')
   return {user,time:v.time,position:v.position,free:v.margin>0n?v.margin/10n**12n:0n,used:parseUnits(s.marginSummary.totalMarginUsed,18)}
  }
  work.orders=async()=>{
   const list=await query('openOrders',{user});check(Array.isArray(list)&&list.every(x=>typeof x.coin==='string'),'BAD_OBSERVATION')
   return {user,at:Date.now(),all:list.length,hype:list.filter(x=>x.coin==='HYPE').length}
  }
  if(!atomic)work.fills=async()=>{
   const startTime=started-86400000
   return {user,...fills(await query('userFillsByTime',{user,startTime,endTime:started}),startTime,started)}
  }
 }
 await Promise.all(Object.entries(work).map(async ([name,read])=>{
  try{result[name]=await read()}catch(e){
   const known=name==='external'&&['SOURCE_IDENTITY','WRONG_CHAIN','BYTECODE_MISMATCH','REORG','STALE_SOURCE','INVALID_PRICE'].includes(e?.message)
   result.errors[name]=known?e.message:signal.aborted?'TIMEOUT':reason(e)
  }
 }))
 result.completed=Date.now()
 return plain(result)
}
// Single flight in one Durable Object per environment. No client-selectable account, URL or RPC.
async function cached(storage,key,run=observe,clock=Date.now){
 check(contexts.includes(key),'INVALID_ENVIRONMENT')
 const slot='quotes18/'+key,old=storage.get(slot),now=clock()
 if(old?.next>now)return old.value
 storage.put(slot,{next:now+12000,value:old?.value||null})
 const current=await run(key)
 check(current?.key===key&&current.chain===profiles[key].network.chain,'WRONG_CHAIN')
 const previous=old?.value
 for(const name of ['book','context','account','orders','fills','external']){
  const prior=previous?.[name],row=current[name]
  const stamp=x=>x?.time??x?.received??x?.end??x?.at
  if(prior&&stamp(prior)>clock()-300000&&(!row||stamp(prior)>stamp(row))){
   current[name]=prior
   current.errors[name]||='BACKWARDS_BLOCK'
  }
 }
 const slow=Object.values(current.errors).includes('RPC_THROTTLED')
 storage.put(slot,{next:clock()+(slow?30000:6500),value:current})
 return current
}
// Each service invocation owns its I/O promises. Workers cannot await an
// in-flight fetch from a different request. Completed samples are immutable.
function candleReader(request=fetch,clock=Date.now,note){
 return require('../market/candles238.cjs').engine({
  history:require('../market/oracle.cjs').history,clock,note,
  load:(key,body,signal)=>json(profiles[key].network.infoURL,body,signal,request)
 })
}
async function candles(key,request=fetch,now,note){
 return candleReader(request,now==null?Date.now:()=>now,note)(key)
}
async function latestMark(key){
 const started=Date.now()
 const row=parseContext(await json(profiles[key].network.infoURL,{type:'metaAndAssetCtxs'},AbortSignal.timeout(6500),fetch),'HYPE')
 return {...row,started,received:Date.now()}
}
module.exports={latestMark,candleReader,candles,annotate,observe,cached,fills,external}
