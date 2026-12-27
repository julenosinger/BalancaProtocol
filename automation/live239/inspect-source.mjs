// Private, bounded comparison of source evidence on the Cloudflare execution path.
// This module cannot approve, access a wallet, build an intent, or transmit a transaction.
import {DurableObject} from 'cloudflare:workers'
const root='https://prommx-237-preview.julenosinger.workers.dev'
const name='99901/0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633/0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66'
const planHash='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'
const grant='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0'
const traders=["0x60a3477443b6eE8968B360f867f6bbE260Bb4224","0xc17b56183180CEDA5685e23df52c6E1c5d2BB219"]
export default {
 fetch(){return new Response(null,{status:404})},
 async scheduled(e,env,ctx){
  const lane=env.LANE.get(env.LANE.idFromName(name))
  ctx.waitUntil(lane.fetch('https://private.invalid/evidence',{method:'POST'}))
 }
}
const allowed=(s,fallback)=>typeof s==='string'&&/^[A-Za-z_0-9]{1,50}$/.test(s)?s:fallback
export class SettlementLane extends DurableObject{
 async alarm(){}
 async fetch(req){
  if(req.url!=='https://private.invalid/evidence'||req.method!=='POST')return new Response(null,{status:404})
  const exec=(q,...v)=>this.ctx.storage.sql.exec(q,...v).toArray()
  const key='evidence239'
  const put=(idx,v)=>exec('INSERT OR REPLACE INTO journal(k,body) VALUES (?,?)',key+'/'+idx,JSON.stringify(v))
  const old=exec("SELECT k FROM journal WHERE k LIKE 'evidence239/%'")
  const j=old.length,at=Date.now(),phase=at%60000
  if(j>=4||!exec("SELECT k FROM journal WHERE k='stop/second'").length||
   exec('SELECT id FROM queue WHERE hash IS NOT NULL').length)return new Response(null,{status:204})
  put(j,{at,reason:'CHECKING'})
  if(phase>46500)await new Promise(resolve=>setTimeout(resolve,61000-phase))
  const buy=!!(j%2),trader=traders[+buy],source=this.env.SOURCE,withReads=j>=2
  try{
   if(withReads){
    const status=await Promise.all(['live','quorum'].map(async k=>{
     const r=await source.fetch(new Request(root+'/api/v5/'+k+'?network=mainnet',{redirect:'error',signal:AbortSignal.timeout(14000)}))
     if(!r.ok)throw Error()
     return r.json()
    }))
    const [a,b]=status
    if(a.planHash!==planHash||a.chain!==99901||a.tape?.coin!=='HYPE'||a.tape?.context?.index!==159||a.tape?.context?.szDecimals!==2||b.marketPolicy?.id!==grant||!b.ready||!b.marketPolicy?.enabled){
     put(j,{at,buy,withReads,reason:'INVALID_CONTEXT'});return new Response(null,{status:204})
    }
   }
   const start=Date.now()
   const r=await source.fetch(new Request(root+'/api/v5/quote',{method:'POST',headers:{Origin:root,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(18000),
    body:JSON.stringify({chain:99901,planHash,trader,buy,size:'2000000000000000'})}))
   const x=await r.json(),ms=Date.now()-start
   const ok=r.ok&&x?.planHash===planHash&&x.chain===99901&&x.publicGrant===grant&&x.order?.trader===trader&&x.order.buy===buy&&String(x.order.size)==='2000000000000000'&&x.signatures?.length===4&&x.expires>Date.now()
   put(j,{at,buy,withReads,ms,status:r.status,reason:ok?'PRODUCED':allowed(x.error,'INCOMPLETE'),role:allowed(x.role,null),stage:allowed(x.stage,null)})
  }catch{put(j,{at,buy,withReads,reason:'UNAVAILABLE'})}
  return new Response(null,{status:204})
 }
}
