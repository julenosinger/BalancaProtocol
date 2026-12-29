// Private Service Binding only. The coordinator receives no request payload, account or URL.
const sources=new Set(['PUBLICNODE','KINETIQ','DRPC','HYPER_INFO','HYPER_EVM','KINETIQ_TEST','HYPER_INFO_TEST','HYPER_EVM_TEST'])
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
// Cost is the number of logical reads, including each member of a JSON-RPC batch.
// These ceilings are upper bounds in tests. Installation requires lower or equal
// values per actual provider contract. Do not copy a per-isolate rate into each worker.
export function decide(s,x,now,limits={}){
 const maxStarts=limits.starts??12,slots=limits.slots??2
 if(!Number.isSafeInteger(maxStarts)||maxStarts<1||maxStarts>12||
    !Number.isSafeInteger(slots)||slots<1||slots>2)return {why:'CONFIG',wait:1000}
 const weight=x.weight??1
 const candle=x.candle===true
 const metered=limits.unitsPerMinute!==undefined
 const units=x.units
 const ceiling=limits.unitsPerMinute
 if(metered)s.charges=(s.charges||[]).filter(c=>c.time>now-60000)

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
  // A partial snapshot does not prove that the order book is unavailable.
  // A real provider limit applies to all operations, including a concurrent book read.
  if(l.candle&&!x.limited&&!x.wait){
   if(x.partial){
    s.gaps=Math.min(6,(s.gaps||0)+1)
    if(s.gaps>=2)s.candleUntil=Math.max(s.candleUntil||0,now+Math.min(12000,350*2**(s.gaps-1))+Math.floor(Math.random()*100))
   }else if(!x.failed&&!x.inconclusive&&(s.candleUntil||0)<=now){s.gaps=0;s.candleUntil=0}
  }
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
 if(!Number.isSafeInteger(weight)||weight<1||weight>maxStarts)return fail('WEIGHT',1000)
 if(s.until>now)return fail('OPEN',s.until-now)
 if(candle&&s.candleUntil>now){s.q=s.q.filter(v=>v.id!==x.id);return fail('CANDLE_PAUSE',s.candleUntil-now)}
 if(s.busy.some(v=>v.id===x.id))return fail('DUPLICATE',1000)
 if(s.busy.some(v=>v.probe))return fail('PROBING',500)
 if(metered){
  if(!Number.isSafeInteger(ceiling)||ceiling<1||ceiling>1200||!Number.isSafeInteger(units)||units<1||units>ceiling)return fail('CONFIG',1000)
  let excess=units+s.charges.reduce((n,c)=>n+c.units,0)-ceiling
  if(excess>0){
   s.q=s.q.filter(v=>v.id!==x.id)
   for(const c of s.charges){
    excess-=c.units
    if(excess<=0)return fail('OPEN',c.time+60000-now)
   }
   return fail('OPEN',60000)
  }
 }
 let item=s.q.find(v=>v.id===x.id)
 if(item&&(item.rank!==x.rank||item.weight!==weight||item.candle!==candle||item.units!==units))return fail('SCOPE',1000)
 if(!item){
  if(s.q.length>=(x.rank===0?24:18))return fail('QUEUE_FULL',800)
  item={id:x.id,rank:x.rank,weight,candle,...(metered?{units}:{}),end:now+(metered?2000:1000)}
  s.q.push(item)
  s.q.sort((a,b)=>a.rank-b.rank)
 }
 const idx=s.starts.length+weight-maxStarts-1
 const rate=idx>=0?s.starts[idx]+1000-now:0
 if(rate||s.busy.length>=slots||s.q[0]!==item){
  if(now+rate>=item.end){s.q=s.q.filter(v=>v.id!==x.id);return fail('BUSY',rate)}
  return {again:Math.max(rate,55+Math.floor(Math.random()*30))}
 }
 s.q.shift()
 if(metered)s.charges.push({time:now,units})
 for(let i=0;i<weight;i++)s.starts.push(now)
 const probe=s.until>0
 s.busy.push({id:x.id,candle,gen:s.until,probe,end:now+12500})
 return {admit:true,probe}
}
export class ReadBudget {
 constructor(ctx,env){this.ctx=ctx;this.env=env}
 async fetch(req){
  const x=await req.json()
  const limits=this.env?.READ_LIMITS?.[x.source]
  if(this.env&&(!limits||!Number.isSafeInteger(limits.starts)||!Number.isSafeInteger(limits.slots)))return Response.json({why:'CONFIG',wait:1000})
  if(this.env&&x.source.startsWith('HYPER_INFO')&&!Number.isSafeInteger(limits.unitsPerMinute))return Response.json({why:'CONFIG',wait:1000})
  const end=Date.now()+(limits?.unitsPerMinute?2000:1000)
  for(;;){
   const result=await this.ctx.storage.transaction(async t=>{
    const s=await t.get('quota')||{starts:[],busy:[],q:[],until:0,errors:0}
    const out=decide(s,x,Date.now(),limits)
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
