'use strict'
const {model}=require('../../vault/live-model.cjs')
const V=require('../../vault/market234.cjs')
async function sample(root,key){
 const c={key,chain:key==='mainnet'?99901:99801}
 const start=Date.now()
 const url='https://prommx-'+root+'-preview.julenosinger.workers.dev/api/v5/live?network='+key
 try{
  const r=await fetch(url,{signal:AbortSignal.timeout(18000)})
  const body=await r.json(),t=body?.tape
  const base={root,key,status:r.status,ms:Date.now()-start,age:t&&Date.now()-t.started,
   context:t&&Date.now()-t.context?.received,book:t&&Date.now()-t.book?.time,
   error:body.error,errors:t?.errors,levels:t?.book?.asks?.length}
  try{
   V.scope(c,body)
   const v=model(body,c)
   base.fresh=!!v.freshInfo&&!!v.book
  }catch(e){base.reason=e.message.slice(0,90)}
  console.log('TAPE239',JSON.stringify(base))
 }catch(e){console.log('UNAVAILABLE',root,key,e.message.slice(0,90))}
}
async function run(){
 for(let n=0;n<2;n++){
  await Promise.all(['mainnet','testnet'].flatMap(k=>[237,239].map(p=>sample(p,k))))
  if(!n)await new Promise(r=>setTimeout(r,5100))
 }
}
run()
