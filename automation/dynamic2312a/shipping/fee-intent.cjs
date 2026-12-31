'use strict'
// Advisory scheduling only. The route owns deduplication, validation,
// monotonicity, Retry-After, cancellation and the only fee cache.
function watchAmount(field,eligible,read,clock=()=>performance.now(),activated=()=>globalThis.navigator?.userActivation?.isActive===true){
 let next=0
 function start(e){
  if(e.isTrusted!==true)return
  if(e.type==='pointerdown'?(e.isPrimary!==true||e.button!==0):!activated())return
  try{
   const now=clock()
   if(!Number.isFinite(now)||now<next||!eligible())return
   next=now+12000
   // Never set a quote, release a wallet control or retry from here.
   Promise.resolve(read()).catch(()=>{})
  }catch{}
 }
 field.addEventListener('pointerdown',start,{passive:true})
 field.addEventListener('focus',start)
}
function usable(x,c){
 return !!x?.atomic&&x.chain===c.chain&&x.market?.address===c.amm&&x.market.paused===false&&
  !x.error&&!Object.values(x.errors??{}).some(Boolean)&&x.matched===true&&x.quality==='Within 1% at read'&&
  x.orders?.all===0&&!!x.book
}
module.exports={watchAmount,usable}
