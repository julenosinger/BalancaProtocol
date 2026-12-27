'use strict'
// A credential-free, public request. Browser validation and expiry checks are
// identical to those for a normal fee read, including when this promise fails.
if(['https://prommx-2311-preview.julenosinger.workers.dev','https://prommx-2311a-preview.julenosinger.workers.dev'].includes(location.origin)&&new URLSearchParams(location.search).get('v5')==='99901'&&
   (!location.hash||location.hash==='#mainnet/overview')&&!document.hidden){
 const start=fetch('/intent/fees',{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000)}).catch(()=>null)
 Object.defineProperty(window,'prommxEarly2311',{value:{start},configurable:true})
}