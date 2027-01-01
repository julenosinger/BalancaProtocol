'use strict'
// Private RPC only. The topology and accounts are compiled into these
// Workers. A caller can select an existing read but cannot pass a URL,
// address, nonce, transaction, timestamp, fee or alternate RPC client.
const check=(x,reason='IDENTITY')=>{if(!x)throw Error(reason)}
const word=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x)&&BigInt(x)!==0n
const near=(a,b)=>a>0n&&b>0n&&(a>b?a-b:b-a)*100n<=b
const positive=x=>typeof x==='string'&&/^[1-9][0-9]{0,77}$/.test(x)
const envelope={scope:'UNSIGNED',writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false}
const failure=(error,retryMs=0)=>({...envelope,error,retryMs:Number.isSafeInteger(retryMs)&&retryMs>0?retryMs:0})
const reasons=new Set(['SCOPE','IDENTITY','INDEX_WINDOW','INDEX_INCOMPLETE','INDEX_ORDER','INDEX_ACCOUNT','INDEX_INVALID',
 'INDEX_STALE','INDEX_DISAGREEMENT','CANDLES_UNAVAILABLE','LEASE_UNCONFIRMED','BAD_CANDLES','UNVERIFIED','STALE_BLOCK','FRESHNESS','SOURCE','ANCHOR',
 'EMPTY_ASK','EMPTY_BID','EMPTY_BOOK','BOOK','SPREAD','ACCOUNT','HISTORY','POSITION','ORDER','DIVERGENCE',
 'INCOMPLETE_CANDLES','STALE','MARK_DISAGREEMENT','STALE_SOURCE','SOURCE_IDENTITY','WRONG_CHAIN',
 'REORG','RPC_UNAVAILABLE','RPC_THROTTLED','BUSY','RELEASE','NONCE_OR_FUNDS','FEE_CAP','STATE_CHANGED','UNRECONCILED',
 'NO_NATIVE_COVERAGE','UNVERIFIED_ACCOUNT','BYTECODE_MISMATCH','STALE_ACCOUNT','HYPER_RPC_UNAVAILABLE',
 'CONTEXT_UNAVAILABLE','ORDERS_UNAVAILABLE','ACCOUNT_UNAVAILABLE','TIMEOUT','LIMIT_CHANGED','ARBSYS_FORK','GENESIS_REORG'])
