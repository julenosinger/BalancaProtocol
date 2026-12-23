// Diagnostics only. No request parameters are passed to a signer. No arbitrary RPC.
const lanes=['witness','reconciler','reporter','verifier']
let flight
async function read(env){
 const rows=await Promise.all(lanes.map(async role=>{
  try{
   const r=await env['V5_'+role.toUpperCase()].sample()
   if(r.role===role&&r.chain===99801&&r.maySign===false&&r.writes===0)return r
  }catch{}
  return {role,error:'UNAVAILABLE'}
 }))
 const reasons=new Set(['SIGNING_DISABLED'])
 for(const row of rows){
  if(row.planHash!=='0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9')reasons.add('PLAN_MISMATCH')
  if(row.error)reasons.add(row.error)
  if(!row.authorizedOnChain)reasons.add('NO_VERIFIED_GENESIS')
  if(row.identity!=='MATCH')reasons.add(row.role.toUpperCase()+'_NOT_READY')
  for(const code of row.issues||[])reasons.add(code)
 }
 return {scope:'DIAGNOSTIC_ONLY',chain:99801,version:'2.3',observations:rows,blocked:[...reasons],asOf:Date.now(),maySign:false,writes:0}
}
export async function pilot(req,env,ctx){
 const u=new URL(req.url)
 if(req.method!=='GET'||u.search)return new Response(null,{status:404})
 const key=new Request(u.origin+'/api/v5/pilot')
 const cache=caches.default,saved=await cache.match(key)
 if(saved)return saved
 if(!flight)flight=read(env).finally(()=>flight=null)
 const response=Response.json(await flight,{headers:{'cache-control':'public, max-age=90','X-Content-Type-Options':'nosniff'}})
 ctx.waitUntil(cache.put(key,response.clone()))
 return response
}
