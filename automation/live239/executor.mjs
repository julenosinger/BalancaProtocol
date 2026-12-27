import {DurableObject} from 'cloudflare:workers'
import svc from './engine.cjs'
import c from './release.json' with {type:'json'}
const response=(x,status=200)=>Response.json(x,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
const lane=env=>env.LANE.get(env.LANE.idFromName(c.chain+'/'+c.router+'/'+c.executor))
const ok=req=>new URL(req.url).origin==='https://private.invalid'
export default {
 async fetch(req,env){
  if(!ok(req))return new Response(null,{status:404})
  return lane(env).fetch(req)
 },
 async scheduled(_controller,env,ctx){
  if(env.MODE==='CHECK'&&env.PROBE==='1')ctx.waitUntil(lane(env).fetch('https://private.invalid/preflight',{method:'POST'}))
  if(env.MODE==='ACCEPTANCE')ctx.waitUntil(lane(env).fetch('https://private.invalid/start',{method:'POST'}))
 }
}
export class SettlementLane extends DurableObject{
 constructor(ctx,env){
  super(ctx,env)
  this.core=svc.make(ctx.storage.sql,env)
  this.active=0;this.window=0;this.count=0
 }
 async schedule(ms){
  if(ms===null)return
  const next=Date.now()+ms,prior=await this.ctx.storage.getAlarm()
  if(!prior||prior>next)await this.ctx.storage.setAlarm(next)
 }
 async run(){
  if(this.working)return
  this.working=true
  try{
   await this.schedule(90000)
   await this.core.advance()
   // SQLite is authoritative. No external store receives signed packets.
  }finally{
   this.working=false
   const delay=this.core.delay()
   if(delay===null)await this.ctx.storage.deleteAlarm()
   else await this.schedule(delay)
  }
 }
 async alarm(){await this.run()}
 async fetch(request){
  if(!ok(request))return new Response(null,{status:404})
  const u=new URL(request.url),path=u.pathname,m=request.method
  if(u.search)return response({},400)
  if(m==='GET'&&path==='/diagnostic'&&this.env.MODE==='CHECK'&&!this.env.PROBE)return response(this.core.diagnostic())
  if(path==='/diagnostic')return new Response(null,{status:404})
  if(m==='POST'&&path==='/preflight'&&this.env.MODE==='CHECK'&&this.env.PROBE==='1'){
   const now=Date.now()
   const row=await this.core.checkRuntime().then(x=>({at:Date.now(),height:x.height,final:x.final,duration:Date.now()-now,ok:true}))
    .catch(e=>({at:Date.now(),error:svc.safeCode(e),code:typeof e?.code==='string'?e.code.slice(0,36):null,duration:Date.now()-now,ok:false}))
   this.ctx.storage.sql.exec('INSERT OR REPLACE INTO journal(k,body) VALUES(?,?)','preflight',JSON.stringify(row))
   return response({ok:row.ok})
  }
  if(m==='POST'&&path==='/start'&&this.env.MODE==='ACCEPTANCE'){
   await this.schedule(50)
   return response({scheduled:true})
  }
  if(this.env.MODE!=='LIVE')return response({error:'DISABLED'},503)
  if(m==='GET'&&/^\/intent\/0x[a-f0-9]{64}$/.test(path)){
   const row=this.core.status(path.slice(8))
   return row?response(row):response({},404)
  }
  if(m==='GET'&&/^\/intent\/activity\/0x[a-fA-F0-9]{40}$/.test(path))return response(this.core.history(path.slice(17)))
  if(this.active>=5)return response({error:'BUSY'},429)
  this.active++
  try{
   if(m==='GET'&&path==='/intent/fees'){
    if(!this.core.active())return response({error:'DISABLED'},503)
    if(!this.cached||this.cached.until<Date.now()+1500){
     this.pending??=this.core.offer().finally(()=>{this.pending=null})
     this.cached=await this.pending
    }
    return response(this.cached)
   }
   if(m!=='POST'||path!=='/intent'||request.headers.get('content-type')!=='application/json')return response({},405)
   if(Date.now()-this.window>=60000){this.count=0;this.window=Date.now()}
   if(++this.count>60)return response({error:'BUSY'},429)
   const bytes=await request.arrayBuffer()
   if(!bytes.byteLength||bytes.byteLength>12288)return response({},413)
   const job=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes))
   if(typeof job.signature!=='string'||job.signature.length>8194||bytes.byteLength-job.signature.length>4096)return response({},413)
   await this.schedule(20000)
   const row=await this.core.add(job)
   await this.schedule(10)
   return response(row,202)
  }catch(e){return response({error:svc.safeCode(e)},409)}
  finally{this.active--}
 }
}