const safe=x=>reasons.has(x)?x:'UNVERIFIED'
function guard(p,x,now){
 const {id,chain,network,role}=p,main=network==='mainnet',asset=main?159:135
 const fresh=t=>Number.isSafeInteger(t)&&t<=now&&now-t<15000
 const v=x?.value
 check(x?.scope==='UNSIGNED'&&x.writes===0&&x.maySign===false&&x.certified===0&&
  x.chain===chain&&v&&(id<7?x.id===id&&x.executable===false:x.role===role))
 if(id===2){
  check(v.scope==='READ_ONLY_02'&&v.chain===99901&&v.writes===0&&v.maySign===false&&v.executable===false&&
    v.certified===0&&v.deploymentAllowed===false&&Number.isSafeInteger(v.blockNumber)&&v.blockNumber>32750801&&
    [v.feeSell,v.feeBuy,v.gasSell,v.gasBuy].every(positive))
 }else if(id===3||id===6){
  check(v.contract==='VERIFIED_V5'&&v.signerHealth==='UNTESTED'&&typeof v.paused==='boolean'&&word(v.blockHash)&&
    /^0x[1-9a-f][a-f0-9]*$/.test(v.block)&&v.marketId===p.marketId,'ANCHOR')
 }else if(id===5){
  const z=v.market
  check(z?.chain===chain&&z.key===network&&z.writes===0&&z.maySign===false&&z.sample?.ready&&
   z.prices?.agree&&z.prices.validSpread&&z.prices.index===asset&&word(z.prices.hash)&&
   z.dedicated?.complete&&z.dedicated.orders===0,'SOURCE')
  check([z.started,z.prices.time,z.prices.infoAt,z.dedicated.at].every(fresh),'STALE')
 }else{
  const t=id>=7?v.t:v.tape,b=t?.book,z=t?.context,h=t?.external
  check(t?.key===network&&t.coin==='HYPE'&&t.chain===chain&&t.index===asset&&z?.index===asset&&
   z.szDecimals===2&&h?.index===asset&&h.chain===(main?999:998)&&word(h.hash)&&
   !t.stale&&!Object.keys(t.errors).length,'SOURCE')
  check([t.started,t.account?.time,t.orders?.at,b?.time,z.received,h.time].every(fresh),'STALE')
  check(t.account.user===p.account&&t.orders.user===p.account&&h.account===p.account&&t.orders.all===0&&
   BigInt(t.account.position)===BigInt(h.position)&&BigInt(t.account.free)===BigInt(h.free),'ACCOUNT')
  if(id<7)check(t.fills?.complete&&t.fills.user===p.account,'HISTORY')
  check(Array.isArray(b.asks)&&Array.isArray(b.bids)&&b.asks.length<=20&&b.bids.length<=20,'BOOK')
  check(b.asks.length||b.bids.length,'EMPTY_BOOK')
  check(b.asks.length,'EMPTY_ASK');check(b.bids.length,'EMPTY_BID')
  for(const [i,side] of [b.bids,b.asks].entries()){
   let last
   for(const level of side){
    const n=BigInt(level.price)
    check(n>0n&&BigInt(level.size)>0n&&(!last||(i?n>last:n<last)),'BOOK')
    last=n
   }
  }
  check(BigInt(b.bids[0].price)<BigInt(b.asks[0].price),'BOOK')
  const [m,o,a,d]=[z.mark,z.oracle,h.mark,h.oracle].map(BigInt)
  check(near(m,a)&&near(o,d),'DIVERGENCE')
  check(near(m,o)&&near(a,d),'SPREAD')
  if(id>=7)check(v.c?.count===6&&v.c.key===network&&v.c.end===Math.floor(now/60000)*60000&&
    /^[0-9]+$/.test(String(v.c.rmsBps)),'INCOMPLETE_CANDLES')
 }
 return {...envelope,id,chain,network,role,value:v}
}
function readerSet(WorkerEntrypoint,items){
 const network=v=>{check(v==='mainnet'||v==='testnet','SCOPE');return v}
 async function one(env,id){
  check(Number.isInteger(id)&&id>=1&&id<=14,'SCOPE')
  const p=items[id-1],svc=env[p.binding]
  check(svc&&p.id===id,'SCOPE')
  try{
   const x=id>=7?await svc.observe():await svc.inspect()
   if(x?.error)return failure(safe(x.error),x.retryMs)
   return guard(p,x,Date.now())
  }catch(e){return failure(safe(e?.message))}
 }
 async function windowRead(env,page){
  const start=Date.now(),end=Math.floor(start/60000)*60000+(page?0:60000),expiry=end+(page?15000:0)
  if(start<expiry-15000||start>expiry-4000)return failure('INDEX_WINDOW')
  const readers=['witness','reporter','verifier','reconciler'].map(role=>items.find(p=>p.id>=7&&p.role===role&&p.chain===99801))
  const rows=await Promise.allSettled(readers.map(async(p,i)=>{
   const delay=page?375*i:[0,650,1300,2950][i]
   if(delay)await new Promise(r=>setTimeout(r,delay))
   check(Date.now()<expiry,'INDEX_WINDOW')
   const x=page?await env[p.binding].pages():await env[p.binding].index()
   check(Date.now()<expiry&&x.role===p.role&&x.end===end,'INDEX_WINDOW')
   if(page)check(Array.isArray(x.raw)&&x.raw.length<=6&&Number.isSafeInteger(x.received)&&
     x.received>=end&&x.received<=Date.now(),'INDEX_INVALID')
   else{
    check(x.account===p.account&&word(x.hash)&&[x.height,x.lo,x.hi].every(positive)&&
     BigInt(x.hi)>=BigInt(x.lo)&&typeof x.lots==='string'&&/^-?\d{1,22}$/.test(x.lots)&&
     typeof x.basis==='boolean'&&typeof x.empty==='boolean','INDEX_INVALID')
    check([x.time,x.source].every(t=>Number.isSafeInteger(t)&&t>=end-15000&&t<end&&t<=Date.now()),'INDEX_STALE')
   }
   return x
  }))
  const bad=rows.find(x=>x.status!=='fulfilled')
  if(bad)return failure(safe(bad.reason?.message),bad.reason?.retryMs)
  const values=rows.map(x=>x.value)
  if(!page){
   const [w,,,r]=values
   if(BigInt(r.height)<=BigInt(w.height)||r.source<=Math.floor(w.time/1000)*1000)return failure('INDEX_ORDER')
   if(!values.every(x=>x.account===w.account&&x.lots===w.lots))return failure('INDEX_ACCOUNT')
  }
  return {...envelope,network:'testnet',chain:99801,[page?'pages':'series']:values}
 }
 return class ReaderSet2312A extends WorkerEntrypoint{
  async index(...args){check(!args.length,'SCOPE');return windowRead(this.env,false)}
  async pages(...args){check(!args.length,'SCOPE');return windowRead(this.env,true)}
  fetch(){return new Response(null,{status:404})}
  async read(id,...extra){check(!extra.length,'SCOPE');return one(this.env,id)}
  async reviewCost(...args){check(!args.length,'SCOPE');return one(this.env,2)}
  async market(k,...args){check(!args.length,'SCOPE');return one(this.env,network(k)==='mainnet'?1:4)}
  async state(k,...args){check(!args.length,'SCOPE');return one(this.env,network(k)==='mainnet'?3:6)}
  async cohort(k,...args){
   check(!args.length,'SCOPE')
   network(k)
   const rows=items.filter(p=>p.network===k&&p.id>=7)
   check(rows.length===4)
   const samples=await Promise.all(rows.map(async p=>{
    const delay={witness:0,reporter:450,verifier:900,reconciler:1550}[p.role]
    if(delay)await new Promise(r=>setTimeout(r,delay))
    return one(this.env,p.id)
   }))
   const failed=samples.find(r=>r.error)
   if(failed)return failure(failed.error,Math.max(...samples.map(r=>r.retryMs||0)))
   try{
    const now=Date.now()
    for(const [i,s] of samples.entries())guard(rows[i],s,now)
    const byRole=Object.fromEntries(samples.map(r=>[r.role,r.value]))
    const w=byRole.witness.t,h=byRole.reconciler.t.external
    check(BigInt(h.height)>BigInt(w.external.height)&&Math.floor(h.time/1000)>Math.floor(w.account.time/1000),'ORDER')
    for(const {value:{t,c}} of samples){
     check(t.account.position===h.position&&t.account.free===h.free,'POSITION')
     check(c.rmsBps===byRole.witness.c.rmsBps,'DIVERGENCE')
     for(const name of ['mark','oracle'])check(near(BigInt(t.context[name]),BigInt(h[name])),'DIVERGENCE')
    }
    return {...envelope,network:k,chain:w.chain,samples:byRole}
   }catch(e){return failure(safe(e?.message))}
  }
 }
}
module.exports={guard,readerSet}
