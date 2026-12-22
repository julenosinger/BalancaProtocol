'use strict'
// Keep observations at original times. Promote a mark only after rechecking
// its exact block against a subsequent finalized head.
const {canonical}=require('./chain.cjs')
const {check}=require('./config.cjs')
function capture(p,result,ctx){
 const {block,protocol:v}=result,stamp=Number(block.timestamp)*1000
 check(v.market===p.market&&ctx.index===require('./networks.cjs').profile(p).index&&ctx.szDecimals===2&&
  ctx.started<=ctx.received&&Math.abs(stamp-ctx.started)<=15000&&Math.abs(stamp-ctx.received)<=15000&&ctx.mark>0n,'STALE_SOURCE')
 const [base,quote]=v.rows,unit=10n**18n
 check(base.token===p.base&&quote.token===p.usd&&base.reserves-v.target===v.inventoryDeviation,'RESERVE_MISMATCH')
 const indicative={source:'Hyperliquid Info',received:ctx.received,started:ctx.started,index:ctx.index,mark18:ctx.mark,
  value:base.reserves*ctx.mark/10n**30n+quote.reserves}
 const body=JSON.stringify({base,quote,unit,exposure:v.inventoryDeviation,target:v.target,market:p.market,
  revision:result.live.state.revision,paused:v.paused,indicative,mark:null,nav:null},(_,x)=>typeof x==='bigint'?String(x):x)
 return {block,row:{height:Number(block.number),stamp,hash:block.hash,body}}
}
async function stage(storage,slot,p,call,r,tick){
 const list=storage.get(slot)||[],pending=list.filter(x=>x.row.stamp>Date.now()-86400000)
 if(tick&&!pending.some(x=>x.block.number===r.block.number))pending.push(capture(p,r,tick))
 const idx=pending.findIndex(x=>BigInt(x.block.number)<=BigInt(r.finalized.number))
 storage.put(slot,pending.slice(-144))
 if(idx<0)return
 const [item]=pending.splice(idx,1)
 try{await canonical(call,item.block)}
 catch(e){if(e.message==='REORG')storage.put(slot,pending);throw e}
 const marked=[...(storage.get(slot+'/recent')||[]),item.row].slice(-12)
 storage.put(slot+'/recent',marked)
 storage.put(slot,pending)
 return marked
}
module.exports={capture,stage}
