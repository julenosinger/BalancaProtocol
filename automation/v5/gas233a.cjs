'use strict'
// Only administrative deployment requests, in integer wei and gas units.
// The hash binds the actions, but not the fee budget. Keep the latter separate.
const F=require('./finality.cjs'),{check}=F
const {uint}=require('./fees233a.cjs')
const {toQuantity:hex}=require('./hash23.mjs')
const min=(a,b)=>a<b?a:b
const max=(a,b)=>a>b?a:b
const dist=(a,b)=>a>b?a-b:b-a
function budget(p){
 return p.actions.reduce((s,x)=>s+BigInt(x.gas)*BigInt(p.priceCapWei),0n)
}
function policy(p,i,choice={}){
 const mode=choice.mode??'auto',authorized=BigInt(p.priceCapWei),step=BigInt(p.actions[i].gas)
 const cap=uint(choice.cap??authorized),limit=uint(choice.limit??step)
 check(['auto','legacy','eip1559'].includes(mode)&&cap>0n&&cap<=authorized&&limit>0n&&limit<=step,'GAS_LIMIT')
 return {mode,cap,limit}
}
function quote(p,i,fees,views,choice={},previous){
 const {mode,cap,limit}=policy(p,i,choice)
 const spent=uint(fees.feeWei)
 check(spent!==null,'BAD_GAS_EVIDENCE')
 const left=budget(p)-spent
 check(left>0n,'BUDGET_EXHAUSTED')
 check(views.length===2,'SECOND_PROVIDER_REQUIRED')
 const [a,b]=views.map(v=>uint(v.gas)),[x,y]=views.map(v=>uint(v.price))
 check([a,b,x,y].every(n=>n>0n),'BAD_GAS_EVIDENCE')
 const [u,v]=views.map(w=>uint(w.base))
 if(u!==null&&v!==null)check(u===v,'BASE_FEE_CONFLICT')
 const london=u!==null&&v!==null
 check(mode!=='eip1559'||london,'EIP1559_UNAVAILABLE')
 const dynamic=london&&mode!=='legacy'&&(mode==='eip1559'||choice.prefer1559===true)
 const base=u??v??0n,price=max(base,max(x,y))
 const estimate=max(a,b)
 if(estimate>limit||price>cap)throw Object.assign(Error('GAS_LIMIT'),{
  bounds:{estimate:String(estimate),price:String(price),limit:String(limit),cap:String(cap)}})
 // Keep the original 15% execution cushion. Also cover one more observed
 // change (temporal drift or RPC spread, whichever was greater). Never
 // exceed the authorized step, or buy more gas than the remaining budget.
 const drift=previous==null?0n:dist(estimate,uint(previous))
 const headroom=(estimate*15n+99n)/100n+max(dist(a,b),drift)
 const ceiling=dynamic?cap:price
 const gas=min(limit,min(estimate+headroom,left/ceiling))
 check(gas>=estimate,'BUDGET_EXHAUSTED')
 const worst=gas*ceiling
 check(views.every(w=>uint(w.balance)>=worst),'INSUFFICIENT_BUDGET')
 // The RPC's total gas price is a live suggestion. On a base-fee chain
 // only its premium over the canonical base fee is offered as a tip.
 const fields=dynamic?{type:'0x2',gas:hex(gas),maxFeePerGas:hex(ceiling),maxPriorityFeePerGas:hex(price-base)}:
  {gas:hex(gas),gasPrice:hex(price)}
 return {fields,model:dynamic?'EIP-1559':'Legacy',estimate:Number(estimate),price:Number(price),
  expectedWei:String(estimate*price),worstWei:String(worst),availableWei:String(left),spentWei:fees.feeWei,
  stepWei:String(min(left,limit*cap)),cap:String(cap),limit:String(limit),baseWei:london?String(base):null}
}
function request(p,i,tx,gasPlan){
 const dynamic=tx.type==='0x2'
 const allowed=['chainId','nonce','from','to','value','data','gas',...(dynamic?['type','maxFeePerGas','maxPriorityFeePerGas']:['gasPrice'])]
 check(Object.keys(tx).every(k=>allowed.includes(k)),'BAD_HANDOFF')
 const n=BigInt(F.quantity(tx.gas)),amount=dynamic?tx.maxFeePerGas:tx.gasPrice
 const read=v=>{check(typeof v==='string'&&/^0x(0|[1-9a-f][0-9a-f]*)$/.test(v),'BAD_HANDOFF');return uint(v)}
 const price=read(amount),tip=dynamic?read(tx.maxPriorityFeePerGas):null
 const {limit,cap}=policy(p,i,gasPlan)
 check(n>0n&&n<=limit&&price>0n&&price<=cap&&(!dynamic||tip<=price),'GAS_LIMIT')
 if(gasPlan){
  check(n*price+uint(gasPlan.spentWei)<=budget(p),'BUDGET_EXHAUSTED')
  check(Object.entries(gasPlan.fields).every(([k,v])=>tx[k]===v)&&dynamic===(gasPlan.model==='EIP-1559'),'BAD_HANDOFF')
 }
 return {gas:String(n),price:String(price),type:dynamic?2:0,tip:tip===null?null:String(tip),
  estimate:gasPlan?.estimate??null,maximumWei:String(n*price)}
}
// Refresh only fees within the reviewed ceiling. Any change of intent,
// fee model or owner limits invalidates the review, even after a refresh.
function refresh(prior,next){
 const {tx,gasPlan:q}=next,old=prior.gasPlan
 const binding=t=>JSON.stringify([t.chainId,t.from,t.to??null,t.value,t.nonce,t.data])
 check(binding(prior.tx)===binding(tx)&&q.model===old.model&&q.limit===old.limit&&
  q.cap===old.cap&&q.spentWei===old.spentWei&&BigInt(q.worstWei)<=BigInt(old.stepWei),'PARAMETERS_CHANGED_REVIEW_AGAIN')
 return tx
}
module.exports={policy,budget,quote,request,refresh}
