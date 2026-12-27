'use strict'
// A credential-free, public request. Browser validation and expiry checks are
// identical to those for a normal fee read, including when this promise fails.
{
const operational=location.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'
const wantsMainnet=location.hash==='#mainnet/overview'||(!location.hash&&new URLSearchParams(location.search).get('v5')!=='99801')
if((operational&&wantsMainnet||['https://prommx-2311-preview.julenosinger.workers.dev','https://prommx-2311a-preview.julenosinger.workers.dev'].includes(location.origin)&&new URLSearchParams(location.search).get('v5')==='99901'&&
   (!location.hash||location.hash==='#mainnet/overview'))&&!document.hidden){
 const start=fetch('/intent/fees',{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000)}).catch(()=>null)
 // Move the two existing boot reads ahead of parser-blocking scripts.
 // Only the exact anonymous entry point can consume these once.
 if(operational||location.hostname==='prommx-2311a-preview.julenosinger.workers.dev'){
  const requests=new Map()
  for(const part of ['live','pool']){
   const path='/api/v5/'+part+'?network=mainnet'
   const ctrl=new AbortController()
   const at=performance.now()
   const task=fetch(path,{cache:'no-store',redirect:'error',credentials:'omit',
    signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(16500)])}).catch(()=>null)
   requests.set(path,{ctrl,at,task})
  }
  Object.defineProperty(window,'prommxMarket2311a',{value:requests,configurable:true})
 }
 Object.defineProperty(window,'prommxEarly2311',{value:{start},configurable:true})
}
}
