'use strict'
const {plans}=require('../v5/runtime234.cjs')
const {observe}=require('../activation21/el1read236.cjs')
const {gateway}=require('../activation21/rpc234.cjs')
const {reader}=require('../activation21/v5-monitor.cjs')
;(async()=>{
 for(const p of Object.values(plans())){
  const key=p.network
  const data=await gateway(key)(async (send,provider)=>{
   const call=reader(key,send)
   try{return {provider,...await observe(p,call)}}
   catch(e){return {provider,chain:p.chain,error:e.message,code:e.rpcCode}}
  })
  console.log(JSON.stringify(data))
 }
})()
