'use strict'
// Probe only the public market read. Calling /intent/fees or the status
// endpoint may persist an issuance. Both are intentionally out of scope.
const {reference}=require('./display-depth.cjs')
const {model}=require('../../vault/live-model.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const {setTimeout:wait}=require('node:timers/promises')
const {projection}=require('../../vault/market234.cjs')
const {indicative,valid}=require('../../vault/live-model.cjs')
const registry=require('../../multi/registry.js')
const host='https://prommx-2312a-preview.julenosinger.workers.dev/api/v5/'
const delay=(raw,status)=>{
 if(raw===null)return status===429?60000:0
 const ms=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-Date.now()
 return Number.isSafeInteger(ms)?Math.max(1000,ms):Number.MAX_SAFE_INTEGER
}
async function request(key,kind){
 const start=performance.now(),data={status:0,ms:null,wait:0,source:'OTHER'}
 try{
  const signal=AbortSignal.timeout(19000)
  const r=await fetch(host+kind+'?network='+key,{credentials:'omit',redirect:'manual',signal})
  data.status=r.status
  data.wait=delay(r.headers.get('retry-after'),r.status)
  const tag=r.headers.get('x-market-source')
  if(['memory','joined','overlap','upstream','backoff'].includes(tag))data.source=tag
  if(!r.ok||r.status!==200||data.wait||!r.headers.get('content-type')?.includes('application/json')){
   await r.body?.cancel()
   data.error='HTTP'
  }else data.value=(await bounded(r,524288,signal)).data
 }catch(e){data.error=e.name==='TimeoutError'?'TIMEOUT':'TRANSPORT'}
 data.ms=Math.ceil(performance.now()-start)
 return data
}
// Read the real anonymous screens. Prices include the observed AMM fee only.
// Missing issuance or proofs never count as executable quotes.
async function sample(key,withPool=false){
 if(!['mainnet','testnet'].includes(key))throw Error('SCOPE')
 const spec=registry.get(key),start=Date.now()
 const [live,pool]=await Promise.all([request(key,'live'),withPool?request(key,'pool'):null])
 const size=key==='mainnet'?2000000000000000n:500000000000000n
 const v={network:key,start,size:String(size),http:live.status,source:live.source,ms:live.ms,
   poolHTTP:pool?.status??null,poolMs:pool?.ms??null,poolSource:pool?.source,poolError:pool?.error,wait:Math.max(live.wait,pool?.wait||0),
   blocked:[live.status,pool?.status].includes(403),sell:live.error||'INVALID',buy:live.error||'INVALID',
   indicative:withPool?'PENDING':'NOT_SAMPLED',offers:0,complete:null,executable:null}
 let p
 if(pool&&!pool.error)try{
  const now=Date.now()
  p=projection(spec,pool.value,now)
  if(!valid(p.stamp,now))v.poolError='STALE_POOL'
  else v.poolResult={verified:true,paused:p.paused,ageMs:now-p.stamp}
 }catch{v.poolError='INVALID_POOL'}
 try{
  if(live.error||!live.value?.planHash)throw Error()
  const now=Date.now(),x=model(live.value,spec,now)
  const bps=(p,q)=>p>0n&&q>0n?String(((p>q?p-q:q-p)*10000n+q-1n)/q):'NA'
  v.infoBps=bps(x.mark,x.oracle);v.l1Bps=bps(x.lmark,x.loracle)
  v.bids=x.book?.bids.length??null;v.asks=x.book?.asks.length??null
  v.gap=x.sourceGap;v.fresh=!!x.freshL1
  v.sell=reference(x,size,false,now).reason
  v.buy=reference(x,size,true,now).reason
  if(withPool){
   v.indicative=pool.error?'POOL_'+pool.error:'INVALID_POOL'
   if(pool.error)throw Error()
   if(!p)throw Error()
   if(v.poolError||!valid(p.stamp,now))v.indicative='STALE_POOL'
   else if(p.paused)v.indicative='PAUSED'
   else if(v.sell!=='OK'||v.buy!=='OK')v.indicative='BOOK_VETO'
   else if(!x.matched||x.quality!=='Within 1% at read'||!x.orders||x.orders.all!==0)v.indicative='ACCOUNT_OR_SOURCE'
   else if(p.fee!==10n||p.cap<size)v.indicative='LIMIT'
   else{
    const q=[false,true].map(buy=>indicative({...x,market:p},size,buy,now))
    v.indicative=q.every(z=>z&&z.value>0n&&z.fee>0n&&!z.executable)?'OK':'PRECISION'
    if(v.indicative==='OK'&&(p.base.available<size||p.quote.available<q[0].gross))v.indicative='RESERVE'
   }
  }
 }catch{if(v.indicative==='PENDING')v.indicative='INVALID_LIVE'}
 v.totalMs=Date.now()-start
 return v
}
async function run(){
 for(const key of ['mainnet','testnet']){
  const v=await sample(key)
  if(v.bids!=null)console.log('BASIS_DEPTH',key,'INFO_BPS='+v.infoBps,'L1_BPS='+v.l1Bps,
    'SOURCE_GAP='+(v.gap==null?'NA':Number(v.gap)),'FRESH_L1='+Number(v.fresh),'BIDS='+v.bids,'ASKS='+v.asks)
  console.log('PUBLIC_DEPTH',key,'HTTP='+v.http,'SOURCE='+v.source,'MS='+v.ms,'SELL='+v.sell,'BUY='+v.buy,'HINT='+Number(v.wait>0),'OFFERS=0')
  if(v.buy!=='OK'||v.sell!=='OK')process.exitCode=1
  if(v.wait||v.http===429||v.blocked)break
  if(key==='mainnet')await wait(3000)
 }
}
// Same public host, V5 ABI projection and anonymous GET as the app.
async function poolMainnet(){
 const pair=await sample('mainnet',true)
 return {from:pair.start,status:pair.poolHTTP,ms:pair.poolMs,source:pair.poolSource,
  wait:pair.wait,blocked:pair.blocked,error:pair.poolError,result:pair.poolResult,
  liveHTTP:pair.http,liveMs:pair.ms,joinedMs:pair.totalMs,buy:pair.buy,sell:pair.sell,
  indicative:pair.indicative,offers:null,complete:null}
}
module.exports={sample,poolMainnet}
if(require.main===module)run().catch(()=>{process.exitCode=1})
