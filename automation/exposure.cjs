'use strict'
const {check}=require('./config.cjs')
const abs=x=>x<0n?-x:x
// Denominators are distinct. Positive inventory needs a short for coverage.
function explain(held,target,position,freeMargin,minimum,paused){
 check(typeof held==='bigint'&&held>=0n&&typeof target==='bigint'&&target>=0n&&
  (position===null||typeof position==='bigint')&&(freeMargin===null||typeof freeMargin==='bigint'&&freeMargin>=0n)&&
  typeof minimum==='bigint'&&minimum>=0n&&typeof paused==='boolean','INVALID_INVENTORY')
 const deviation=held-target,net=position===null?null:held+position
 const ratio=x=>!x||position===null?null:x*position<0n?abs(position)*10000n/abs(x):0n
 const reasons=[]
 if(paused)reasons.push('MARKET_PAUSED')
 if(position===null)reasons.push('POSITION_UNCONFIRMED')
 if(freeMargin===null)reasons.push('MARGIN_UNCONFIRMED')
 else if(freeMargin<minimum)reasons.push('MARGIN_DEFICIT')
 if(position!==null&&abs(deviation+position)>abs(deviation))reasons.push('HEDGE_INCREASES_DEVIATION')
 return {held,target,deviation,net,position,gross:position===null?null:held+abs(position),
  residual:net===null?null:net-target,coverageInventoryBps:ratio(held),coverageDeviationBps:ratio(deviation),
  freeMargin,minimum,reasons,maySign:false}
}
module.exports={explain}
