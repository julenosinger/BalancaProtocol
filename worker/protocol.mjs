import {postRotation as deployment} from '../automation/config.cjs'
import {prefetch} from './aggregate.mjs'
import C from '../multi/registry.js'
import Reads from '../multi/reads.js'
import V from '../vault/manifest.cjs'
import current from '../vault/forge-build.json' with {type:'json'}
import progressive from '../vault/forge-v3.json' with {type:'json'}
import previous from '../vault/forge-v2.json' with {type:'json'}
import legacy from '../vault/forge-v1.json' with {type:'json'}
import {Interface,getAddress,keccak256} from '../vault/node_modules/ethers/lib.esm/index.js'
const json=x=>JSON.stringify(x,(_,n)=>typeof n==='bigint'?String(n):n)
const check=(x,msg)=>{if(!x)throw Error(msg)}
const tag=i=>'0x'+Number(i).toString(16)
const pinFor=data=>[current,progressive,previous,legacy].find(x=>x.info.projectId===data.contracts?.[0]?.projectId)
const sql=(db,s,...p)=>db.prepare(s).bind(...p)
const rows=async q=>(await q.all()).results
// The runtime does not implement redirect:error. Reject redirects before parsing instead.
export function indexCall(c,signal=AbortSignal.timeout(47000)){
 return Reads.create(async(url,body,abort)=>{
  check(url===c.rpcURL,'Unexpected origin')
  const response=await fetch(url,{method:'POST',redirect:'manual',signal:abort,
   headers:{'Content-Type':'application/json'},body:json(body)})
  if(!response.ok||response.redirected)throw Object.assign(Error('RPC unavailable'),{status:response.status,retryAfter:response.headers.get('retry-after')})
  return response.json()
 },{capacity:1,spacing:1050})(c,signal,'index')
}
const canonical=async(call,h,hash)=>(await call('eth_getBlockByNumber',[tag(h),false]))?.hash===hash
async function checkpoint(c,call){
 check(BigInt(await call('eth_chainId'))===BigInt(c.chain),'Wrong chain')
 const b=await call('eth_getBlockByNumber',['finalized',false])
 check(/^0x[0-9a-f]{64}$/i.test(b?.hash)&&BigInt(b.number)>0n,'Finality unavailable')
 check(await canonical(call,Number(BigInt(b.number)),b.hash),'Finality block changed')
 return {tag:b.number,height:Number(BigInt(b.number)),time:Number(BigInt(b.timestamp))*1000,hash:b.hash,chain:c.chain}
}
export async function advance(db,id,row,call,block,abi){
 const address=row.address,q=(s,...a)=>sql(db,s,...a)
 const cas='market=? AND address=? AND version=?',guard='EXISTS(SELECT 1 FROM cursors WHERE '+cas+')',args=[id,address,row.version]
 if(row.height>=row.start&&!await canonical(call,row.height,row.hash)){
  await db.batch([q('DELETE FROM protocol_events WHERE market=? AND address=? AND '+guard,id,address,...args),
    q('DELETE FROM observations WHERE market=? AND '+guard,id,...args),
    q("UPDATE cursors SET height=start-1,hash='',version=version+1 WHERE "+cas,...args)])
  return 'Reorg · replay pending'
 }
 const from=row.height+1
 let to=Math.min(block.height,from+1999)
 if(from>to)return 'Caught up'
 let end,logs
 // Limit each page by block range and event count. A provider can enforce a smaller range.
 for(;;){
  end=await call('eth_getBlockByNumber',[tag(to),false])
  try{
   logs=await call('eth_getLogs',[{address,fromBlock:tag(from),toBlock:tag(to)}])
   if(logs.length<=80||from===to)break
  }catch(e){if(to-from<16)throw e}
  to=from+Math.floor((to-from)/2)
 }
 const writes=[],headers=new Map()
 for(const l of logs){
   const height=Number(BigInt(l.blockNumber))
   check(!l.removed&&l.address.toLowerCase()===address.toLowerCase()&&height>=from&&height<=to&&
    /^0x[a-f0-9]{64}$/i.test(l.transactionHash)&&/^0x[a-f0-9]{64}$/i.test(l.blockHash),'Invalid log')
   const parsed=abi.parseLog(l)
   if(!parsed)continue
   let body=parsed.args.toArray(true)
   if(!headers.has(height))headers.set(height,await call('eth_getBlockByNumber',[tag(height),false]))
   const header=headers.get(height)
   check(header?.hash===l.blockHash,'Log block changed')
   if(header.timestamp)body={utc:new Date(Number(BigInt(header.timestamp))*1000).toISOString(),fields:body}
   writes.push(q('INSERT OR IGNORE INTO protocol_events SELECT ?,?,?,?,?,?,?,? WHERE '+guard,
    id,address,height,l.blockHash,l.transactionHash,Number(BigInt(l.logIndex)),parsed.name,json(body),...args))
 }
 check(await canonical(call,to,end.hash)&&await canonical(call,block.height,block.hash),'Reorg during backfill')
 writes.push(q('UPDATE cursors SET height=?,hash=?,version=version+1 WHERE '+cas,to,end.hash,...args))
 const out=await db.batch(writes)
 check(out.at(-1).meta.changes===1,'Concurrent refresh')
 return {from,to,events:writes.length-1}
}
export async function register(db,c,data,call){
 const pin=pinFor(data);check(pin,'Unknown build')
 const verified=await V.verify(data,c,call,pin,await checkpoint(c,call))
 if((pin===current||pin===progressive)&&verified.HedgeMandate)check(verified.BalancaAMM.values.hedgeMandate===verified.HedgeMandate.address,'Bind the verified mandate before registration')
 const id=c.chain+'-'+verified.BalancaAMM.address.toLowerCase()
 const q=(s,...a)=>sql(db,s,...a)
 const old=await q('SELECT manifest FROM markets WHERE id=?',id).first()
 if(old)check(JSON.parse(old.manifest).contracts.every(r=>data.contracts.some(x=>x.transactionHash===r.transactionHash)),'Conflicting manifest')
 const writes=[q('INSERT INTO markets VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET manifest=excluded.manifest,updated=excluded.updated WHERE markets.manifest=?',
 id,c.key,verified.BalancaAMM.address,json(data),Date.now(),old?.manifest||'')]
 for(const a of Object.values(verified))writes.push(q("INSERT OR IGNORE INTO cursors(market,address,start,height,hash) SELECT ?,?,?,?,'' WHERE EXISTS(SELECT 1 FROM markets WHERE id=? AND manifest=?)",id,a.address,a.block,a.block-1,id,json(data)))
 check((await db.batch(writes))[0].meta.changes===1,'Concurrent registration')
 return id
}
export async function sync(db,m,call,c=C.get(m.network),indexed=false){
 const data=JSON.parse(m.manifest),pin=pinFor(data),b=await checkpoint(c,call)
 const results=[]
 for(const r of await rows(sql(db,'SELECT * FROM cursors WHERE market=?',m.id))){
   const a=data.contracts.find(x=>x.address===r.address)
   const progress=await advance(db,m.id,r,call,b,new Interface(pin.contracts[a.contract].abi))
   results.push(progress)
   if(typeof progress==='string'&&progress.startsWith('Reorg'))return {results,replay:true}
 }
 if(indexed)return {results,indexed:true}
 // Registration verified the signed creation, arguments and entire pinned build.
 // Recheck canonical creation and runtime on each pass before taking a snapshot.
 const instances={}
 let grouped
 for(const r of data.contracts){
  check(await canonical(call,r.deploymentBlock,r.blockHash),'Deployment reorganized')
  check(keccak256(await call('eth_getCode',[r.address,b.tag]))===r.runtimeBytecodeHash,'Runtime changed')
  const abi=new Interface(pin.contracts[r.contract].abi)
  instances[r.contractName]={read:async(name,args=[])=>{
    const data=abi.encodeFunctionData(name,args)
    const out=grouped?await grouped(r.address,data):await call('eth_call',[{to:r.address,data},b.tag])
    return abi.decodeFunctionResult(name,out)
  }}
 }
 if(c.family==='Elysium'&&pin===current&&instances.HedgeMandate)grouped=await prefetch(call,b,data,pin)
 const amm=instances.BalancaAMM
 async function balance(name){
  const [token]=await amm.read(name),[actual,tracked]=await amm.read('reconcile',[token])
  const [reserves,committed,hedge,fees]=await amm.read('ledger',[token])
  check(actual>=tracked&&tracked===reserves+fees&&reserves>=committed+hedge,'Insolvent snapshot')
  return {token,reserves,committed,hedge,fees,actual,tracked}
 }
 const [base,quote,[exposure],[paused],[referencePrice],[referenceTime],[unit],[target]]=await Promise.all([
  balance('base'),balance('usd'),...['exposure','paused','referencePrice','referenceTime','unit','target'].map(k=>amm.read(k))])
 const state={base,quote,exposure,paused}
 const mark=referenceTime<=BigInt(b.time/1000)&&BigInt(b.time/1000)-referenceTime<=30n&&referencePrice>0n?referencePrice:null
 const nav=state.base.reserves===0n?state.quote.reserves:mark==null?null:state.base.reserves*mark/unit+state.quote.reserves
 const snapshot={base:state.base,quote:state.quote,exposure:state.exposure,target,paused:state.paused,nav,mark,unit}
 if((pin===current||pin===progressive)&&instances.HedgeMandate){
  const [guard]=await amm.read('hedgeMandate')
  check(guard===getAddress(data.contracts.find(x=>x.contractName==='HedgeMandate').address),'Risk binding changed')
  await Promise.all(['active','pending','riskBreach','marginDeficit','maxResidual','residual'].map(async k=>snapshot['reported_'+k]=(await instances.HedgeMandate.read(k))[0]))
 }
 if(pin===current&&instances.HedgeMandate){
  await Promise.all(['sequence','positionAt','marginAt','lastObservation','marginFresh','nativeAligned','marketId'].map(async k=>{
   snapshot['reported_'+k]=(await instances.HedgeMandate.read(k))[0]
  }))
  snapshot.protectionAtBlock=snapshot.reported_marginFresh&&snapshot.reported_nativeAligned
  snapshot.validUntil=snapshot.reported_positionAt>0n?snapshot.reported_positionAt+300n:null
 }
 if(instances.HedgeMandate)await Promise.all(['position','margin','funding','costs'].map(async k=>snapshot['reported_'+k]=(await instances.HedgeMandate.read(k))[0]))
 check(await canonical(call,b.height,b.hash),'Reorg before snapshot')
 await sql(db,'INSERT OR REPLACE INTO observations VALUES(?,?,?,?,?)',m.id,b.height,b.hash,b.time,json(snapshot)).run()
 await sql(db,'UPDATE markets SET updated=? WHERE id=?',Date.now(),m.id).run()
 return {results,height:b.height}
}
// The independent Alchemy observer already confirmed the finalized block hash, bytecode,
// token balances, contract binding and ledger. Persist the chain timestamp verbatim.
// Keep the public log cursor independent of the availability of historical eth_call.
export async function checkpointIndex(env,m,p=deployment){
 if(!env.LIVE||C.get(m.network).chain!==p.chain||m.id!==p.chain+'-'+p.amm.toLowerCase())return false
 const r=await env.LIVE.fetch('https://observer.internal/live?network='+m.network+'&index=1',{signal:AbortSignal.timeout(6000)})
 check(r.ok,'Observer unavailable')
 const v=await r.json(),o=v.observed,f=o?.finalized,row=o?.checkpoint
 if(v.network===m.network&&v.chain===p.chain&&o?.provider==='Alchemy'&&o.chain===p.chain&&v.writes===0&&v.maySign===false&&
    o.live?.state?.amm===p.amm&&o.live.state.mandate===p.mandate&&o.marked?.length){
  const pending=o.marked.slice(-12).map(mark=>{
   const snap=JSON.parse(mark.body)
   check(snap.market===p.market&&snap.base.token===p.base&&snap.quote.token===p.usd&&
    mark.height>0&&mark.height<=Number(f.number)&&mark.stamp<=Number(f.timestamp)*1000&&/^0x[a-f0-9]{64}$/i.test(mark.hash)&&
    snap.indicative.source==='Hyperliquid Info'&&Math.abs(mark.stamp-snap.indicative.received)<=15000,'Wrong indicative checkpoint')
   return sql(env.DB,'INSERT OR IGNORE INTO observations VALUES(?,?,?,?,?)',m.id,mark.height,mark.hash,mark.stamp,mark.body)
  })
  await env.DB.batch(pending)
 }
 if(!row)return false
 check(v.network===m.network&&v.chain===p.chain&&o.chain===p.chain&&v.writes===0&&v.maySign===false&&o.provider==='Alchemy'&&
  f.hash===row.hash&&/^0x[a-f0-9]{64}$/i.test(row.hash)&&row.height===Number(BigInt(f.number))&&row.height>0&&
  row.stamp===Number(BigInt(f.timestamp))*1000&&row.stamp<=Date.now()+2000,'Wrong finalized checkpoint')
 const body=JSON.parse(row.body)
 check(body.market===p.market&&body.base.token===p.base&&body.quote.token===p.usd&&
  o.live.state.amm===p.amm&&o.live.state.mandate===p.mandate,'Wrong pool')
 const old=await sql(env.DB,'SELECT hash FROM observations WHERE market=? AND height=?',m.id,row.height).first()
 check(!old||old.hash===row.hash,'Checkpoint changed')
 if(!old)await sql(env.DB,'INSERT OR IGNORE INTO observations VALUES(?,?,?,?,?)',m.id,row.height,row.hash,row.stamp,row.body).run()
 return true
}
export async function tick(env){
 const m=await env.DB.prepare('SELECT * FROM markets ORDER BY updated LIMIT 1').first()
 if(m){
  try{
   const indexed=await checkpointIndex(env,m).catch(()=>false)
   const c=C.get(m.network)
   await sync(env.DB,m,indexCall(c),c,indexed)
  }
  finally{await sql(env.DB,'UPDATE markets SET updated=? WHERE id=?',Date.now(),m.id).run()}
 }
}
export async function protocol(req,env){
 const reply=(v,status=200)=>new Response(json(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
 try{
  const db=env.DB,url=new URL(req.url),key=url.searchParams.get('network')
  if(url.pathname==='/api/protocol/health'){
   const tables=await rows(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('markets','cursors','observations','protocol_events')"))
   return reply({ready:tables.length===4,build:current.revision,identity:current.info.projectId})
  }
  const c=C.get(key),a=url.searchParams.get('address'),id=a&&c.chain+'-'+getAddress(a).toLowerCase()
  const q=(s,...p)=>sql(db,s,...p)
  if(req.method==='GET'){
   if(!id)return reply({markets:await rows(q('SELECT address,updated FROM markets WHERE network=? ORDER BY updated DESC LIMIT 100',key))})
   const m=await q('SELECT * FROM markets WHERE id=?',id).first()
   if(!m)return reply({error:'No verified market'},404)
   const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)
   check(Number.isSafeInteger(before),'Invalid cursor')
   const [logs,history,cursors]=await Promise.all([
    rows(q('SELECT rowid AS cursor,* FROM protocol_events WHERE market=? AND rowid<? ORDER BY rowid DESC LIMIT 200',id,before)),
    rows(q('SELECT * FROM observations WHERE market=? ORDER BY height DESC LIMIT 180',id)),
    rows(q('SELECT * FROM cursors WHERE market=?',id))])
   return reply({manifest:JSON.parse(m.manifest),cursors,events:logs,history})
  }
  check(req.method==='POST'&&req.headers.get('origin')===url.origin&&req.headers.get('content-type')==='application/json','Origin mismatch')
  const call=indexCall(c)
  if(id){
   const m=await q('SELECT * FROM markets WHERE id=?',id).first()
   check(m&&Date.now()-m.updated>12000,'Please wait before the next sync')
   return reply(await sync(db,m,call))
  }
  check(Number(req.headers.get('content-length'))>0&&Number(req.headers.get('content-length'))<=262144,'Manifest size')
  const raw=await req.text();check(raw.length<=262144,'Manifest too large')
  return reply({id:await register(db,c,JSON.parse(raw),call)})
 }catch(e){return reply({error:String(e.message).slice(0,160)},400)}
}
