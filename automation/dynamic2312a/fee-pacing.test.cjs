'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {pace}=require('./fee-pacing.cjs')
test('wallet reads honor the whole provider hint across requests without resending or altering responses',async()=>{
 for(const status of [429,503,200]){
  let t=0
  const at=[],cb=async(u,o)=>{
   a.equal(o.redirect,'manual');at.push(t)
   return Response.json({id:JSON.parse(o.body).id,error:{code:-32005}},{status,headers:{'retry-after':'7'}})
  }
  const read=pace(cb,'test',{now:()=>t,sleep:async ms=>{t+=ms}})
  const req=(id,method='eth_chainId',signal=new AbortController().signal)=>read('test',{method:'POST',signal,
   body:JSON.stringify({id,method,jsonrpc:'2.0',params:[]})})
  const [r,s]=await Promise.all([req(1),req(2)])
  a.equal(r.status,status);a.equal(s.status,status)
  a.equal((await s.json()).id,2);a.equal(r.headers.get('retry-after'),'7')
  await a.rejects(req(3,'eth_sendTransaction'),/FEE_SCOPE/)
  await a.rejects(req(4,'eth_chainId',AbortSignal.abort()))
  a.deepEqual(at,[0,7000])
 }
})
