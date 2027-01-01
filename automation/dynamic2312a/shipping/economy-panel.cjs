'use strict'
// Preserve the existing entry for the application's normal wallet adapter.
// The separately pinned service has no confirmation or submission method.
const {mount}=require('../panel.cjs')
const ok=v=>{if(!v)throw Error('Invalid read-only review')}
function audited(service){
 ok(service&&service.chain===99901&&service.readOnly===true&&service.submissionEnabled===false&&
    typeof service.label==='string'&&typeof service.state==='function'&&typeof service.review==='function'&&
    !service.authorize&&!service.sign&&!service.confirm&&!service.send)
 const state=service.state.bind(service),review=service.review.bind(service)
 function checked(v){
  ok(v.readOnly===true&&v.submissionEnabled===false&&Number.isSafeInteger(v.until)&&
   v.until>Date.now()&&typeof v.summary==='string'&&v.summary.length>0&&!v.id&&!v.tx)
  return {until:v.until,summary:v.summary,action:'Read only'}
 }
 return Object.freeze({chain:service.chain,label:service.label,readOnly:true,
  ...(typeof service.prepareFees==='function'?{async prepareFees(){
   const delay=await service.prepareFees()
   ok(Number.isSafeInteger(delay)&&delay>=0)
   return delay
  }}:{}),
  async state(){
   const {shares,balances,hedge,activity,block}=await state()
   ok([shares,balances,hedge,activity].every(t=>typeof t==='string'))
   if(block!==undefined)ok(/^0x[0-9a-f]{64}$/i.test(block))
   return {shares,balances,hedge,activity,block}
  },
  ...(typeof service.activity==='function'?{async activity(block){
   const text=await service.activity(block)
   ok(typeof text==='string')
   return text
  }}:{}),
  ...(typeof service.risk==='function'?{async risk(block){
   const v=await service.risk(block)
   ok(v?.block===block&&typeof v.text==='string'&&Number.isSafeInteger(v.until)&&v.until>Date.now())
   return {text:v.text,until:v.until}
  }}:{}),
  async review(direction,amount,cash){
   return checked(await review(direction,amount,cash))
  },
  ...(typeof service.maximum==='function'?{async maximum(direction,amount){
   ok(['buy','sell'].includes(direction))
   const v=await service.maximum(direction,amount)
   ok(typeof v.amount==='string'&&/^(0|[1-9][0-9]{0,38})(\.[0-9]{1,18})?$/.test(v.amount)&&/[1-9]/.test(v.amount))
   return {...checked(v),amount:v.amount}
  }}:{}),
  async confirm(){throw Error('Review only')}
 })
}
function mountAudited(service){
 ok(!document.getElementById('dynamic2312a'))
 const unmount=mount(audited(service))
 // The original panel may be reattached after a network or tab change.
 // This also covers builds where the old renderer has no readOnly flag.
 const disable=()=>{
  const button=document.querySelector('#dynamic2312a [data-accept]')
  if(button&&!button.disabled)button.disabled=true
 }
 const observer=new MutationObserver(disable)
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
 disable()
 return ()=>{observer.disconnect();unmount()}
}
// Packaged browser entry. Identity is provisioned out of band by the
// reviewed installer. Never derive it from the DOM or an RPC endpoint.
function attachLiquidity(service,expected){
 const b=service?.binding
 ok(b&&expected&&b.chain===99901&&expected.chain===99901&&service.chain===99901)
 for(const k of ['owner','pool','market','codeHash']){
  const re=['owner','pool'].includes(k)?/^0x[0-9a-f]{40}$/i:/^0x[0-9a-f]{64}$/i
  ok(typeof b[k]==='string'&&re.test(b[k])&&!/^0x0+$/i.test(b[k])&&expected[k]===b[k])
 }
 ok(b.owner.toLowerCase()!==b.pool.toLowerCase()&&typeof service.activity==='function')
 ok(document.querySelector('#netSelect')?.value==='mainnet')
 const detach=mountAudited(service)
 // A different wallet must receive a newly bound service, never this position.
 const events=['balanca-wallet-change','balanca-network','balanca-wallet-session','pagehide']
 let closed=false
 function stop(){
  if(closed)return
  closed=true
  events.forEach(ev=>window.removeEventListener(ev,stop,true))
  detach()
 }
 events.forEach(ev=>window.addEventListener(ev,stop,true))
 return stop
}
module.exports={mount,mountAudited,audited,attachLiquidity}
