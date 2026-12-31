'use strict'
// One compiled public observer per isolated runner. Discard response bodies
// at exit. No cross-case fallback, market admission, private call or consent.
const fs=require('node:fs'),path=require('node:path')
const {add,options}=require('./private-matrix.cjs')
const {rpc}=require('./private-reference.cjs')
const {providers}=require('./audit/meter.cjs')
const {decimal,minutes}=require('../lab/role-oracle.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const abi=require('../../vault/node_modules/ethers').AbiCoder.defaultAbiCoder()
const ok=(v,k='INVALID')=>{if(!v)throw Error(k)}
const log=s=>process.stdout.write('OBS2312A '+s+'\n')
function checkBook(book,tape,mark,oracle,nativeMark,nativeOracle){
 ok(book?.coin==='HYPE'&&Array.isArray(book.levels)&&book.levels.length===2,'BOOK')
 for(const [j,side] of book.levels.entries()){
  const projected=tape?.book?.[j?'asks':'bids']
  ok(Array.isArray(side)&&side.length<=20&&(!tape||projected?.length===side.length),'BOOK')
  for(const [k,row] of side.entries()){
   const price=decimal(row.px),size=decimal(row.sz)
   ok(price>0n&&size>0n&&(!k||(price-decimal(side[k-1].px))*(j?1n:-1n)>0n),'BOOK')
   if(tape)ok(BigInt(projected[k].price)===price&&BigInt(projected[k].size)===size,'PROJECTION')
  }
 }
 const [bids,asks]=book.levels
 const gap=(a,b)=>(a>b?a-b:b-a)*100n>b
 const basis=gap(mark,oracle)||gap(nativeMark,nativeOracle)
 if(!bids.length||!asks.length){
  const empty=!bids.length&&!asks.length?'BOOK':bids.length?'ASK':'BID'
  throw Error('EMPTY_'+empty+(basis?'_BASIS':''))
 }
 ok(decimal(bids[0].px)<decimal(asks[0].px),'BOOK')
 ok(!basis,'BASIS')
}
async function run(mode,dir){
 const i=['reader','automation','oracle'].indexOf(mode)
 ok(i>=0)
 const idx=[0,3,4][i],test=idx===3,network=test?'testnet':'mainnet'
 const p=require('../v5/runtime234.cjs').plans()[network],user=test?require('../controlled/post-config.cjs').pins.account:p.roles.account
 const coin=test?135:159,suffix=test?'_TEST':'',info='HYPER_INFO'+suffix,evm='HYPER_EVM'+suffix
 const root=fs.realpathSync(dir)
 const {capacity,close}=await require('../lab/integrated-native.cjs').start(root,fs.mkdtempSync(path.join(root,'observer-')))
 const sdk=require('miniflare'),workers=[],pending=new Map(),seen=new Set(),raw=new Map(),calls=[],held=new Set()
 const fees=new Map(Object.entries({clearinghouseState:2,openOrders:20,l2Book:2,metaAndAssetCtxs:20,userFillsByTime:120,candleSnapshot:21}))
 let mf,deadline,started=0,sent=0,ack=0,denied=0,bad=0,issue,units=0,total=0
 const safe=e=>/^(SCOPE|ACCOUNT|BAND|STALE|SOURCE|METER|REFERENCE_[A-Z_]+|BOOK|EMPTY_(BOOK|ASK|BID)(_BASIS)?|BASIS|ANCHOR|POSITION|HTTP_[1-5]\d\d|HISTORY|PROJECTION|CLOCK)$/.test(e?.message)?e.message:'INVALID'
 const guard=fn=>async req=>{
  try{return await fn(req)}
  catch(e){issue??=safe(e);bad++;return new sdk.Response(null,{status:403})}
 }
 const meter=guard(async req=>{
  const x=await req.json()
  ok(req.url==='https://capacity.invalid/read'&&req.method==='POST'&&[info,evm].includes(x.source),'SCOPE')
  const key=x.source+'/'+x.weight+'/'+x.units
  if(x.op==='start'){
   ok(!seen.has(x.id)&&seen.size<24&&x.rank===(x.units===120?3:idx===4?1:2),'METER')
   seen.add(x.id)
   // Avoid handing two indistinguishable pending requests to this case.
   const end=Date.now()+1800
   while(held.has(key)&&Date.now()<end)await new Promise(r=>setTimeout(r,10))
   ok(!held.has(key)&&!req.signal.aborted,'METER')
   held.add(key)
  }else ok(x.op==='release'&&pending.get(x.id)?.source===x.source,'METER')
  const r=await capacity.fetch(req.url,{method:'POST',body:JSON.stringify(x)})
  ok(r.ok,'METER')
  const y=await r.json()
  if(x.op==='start'){
   if(y.admit){pending.set(x.id,{...x,key});started++}
   else{held.delete(key);denied++}
  }else{
   const q=pending.get(x.id)
   if(!q.used)held.delete(q.key)
   ok(y.closed&&pending.delete(x.id),'METER');ack++
  }
  return sdk.Response.json(y)
 })
 const outbound=guard(async req=>{
  const source=[info,evm].find(k=>req.url===providers[k])
  ok(!issue&&source&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'),'SCOPE')
  const body=await req.text(),b=JSON.parse(body),rows=[].concat(b)
  const fee=source===info?fees.get(b.type):rows.length
  ok(body.length<4096&&fee&&rows.length<=5,'SCOPE')
  if(source===info){
   units+=fee;ok(units<=206,'SCOPE')
   if(['openOrders','userFillsByTime','clearinghouseState'].includes(b.type))ok(b.user===user,'ACCOUNT')
   if(b.type==='l2Book')ok(b.coin==='HYPE','BOOK')
   if(b.type==='userFillsByTime')ok(b.endTime-b.startTime===86400000&&Math.abs(Date.now()-b.endTime)<15000,'HISTORY')
   if(b.type==='candleSnapshot')ok(idx===4&&b.req.coin==='HYPE'&&b.req.interval==='1m'&&b.req.endTime-b.req.startTime===359999,'SCOPE')
  }else{
   total+=fee;ok(total<=12,'SCOPE')
   for(const x of rows){
    ok(x.jsonrpc==='2.0'&&['eth_chainId','eth_getBlockByNumber','eth_call'].includes(x.method),'SCOPE')
    if(x.method==='eth_getBlockByNumber')ok(x.params[1]===false,'SCOPE')
    if(x.method==='eth_call'){
     const [arg,tag]=x.params
     const n=Number(BigInt(arg.to))
     ok([0x800,0x80a,0x80f,0x806,0x807].includes(n)&&/^0x[0-9a-f]+$/.test(tag),'SCOPE')
     const data=n===0x800?abi.encode(['address','uint16'],[user,coin]):n===0x80f?
       abi.encode(['uint32','address'],[0,user]):abi.encode(['uint32'],[coin])
     ok(arg.data===data,'ACCOUNT')
    }
   }
  }
  const hits=[...pending.values()].filter(x=>!x.used&&x.source===source&&x.units===fee&&x.weight===rows.length)
  ok(hits.length===1,'METER')
  hits[0].used=true;held.delete(hits[0].key);sent++
  const signal=AbortSignal.any([req.signal,deadline,AbortSignal.timeout(7300)])
  const r=await fetch(req.url,{method:'POST',body,credentials:'omit',redirect:'error',headers:{'content-type':'application/json'},signal})
  if(!r.ok||r.headers.has('retry-after')){
   issue='HTTP_'+(r.ok?503:r.status)
   await r.body?.cancel()
   return new sdk.Response(null,{status:r.ok?503:r.status,headers:r.headers.has('retry-after')?{'Retry-After':r.headers.get('retry-after')}:{}})
  }
  const {data,response}=await bounded(r,2097152,signal)
  if(source===info){ok(!raw.has(b.type),'SCOPE');raw.set(b.type,data)}
  else calls.push(...rpc(b,data))
  return new sdk.Response(await response.arrayBuffer(),{headers:{'content-type':'application/json'}})
 })
 let state,stage='SETUP'
 try{
  await add(workers,idx,meter,outbound,true)
  mf=new sdk.Miniflare(options(sdk,workers))
  const w=await mf.getWorker('invoke'+idx)
  deadline=AbortSignal.timeout(18000)
  const x=await (await w.fetch('https://isolated.invalid/')).json()
  ok(x.id===idx+1&&x.chain===p.chain&&x.scope==='UNSIGNED'&&!x.maySign&&x.writes===0&&x.certified===0&&x.executable===false,'SOURCE')
  stage='HEADERS'
  const t=x.value.tape,z=x.value.market?.prices,now=Date.now()
  const [meta,ctx]=raw.get('metaAndAssetCtxs'),book=raw.get('l2Book'),account=raw.get('clearinghouseState')
  const heads=calls.filter(x=>x.method==='eth_getBlockByNumber'),h=heads[0].result
  ok(meta.universe[coin].name==='HYPE'&&meta.universe[coin].szDecimals===2&&!meta.universe[coin].isDelisted,'ACCOUNT')
  ok(heads.length===3&&heads.every(({result:r})=>r.hash===h.hash&&r.number===h.number&&r.timestamp===h.timestamp)&&
    h.hash===(t?t.external.hash:z.hash)&&calls.filter(x=>x.method==='eth_chainId'&&Number(x.result)===(test?998:999)).length===2,'ANCHOR')
  for(const ts of [account.time,book.time,Number(h.timestamp)*1000])ok(Number.isSafeInteger(ts)&&ts<=now&&now-ts<15000,'STALE')
  const read=(n,types)=>{
   const rows=calls.filter(x=>x.method==='eth_call'&&Number(x.params[0].to)===n)
   ok(rows.length===1&&rows[0].params[1]===h.number,'ANCHOR')
   const v=abi.decode(types,rows[0].result)
   ok(abi.encode(types,v)===rows[0].result.toLowerCase(),'ANCHOR')
   return v
  }
  stage='ASSET'
  const [asset]=read(0x80a,['tuple(string,uint32,uint8,uint8,bool)'])
  ok(asset[0]==='HYPE'&&asset[2]===2n,'ACCOUNT')
  const [lots]=read(0x800,['int64','uint64','int64','uint32','bool'])
  const [equity,used]=read(0x80f,['int64','uint64','uint64','int64'])
  stage='ACCOUNT'
  const pos=account.assetPositions.filter(v=>v.position.coin==='HYPE')
  const margin=decimal(account.marginSummary.accountValue)-decimal(account.marginSummary.totalMarginUsed)
  const free=equity>used?equity-used:0n
  ok(pos.length<=1&&lots*10n**16n===decimal(pos[0]?.position.szi??'0')&&free===(margin>0n?margin/10n**12n:0n)&&
   BigInt(t?t.account.position:x.value.market.dedicated.position)===lots*10n**16n&&
   BigInt(t?t.account.free:x.value.market.dedicated.free)===free&&raw.get('openOrders').length===0,'POSITION')
  ok(raw.get('userFillsByTime').length<2000&&(t?t.fills.complete:x.value.market.dedicated.complete),'HISTORY')
  stage='PRICES'
  for(const [k,n] of [['mark',0x806],['oracle',0x807]]){
   const a=decimal(ctx[coin][k+'Px']),b=read(n,['uint64'])[0]*10n**14n
   ok(a>0n&&b>0n&&a*100n>=99n*b&&a*100n<=101n*b&&BigInt((t?t.context:z)[k])===a&&
    BigInt(t?t.external[k]:z[k==='mark'?'externalMark':'externalOracle'])===b,'BAND')
  }
  stage='BOOK'
  checkBook(book,t,decimal(ctx[coin].markPx),decimal(ctx[coin].oraclePx),
    read(0x806,['uint64'])[0]*10n**14n,read(0x807,['uint64'])[0]*10n**14n)
  stage='CANDLES'
  if(idx===4){
   const end=Math.floor(now/60000)*60000
   minutes(raw.get('candleSnapshot').filter(q=>q.t>=end-360000&&q.t<end),end,now)
  }
  ok(!deadline.aborted&&!pending.size&&!held.size&&!denied&&!bad&&started===ack&&sent===ack,'METER')
  state='MATCH'
 }catch(e){state=issue??(safe(e)==='INVALID'?'INVALID_'+stage:safe(e));process.exitCode=1}
 finally{
  try{if(mf)await mf.dispose()}finally{await close()}
  log([mode,state,'START='+started,'SENT='+sent,'ACK='+ack,'DENY='+denied,'INVALID='+bad,'INFO='+units,'HYPER='+total,'PRIVATE=0 CERTIFIED=0'].join(' '))
 }
}
module.exports={checkBook}
if(require.main===module)run(...process.argv.slice(2)).catch(()=>{log('STOP');process.exitCode=1})
