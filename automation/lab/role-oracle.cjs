'use strict'
// Independent public input oracle. No import of the production parsers,
// private handlers, executors, signing material, or a live connection.
// Inputs are retained in memory for one role and one observation only.
const {AbiCoder,keccak256,id}=require('../../vault/node_modules/ethers')
const assert=(x,k='REFERENCE_INPUT')=>{if(!x)throw Error(k)}
const scale=10n**18n
function decimal(x){
 assert(typeof x==='string'&&/^-?\d{1,24}(?:\.\d{1,18})?$/.test(x),'REFERENCE_DECIMAL')
 const [units,fraction='']=x.replace(/^-/,'').split('.')
 return BigInt(units+fraction.padEnd(18,'0'))*(x.startsWith('-')?-1n:1n)
}
function minutes(rows,end,now){
 assert(Number.isSafeInteger(end)&&end%60000===0&&now>=end&&now<end+60000,'REFERENCE_TIME')
 assert(Array.isArray(rows)&&rows.length===6,'REFERENCE_COUNT')
 let prev=0n,total=0n
 for(let i=0;i<6;i++){
   const r=rows[i]
   assert(r.t===end-(6-i)*60000&&r.T===r.t+59999&&r.s==='HYPE'&&r.i==='1m','REFERENCE_WINDOW')
   const n=decimal(r.c)
   assert(n>0n&&decimal(r.l)>0n&&decimal(r.l)<=n&&decimal(r.h)>=n&&
     decimal(r.l)<=decimal(r.o)&&decimal(r.o)<=decimal(r.h),'REFERENCE_OHLC')
   if(i)total+=((n-prev)*scale/prev)**2n
   prev=n
 }
 // Largest integral basis-point count whose squared value fits the
 // five squared returns. Independent of the production integer root.
 const rad=total/5n
 let lo=0n,hi=1n
 const fits=b=>(b*10n**14n)**2n<=rad
 while(fits(hi))hi*=2n
 while(hi-lo>1n){const m=(hi+lo)>>1n;if(fits(m))lo=m;else hi=m}
 return String(lo)
}
function retain(previous,b,r){
 const window=b.req
 assert(window.coin==='HYPE'&&window.interval==='1m'&&Number.isSafeInteger(window.endTime)&&
   (window.endTime+1)%60000===0&&window.startTime===window.endTime+1-360000,'REFERENCE_WINDOW')
 assert(Array.isArray(r)&&r.length<=64,'REFERENCE_COUNT')
 const rows=r.filter(x=>x.t>=window.startTime&&x.t<=window.endTime)
 const seen=new Set()
 for(const x of rows){
   assert(!seen.has(x.t)&&x.t%60000===0&&x.T===x.t+59999&&x.s==='HYPE'&&x.i==='1m','REFERENCE_WINDOW')
   seen.add(x.t)
 }
 if(previous){
   const delta=window.endTime-previous.b.req.endTime
   assert(previous.attempt===1&&(delta===0||delta===60000),'REFERENCE_RETRIES')
   for(const row of rows){
     const prior=previous.r.find(x=>x.t===row.t)
     if(prior)assert(['c','o','h','l','v','n'].every(k=>row[k]===prior[k]),'REFERENCE_CONFLICT')
   }
 }
 // An old window cannot supply a missing minute in a new response.
 return {b,r:rows,attempt:previous?2:1}
}
function make(network,account){
 assert(['mainnet','testnet'].includes(network))
 const isMain=network==='mainnet',index=isMain?159:135,chain=isMain?999:998
 const info=new Map(),hyper=new Map()
 function capture(host,b,r){
   if(host==='INFO'){
     if(['clearinghouseState','openOrders'].includes(b.type))assert(b.user===account)
     if(b.type==='candleSnapshot'){
       const next=retain(info.get(b.type),b,r)
       next.received=Date.now()
       info.set(b.type,next)
       return
     }
     assert(!info.has(b.type),'DUPLICATE_INPUT')
     info.set(b.type,{b,r})
   }else if(host==='HYPER'){
     const result=[].concat(r)
     assert(result.length===[].concat(b).length,'REFERENCE_BATCH')
     for(const req of [].concat(b)){
       const rows=result.filter(x=>x.id===req.id)
       assert(rows.length===1&&rows[0].jsonrpc==='2.0'&&!rows[0].error&&!hyper.has(req.method),'REFERENCE_BATCH')
       hyper.set(req.method,{b:req.params,r:rows[0].result})
     }
   }
 }
 function check({t,c},now){
   assert(info.size===5&&hyper.size===4,'REFERENCE_COUNT')
   const get=k=>info.get(k).r
   const [a,v]=get('metaAndAssetCtxs'),z=v[index]
   assert(a.universe.length===v.length&&a.universe[index].name==='HYPE'&&!a.universe[index].isDelisted&&
     a.universe.filter(x=>x.name==='HYPE').length===1&&a.universe[index].szDecimals===2,'REFERENCE_UNIVERSE')
   const state=get('clearinghouseState'),book=get('l2Book'),orders=get('openOrders')
   const names=state.assetPositions.map(o=>o.position.coin)
   assert(new Set(names).size===names.length&&state.time===t.account.time&&t.account.user===account&&t.orders.user===account,'REFERENCE_IDENTITY')
   const position=decimal(state.assetPositions.find(o=>o.position.coin==='HYPE')?.position.szi??'0')
   const summary=state.marginSummary,free=decimal(summary.accountValue)-decimal(summary.totalMarginUsed)
   assert(Array.isArray(orders)&&orders.length===0&&t.orders.all===0,'REFERENCE_ORDERS')
   assert(decimal(summary.totalMarginUsed)>=0n&&position===BigInt(t.account.position)&&
     (free>0n?free/1000000000000n:0n)===BigInt(t.account.free),'REFERENCE_MARGIN')
   assert(book.coin==='HYPE'&&book.time===t.book.time&&book.levels.length===2,'REFERENCE_LEVELS')
   for(const [i,side] of [t.book.bids,t.book.asks].entries()){
     assert(side.length>0&&side.length===book.levels[i].length,'REFERENCE_DEPTH')
     const prices=book.levels[i].map(r=>decimal(r.px))
     for(const [j,x] of side.entries()){
       assert(prices[j]===BigInt(x.price)&&prices[j]>0n&&decimal(book.levels[i][j].sz)===BigInt(x.size)&&BigInt(x.size)>0n&&
          (!j||(i?prices[j-1]<prices[j]:prices[j-1]>prices[j])),'REFERENCE_BOOK')
     }
   }
   assert(BigInt(t.book.bids[0].price)<BigInt(t.book.asks[0].price),'REFERENCE_BOOK')
   const end=info.get('candleSnapshot').b.req.endTime+1
   // First validate at receipt of the individual candle response. It can
   // expire while the siblings finish. The caller must renew and re-anchor
   // the whole affected set before either direction is evaluated.
   const received=info.get('candleSnapshot').received
   assert(received<=now&&c.key===network&&c.end===end&&c.count===6&&
      minutes(get('candleSnapshot'),end,received)===String(c.rmsBps),'REFERENCE_VOL')
   const call=hyper.get('eth_call'),code=hyper.get('eth_getCode'),block=hyper.get('eth_getBlockByNumber'),h=t.external
   const addr='0xca11bde05977b3631167028862be2a173976ca11'
   assert(call.b[0].to.toLowerCase()===addr&&code.b[0].toLowerCase()===addr&&
     keccak256(code.r)==='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891','REFERENCE_CODE')
   const abi=AbiCoder.defaultAbiCoder()
   function decode(types,value){
     const fields=abi.decode(types,value)
     assert(abi.encode(types,fields)===value.toLowerCase(),'REFERENCE_ABI')
     return fields
   }
   const data=call.b[0].data
   assert(call.b[1]==='latest'&&data.slice(0,10)===id('aggregate((address,bytes)[])').slice(0,10),'REFERENCE_CALL')
   const [calls]=decode(['tuple(address,bytes)[]'],'0x'+data.slice(10))
   const [n,raw]=decode(['uint256','bytes[]'],call.r)
   assert(raw.length===8&&calls.length===8&&calls.slice(0,3).every(q=>q[0].toLowerCase()===addr))
   for(const [j,name] of ['getCurrentBlockTimestamp','getChainId','getLastBlockHash'].entries()){
     assert(calls[j][1]===id(name+'()').slice(0,10),'REFERENCE_SELECTOR')
     assert(/^0x[a-f0-9]{64}$/i.test(raw[j]),'REFERENCE_HEADER')
   }
   assert(BigInt(raw[0])*1000n<=BigInt(now),'REFERENCE_TIME')
   const [meta]=decode(['tuple(string,uint32,uint8,uint8,bool)'],raw[3])
   assert(meta[0]==='HYPE'&&meta[2]===2n,'REFERENCE_ASSET')
   for(const [j,to] of [0x80a,0x800,0x80f,0x806,0x807].entries())assert(BigInt(calls[j+3][0])===BigInt(to))
   for(const j of [3,6,7])assert(decode(['uint32'],calls[j][1])[0]===BigInt(index))
   const [owner,asset]=decode(['address','uint16'],calls[4][1])
   const [dex,marginOwner]=decode(['uint32','address'],calls[5][1])
   assert(asset===BigInt(index)&&owner===account&&marginOwner===account&&dex===0n&&h.account===account,'REFERENCE_ACCOUNT')
   assert(+hyper.get('eth_chainId').r===chain&&+raw[1]===chain&&h.chain===chain&&h.index===index&&t.index===index&&
     t.key===network&&t.chain===chain*100+1&&h.hash===block.r.hash&&h.hash===raw[2]&&
     block.b[0]===h.height&&code.b[1]===h.height&&block.r.number===h.height&&n===1n+BigInt(h.height)&&
     h.time===Number(block.r.timestamp)*1000&&BigInt(block.r.timestamp)<=BigInt(raw[0]),'REFERENCE_ANCHOR')
   const [lot]=decode(['int64','uint64','int64','uint32','bool'],raw[4])
   const [eq,used]=decode(['int64','uint64','uint64','int64'],raw[5])
   for(const j of [6,7])decode(['uint64'],raw[j])
   assert(lot*10n**16n===BigInt(h.position)&&(eq>used?eq-used:0n)===BigInt(h.free),'REFERENCE_HEDGE')
   for(const t0 of [h.time,book.time,state.time,t.started])assert(Number.isSafeInteger(t0)&&t0<=now&&now-t0<15000,'REFERENCE_TIME')
   const m=decimal(z.markPx),o=decimal(z.oraclePx),lm=BigInt(raw[6])*10n**14n,lo=BigInt(raw[7])*10n**14n
   assert(m===BigInt(t.context.mark)&&o===BigInt(t.context.oracle)&&lm===BigInt(h.mark)&&lo===BigInt(h.oracle)&&
     decimal(z.funding)===BigInt(t.context.funding)&&[m,o,lm,lo].every(x=>x>0n),'REFERENCE_PRICES')
   const within=(x,y)=>x*100n>=y*99n&&x*100n<=y*101n
   // These fields are scoped to the public projection only. No vector pin.
   return {agrees:within(m,lm)&&within(o,lo),infoSpread:within(m,o),hyperSpread:within(lm,lo),
     positionAgrees:position===BigInt(h.position),marginAgrees:BigInt(t.account.free)===BigInt(h.free)}
 }
 return {capture,check}
}
module.exports={make,minutes,decimal,retain}
