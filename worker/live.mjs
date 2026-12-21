// Fixed service binding. The public application never receives provider credentials.
import Registry from '../multi/registry.js'
import {postRotation as deployment} from '../automation/config.cjs'
const names=['testnet','mainnet']
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
export async function live(req,env){
 const url=new URL(req.url),key=url.searchParams.get('network')
 if(req.method!=='GET')return reply({error:'Read only'},405)
 if(!names.includes(key)||url.search!=='?network='+key)return reply({error:'Unknown environment'},400)
 const c=Registry.get(key)
 // Do not auto-select arbitrary registrations. A future Mainnet deployment needs its own verified profile.
 const p=c.chain===deployment.chain?deployment:null
 const empty={network:key,chain:c.chain,observed:null,tape:null,controls:null,writes:0,maySign:false}
 const read=async()=>{
  const r=await env.LIVE.fetch('https://observer.internal/live?network='+key,{signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error('Service unavailable')
  const d=await r.json()
  if(d.chain!==c.chain||d.network!==key||d.writes!==0||d.maySign!==false||d.tape&&d.tape.key!==key||
    d.observed&&d.observed.chain!==c.chain)throw Error('Environment mismatch')
  return d
 }
 const index=async()=>{
  const id=c.chain+'-'+p.amm.toLowerCase(),q=sql=>env.DB.prepare(sql).bind(id)
  const [registration,cursors,events,history]=await env.DB.batch([
   q('SELECT network,address FROM markets WHERE id=?'),
   q('SELECT address,height,hash FROM cursors WHERE market=?'),
   q('SELECT rowid AS cursor,height,block_hash AS hash,tx,idx,kind,body FROM protocol_events WHERE market=? ORDER BY height DESC,idx DESC LIMIT 100'),
   q('SELECT height,hash,stamp,body FROM observations WHERE market=? AND stamp>(unixepoch()-86460)*1000 ORDER BY height DESC LIMIT 320')])
  const row=registration.results[0]
  if(row?.network!==key||row.address!==p.amm||cursors.results.length!==2)throw Error('Market unavailable')
  return {registered:p.amm,cursors:cursors.results,events:events.results,history:history.results}
 }
 const [view,archive]=await Promise.all([read().catch(()=>({...empty,lastError:'OBSERVER_UNAVAILABLE'})),
   p?index().catch(()=>({indexError:'INDEX_UNAVAILABLE'})):null])
 return reply({...view,...archive})
}
