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
 return Object.freeze({chain:service.chain,label:service.label,readOnly:true,
  async state(){
   const {shares,balances,hedge,activity}=await state()
   ok([shares,balances,hedge,activity].every(t=>typeof t==='string'))
   return {shares,balances,hedge,activity}
  },
  async review(direction,amount,cash){
   const v=await review(direction,amount,cash)
   ok(v.readOnly===true&&v.submissionEnabled===false&&Number.isSafeInteger(v.until)&&
    v.until>Date.now()&&typeof v.summary==='string'&&v.summary.length>0&&!v.id&&!v.tx)
   return {until:v.until,summary:v.summary,action:'Read only'}
  },
  async confirm(){throw Error('Review only')}
 })
}
function mountAudited(service){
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
module.exports={mount,mountAudited,audited}
