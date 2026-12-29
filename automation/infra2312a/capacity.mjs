// Private Service Binding only. The coordinator receives no request payload, account or URL.
const sources=new Set(['PUBLICNODE','KINETIQ','DRPC','HYPER_INFO','HYPER_EVM'])
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
export function decide(s,x,now){
 s.starts=s.starts.filter(t=>t>now-1000)
 s.busy=s.busy.filter(v=>v.end>now)
 s.q=s.q.filter(v=>v.end>now)
 const fail=(why,ms)=>({why,wait:Math.max(1,ms)})
 if(!uuid(x.id))return fail('SCOPE',1000)
 if(x.op==='cancel'){s.q=s.q.filter(v=>v.id!==x.id);return {closed:true}}
 if(x.op==='release'){
  const l=s.busy.find(v=>v.id===x.id)
  if(!l)return {closed:false}
  s.busy=s.busy.filter(v=>v.id!==x.id)
  if(x.limited||x.wait>0||x.failed&&(s.errors>=2||l.probe)){
   s.errors=Math.min(s.errors+1,8)
   const ms=Number.isSafeInteger(x.wait)&&x.wait>0?x.wait:0
   s.until=Math.max(s.until,now+Math.max(ms,Math.min(12000,1600*2**(s.errors-1))+Math.floor(Math.random()*250)))
   s.q=[]
  }else if(x.failed)s.errors++
  else if(l.gen===s.until&&!x.inconclusive){s.until=0;s.errors=0}
  return {closed:true}
 }
 if(x.op!=='start'||![0,1,2].includes(x.rank))return fail('SCOPE',1000)
 if(s.until>now)return fail('OPEN',s.until-now)
 if(s.busy.some(v=>v.id===x.id))return fail('DUPLICATE',1000)
 if(s.busy.some(v=>v.probe))return fail('PROBING',500)
 let item=s.q.find(v=>v.id===x.id)
 if(!item){
  if(s.q.length>=(x.rank===0?24:18))return fail('QUEUE_FULL',800)
  item={id:x.id,rank:x.rank,end:now+1000}
  s.q.push(item)
  s.q.sort((a,b)=>a.rank-b.rank)
 }
 const rate=s.starts.length>=12?s.starts[0]+1000-now:0
 if(rate||s.busy.length>=2||s.q[0]!==item){
  if(now+rate>=item.end){s.q=s.q.filter(v=>v.id!==x.id);return fail('BUSY',rate)}
  return {again:Math.max(rate,55+Math.floor(Math.random()*30))}
 }
 s.q.shift()
 s.starts.push(now)
 const probe=s.until>0
 s.busy.push({id:x.id,gen:s.until,probe,end:now+12500})
 return {admit:true,probe}
}
export class ReadBudget {
 constructor(ctx){this.ctx=ctx}
 async fetch(req){
  const x=await req.json()
  const end=Date.now()+1000
  for(;;){
   const result=await this.ctx.storage.transaction(async t=>{
    const s=await t.get('quota')||{starts:[],busy:[],q:[],until:0,errors:0}
    const out=decide(s,x,Date.now())
    await t.put('quota',s)
    return out
   })
   if(!result.again)return Response.json(result)
   if(Date.now()+result.again>=end){
    await this.ctx.storage.transaction(async t=>{
     const s=await t.get('quota')
     if(s){decide(s,{id:x.id,op:'cancel'},Date.now());await t.put('quota',s)}
    })
    return Response.json({why:'BUSY',wait:Math.max(500,result.again)})
   }
   await new Promise(resolve=>setTimeout(resolve,result.again))
  }
 }
}
export default {
 async fetch(req,env){
  if(req.method!=='POST'||req.url!=='https://capacity.invalid/read')return new Response(null,{status:404})
  const x=await req.json()
  if(!sources.has(x.source)||!uuid(x.id))return new Response(null,{status:403})
  const ns=env.READ_BUDGET
  // All network readers use one instance per upstream, regardless of role.
  return ns.get(ns.idFromName(x.source)).fetch('https://budget.invalid/',{method:'POST',body:JSON.stringify(x)})
 }
}
