'use strict'
// Hyperliquid feed quantities/prices are normalized to 18 decimals by sources.js.
// An unsigned proposal is never evidence of inclusion or authority to sign.
const {candleVolatility,estimate}=require('./analysis.js')
const {parseUnits,Interface}=require('../automation/readonly-ethers.mjs')
const abi=new Interface(require('../vault/BalancaAMM.abi.json'))
const abs=x=>x<0n?-x:x,min=(x,y)=>x<y?x:y,ceil=(x,y)=>(x+y-1n)/y
const one=10n**18n,scale=10n**12n
function history(rows,key,end){
 if(!Array.isArray(rows))throw Error('NO_CANDLES')
 const out=[]
 for(let time=end-6*60000;time<end;time+=60000){
  const found=rows.filter(c=>c.t===time)
  if(found.length!==1||found[0].T!==time+59999||found[0].s!=='HYPE'||found[0].i!=='1m')throw Error('BAD_CANDLES')
  const mid=parseUnits(found[0].c,18)
  if(mid<=0n)throw Error('BAD_CANDLES')
  out.push({source:'Hyperliquid Info',asset:'HYPE',env:key,time:time+59999,mid})
 }
 return {key,end,rmsBps:candleVolatility(out).rmsBps.toString(),count:out.length}
}
function propose(t,c,spec,size,prior,now=Date.now()){
 const issues=[],fail=x=>{if(!issues.includes(x))issues.push(x)}
 const {network,hyper,index}=spec,ctx=t?.context,book=t?.book,x=t?.external
 const result={issues,market:null,reference:null,ready:false,observedAt:now}
 const fresh=at=>Number.isSafeInteger(at)&&at<=now&&now-at<=15000
 if(t?.key!==network.env||t.chain!==network.chain||t.index!==index||t.coin!=='HYPE'||ctx?.index!==index||
    ctx?.szDecimals!==2||x?.chain!==hyper.chain||x.index!==index||!/^0x[0-9a-f]{64}$/i.test(x.hash))return {...result,issues:['SOURCE_IDENTITY']}
 if(t.stale||![t.started,ctx.received,x.time,book?.time].every(fresh))fail('STALE_SOURCE')
 try{
  const mark=BigInt(ctx.mark),oracle=BigInt(ctx.oracle),ref=BigInt(x.oracle),nativeMark=BigInt(x.mark)
  if([mark,oracle,ref,nativeMark].some(p=>p<=0n||p%scale||p/scale>=1n<<128n))throw Error()
  const gap=(a,b)=>abs(a-b)*10000n
  result.divergenceBps=Number(ceil(gap(mark,oracle),oracle))
  if(gap(mark,oracle)>oracle*100n||gap(oracle,ref)>ref*100n||gap(nativeMark,ref)>ref*100n)fail('PRICE_DIVERGENCE')
  if(gap(mark,nativeMark)>nativeMark*100n)fail('MARK_DISAGREEMENT')
  const rt=Math.floor(x.time/1000)
  result.reference={price:ref/scale,time:rt,block:x.height,hash:x.hash}
  if(!book?.bids.length||!book.asks.length){fail('INCOMPLETE_BOOK');return result}
  const [bids,asks]=[book.bids,book.asks].map((rows,side)=>rows.map(({price,size},i)=>{
   const p=BigInt(price),q=BigInt(size)
   if(p<=0n||q<=0n||(i&&(side?p<=BigInt(rows[i-1].price):p>=BigInt(rows[i-1].price))))throw Error()
   return {price:p,size:q}
  }))
  const bid=bids[0].price,ask=asks[0].price
  if(bid>=ask)throw Error()
  const spread=ceil((ask-bid)*20000n,ask+bid)
  // Conservative two-sided capacity within 1% of each top. Never advertise deeper liquidity.
  const capacity=rows=>rows.reduce((sum,r)=>sum+(abs(r.price-rows[0].price)*100n<=rows[0].price?r.size:0n),0n)
  const depth=min(capacity(bids),capacity(asks))
  if(!depth||depth>=1n<<128n||size<=0n||size>depth)fail('INSUFFICIENT_DEPTH')
  const slip=[estimate(bids,depth,false),estimate(asks,depth,true)].map(e=>e.slippageBps)
  const slippage=slip[0]>slip[1]?slip[0]:slip[1]
  if(ctx.funding==null||ctx.issues?.length)fail('INCOMPLETE_CONTEXT')
  const rate=BigInt(ctx.funding),funding=(rate<0n?-1n:1n)*ceil(abs(rate)*10000n,one)
  if(!c||c.key!==t.key||c.count!==6||c.end>now||now-c.end>=60000){fail('STALE_CANDLES');return result}
  const volatility=BigInt(c.rmsBps),time=Math.floor(Math.min(book.time,t.started)/1000)
  const m={oracle:oracle/scale,mark:mark/scale,depth,time,spread,slippage,funding,volatility}
  result.market=m
  result.expiresAt=Math.min(time,rt)+30
  if((spread+1n)/2n+volatility+slippage+abs(funding)+ceil(size*30n,depth)+4n>500n)fail('RISK_EDGE')
  if(prior){
   if(time<=Number(prior.market.time)||rt<=Number(prior.referenceTime))fail('NON_MONOTONIC')
   if(size>BigInt(prior.maxSize))fail('SIZE_LIMIT')
   result.remaining=BigInt(prior.market.depth)-BigInt(prior.consumed)
   if(result.remaining<0n)fail('INVALID_CONSUMPTION')
   result.expectedRevision=BigInt(prior.revision)+2n
  }
  if(!issues.length){
   result.calls={reporter:abi.encodeFunctionData('observe',[m]),verifier:abi.encodeFunctionData('attest',[ref/scale,rt])}
   result.ready=true
  }
 }catch{fail('INVALID_FEED')}
 return result
}
module.exports={history,propose}
