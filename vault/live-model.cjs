'use strict'
// Read-only projection. No contract handles, signer, callback or transaction state cross this boundary.
const {postRotation:verified}=require('../automation/config.cjs')
const {explain}=require('../automation/exposure.cjs')
const {estimate}=require('../market/analysis.js')
const {parseUnits}=require('ethers')
const E=10n**18n
const expect=ok=>{if(!ok)throw Error('Invalid observation')}
const integer=x=>{expect(typeof x==='string'&&/^-?\d{1,78}$/.test(x));return BigInt(x)}
const uint=x=>{const v=integer(x);expect(v>=0n);return v}
const hash=x=>/^0x[\da-f]{64}$/i.test(x)&&BigInt(x)>0n
const abs=n=>n<0n?-n:n
const outside=(a,b)=>abs(a-b)*100n>b
const valid=(t,now)=>Number.isSafeInteger(t)&&t<=now+2000&&now-t<15000
function reserve(row,token){
 expect(row?.token===token)
 const names=['reserves','committed','hedge','fees']
 const v=Object.fromEntries(names.map(k=>[k,uint(row[k])]))
 v.available=v.reserves-v.committed-v.hedge
 expect(v.available>=0n&&(row.available==null||uint(row.available)===v.available))
 return {...v,token}
}
function deployment(raw,p,now){
 if(!p)return null
 const o=raw.observed,state=o?.live?.state,ledger=o?.protocol
 const history=raw.history||[]
 const latest=history[0]
 let base,quote,stamp,height,target,paused
 if(state){
  expect(state.amm===p.amm&&state.market===p.market&&state.mandate===p.mandate&&state.account===p.account&&
   state.witness===p.witness&&state.reconciler===p.reconciler&&state.guardian===p.guardian&&state.operator===p.operator&&
   uint(state.unit)===E&&uint(state.maxAge)===300n&&ledger.market===p.market&&hash(o.block.hash))
  base=reserve(ledger.rows[0],p.base);quote=reserve(ledger.rows[1],p.usd)
  stamp=Number(BigInt(o.block.timestamp))*1000;height=Number(BigInt(o.block.number));target=uint(ledger.target);paused=ledger.paused
  expect(base.reserves-target===integer(ledger.inventoryDeviation)&&uint(state.FEE)<=10000n)
 }
 if(latest&&!state){
  expect(raw.registered===p.amm&&hash(latest.hash)&&Number.isSafeInteger(latest.height))
  const v=JSON.parse(latest.body)
  expect((v.market||v.reported_marketId)===p.market&&uint(v.unit)===E)
  base=reserve(v.base,p.base);quote=reserve(v.quote,p.usd)
  stamp=latest.stamp;height=latest.height;target=uint(v.target);paused=v.paused
  expect(base.reserves-target===integer(v.exposure))
 }
 if(!base)return null
 expect(Number.isSafeInteger(stamp)&&stamp<=now+2000&&typeof paused==='boolean'&&Number.isSafeInteger(height)&&height>0)
 // Preserve a coherent risk + reserve block. The chart can independently advance past this point.
 const g=state??null
 return {base,quote,paused,target,height,stamp,state:g,provider:g?'Alchemy':'D1 · finalized',
  historical:now-stamp>=30000,fee:state?uint(state.FEE):null,cap:state?uint(state.maxSize):null,minimum:g?uint(g.minMargin):null,
  account:p.account,address:p.amm,limitsAt:state?Number(o.block.number):null}
}
function model(raw,c,now=Date.now(),profile=verified){
 expect(['testnet','mainnet'].includes(c.key)&&raw.network===c.key&&raw.chain===c.chain&&raw.writes===0&&raw.maySign===false)
 const v5=raw.planHash?require('./market234.cjs').scope(c,raw):null
 if(v5)expect(!raw.registered&&!raw.observed&&!raw.events&&!raw.history)
 const p=v5?null:profile?.chain===c.chain?profile:null
 const account=v5?.input.account??p?.account,index=c.key==='testnet'?135:159,hyper=c.key==='testnet'?998:999
 const t=raw.tape,o=raw.observed
 expect(!o||o.chain===c.chain)
 expect(!t||t.chain===c.chain&&t.key===c.key&&t.index===index&&t.coin==='HYPE')
 if(!p&&!v5)expect(!raw.registered&&!o?.protocol&&!o?.live?.state&&!t?.account&&!t?.orders&&!t?.fills&&!t?.external?.account)
 if(raw.registered||raw.events?.length||raw.history?.length)expect(p&&raw.registered===p.amm)
 const s=deployment(raw,p,now)
 const external=t?.external,ctx=t?.context
 if(external)expect(external.chain===hyper&&external.index===index&&hash(external.hash)&&(!external.account||external.account===account))
 if(ctx)expect(ctx.index===index&&ctx.szDecimals===2)
 for(const v of [t?.account,t?.fills,t?.orders])if(v)expect(v.user===account)
 const freshInfo=ctx&&valid(ctx.received,now)&&valid(t.started,now)&&!t.errors?.context
 const freshL1=external&&valid(external.time,now)&&valid(t.started,now)&&!t.errors?.external
 const observed=t?.account&&valid(t.account.time,now)&&valid(t.started,now)&&!t.errors?.account
 const mark=ctx?.mark==null?null:uint(ctx.mark),oracle=ctx?.oracle==null?null:uint(ctx.oracle)
 const lmark=external?uint(external.mark):null,loracle=external?uint(external.oracle):null
 const gap=mark&&oracle?abs(mark-oracle)*10000n/oracle:null
 const sourceGap=mark&&oracle&&lmark&&loracle?outside(mark,lmark)||outside(oracle,loracle):null
 const quality=!mark||!oracle?'Unavailable':!freshInfo?'Historical':outside(mark,oracle)?'Mark / oracle > 1%':
  !freshL1?'Info only':sourceGap||outside(lmark,loracle)?'Source divergence':'Within 1% at read'
 const position=observed?integer(t.account.position):null,free=observed?uint(t.account.free):null
 const matched=freshL1&&external.account&&observed?position===integer(external.position)&&free===uint(external.free):null
 let book=null
 const b=t?.book
 if(b&&valid(t.started,now)&&valid(b.time,now)&&!t.errors?.book){
  const side=(rows,dir)=>{
   expect(Array.isArray(rows)&&rows.length<=20)
   const levels=rows.map(r=>({price:uint(r.price),size:uint(r.size)}))
   expect(levels.every((r,i)=>r.price>0n&&r.size>0n&&(!i||(r.price-levels[i-1].price)*dir>0n)))
   return levels
  }
  const bids=side(b.bids,-1n),asks=side(b.asks,1n),bid=bids[0]?.price,ask=asks[0]?.price
  expect(!bid||!ask||bid<ask)
  const depth=rows=>rows.reduce((sum,r)=>sum+r.size,0n)
  book={time:b.time,bid,ask,bids,asks,bidSize:depth(bids),askSize:depth(asks),spread:bid&&ask?ask-bid:null}
 }
 const nav=!s?null:s.base.reserves===0n?s.quote.reserves:freshInfo&&mark?s.base.reserves*mark/10n**30n+s.quote.reserves:null
 const risk=s?explain(s.base.reserves,s.target,position,free,s.minimum??p.minMargin,s.paused):null
 const arb=o?.live?.arb
 if(arb)expect(uint(arb.id)===BigInt(c.chain)&&uint(arb.height)===BigInt(o.block.number)&&uint(arb.version)>0n)
 const finalityLag=o?.block?.timestamp&&o.finalized?.timestamp?
  Number(BigInt(o.block.timestamp)-BigInt(o.finalized.timestamp)):null
 return {key:c.key,chain:c.chain,index,hyper,observedAccount:account,reference:c.chain===99901?raw.reference:null,finalityLag,market:s,mark,oracle,gap,lmark,loracle,external,sourceGap,quality,matched,
  freshInfo:!!freshInfo,freshL1:!!freshL1,stamp:ctx?.received,started:t?.started,book,position,free,nav,risk,accountTime:t?.account?.time,
  orders:t?.orders&&valid(t.started,now)&&valid(t.orders.at,now)&&!t.errors?.orders?t.orders:null,
  funding:ctx?.funding==null?null:integer(ctx.funding),fills:t?.errors?.fills?null:t?.fills,controls:p?raw.controls:v5&&raw.controls?.enabled===false&&raw.controls?.dryRun===true&&typeof raw.controls.emergency==='boolean'&&Number.isSafeInteger(raw.controls.at)&&now>=raw.controls.at-1500&&now-raw.controls.at<600000?raw.controls:null,arb,
  archive:p?{history:raw.history||[],events:raw.events||[],cursors:raw.cursors||[]}:null,readOnly:true,maySign:false,
  error:raw.lastError||raw.indexError,errors:t?.errors||{}}
}
function realized(data,hours,now=Date.now()){
 const f=data.fills
 if(!f?.complete||!valid(f.end,now)||f.start>f.end-hours*3600000)return null
 const seen=new Set()
 let value=0n
 for(const row of f.rows){
  expect(Number.isSafeInteger(row.tid)&&!seen.has(row.tid)&&row.coin==='HYPE'&&row.time>=f.start&&row.time<=f.end)
  seen.add(row.tid)
  if(row.time>=f.end-hours*3600000)value+=parseUnits(row.closedPnl,18)
 }
 return value
}
function indicative(view,amount,buy,now=Date.now()){
 const book=view.book,s=view.market
 if(!book||!valid(book.time,now)||amount<=0n||!view.freshInfo||!valid(view.started,now))return null
 const q=estimate(buy?book.asks:book.bids,amount,buy)
 if(q.remaining||q.vwap==null)return null
 const gross=(q.quote+(buy?10n**12n-1n:0n))/10n**12n
 const fee=s?.fee!=null?(gross*s.fee+9999n)/10000n:null
 const net=fee==null?null:buy?gross+fee:gross-fee
 if(gross<=1n||net!==null&&net<=0n)return null
 return {gross,fee,value:net??gross,price:q.vwap,slippage:q.slippageBps,impact:q.impactCost,executable:false,gas:null}
}
module.exports={model,realized,indicative,valid,reserve}
