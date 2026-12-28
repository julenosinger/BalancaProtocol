'use strict'
const a=require('node:assert/strict'),{pathToFileURL}=require('node:url')
async function check(){
 const base='https://prommx-2312a-preview.julenosinger.workers.dev'
 let paid=0,regular=0,pauses=0
 const env={EXECUTOR:{fetch:async()=>{regular++;return Response.json({error:'BUSY'},{status:429})}}}
 const app=(await import(pathToFileURL(process.argv[2])+'?policy')).default
 const get=()=>app.fetch(new Request(base+'/intent/fees',{headers:{'x-internal-2312a':'v1'}}),env,{waitUntil(){pauses++}})
 const r=await get()
 a.equal(regular,1);a.equal(r.headers.get('X-Quote-Class'),'capacity')
 a.equal((await r.json()).error,'BUSY');a.equal(pauses,1)
 env.PRICE_2312A={fetch:async(u,o)=>{a.equal(o.method,'POST');paid++;throw Error('uncertain')}}
 const post=new Request(base+'/intent',{method:'POST',headers:{origin:base,'content-type':'application/json','content-length':'2'},body:'{}'})
 await a.rejects(app.fetch(post,env),/uncertain/)
 a.equal(regular,1);a.equal(paid,1)
 // Opting out can only reach the conventional service. No 12A admission or retry.
 const standardRequest=new Request(base+'/intent',{method:'POST',headers:{origin:base,'content-type':'application/json','content-length':'2','X-Standard-Price':'1'},body:'{}'})
 const veto=await app.fetch(standardRequest,env)
 a.equal(veto.status,429)
 a.equal(regular,2);a.equal(paid,1)
 for(const tag of ['swap','2310-preview','2311-preview','2311a-preview','2311b-preview','2311c-preview','2312-preview']){
  a.equal((await app.fetch(new Request('https://prommx-'+tag+'.julenosinger.workers.dev/intent/fees'),env)).status,404)
 }
 console.log('2312A PASS isolated service selection, no POST replay, 7 protected origins excluded')
}
check()
