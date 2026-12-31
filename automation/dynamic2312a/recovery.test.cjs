'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {relay,dashboard}=require('./recovery.cjs')
const {reference}=require('./display-depth.cjs')
const src=fs.readFileSync(require.resolve('../../worker/parallel2312a.mjs'),'utf8')
const ui=fs.readFileSync(require.resolve('../../vault/renew2311a.cjs'),'utf8')
const E=10n**18n,at=1770000000000
function snap(){
 const side=d=>[0n,1n].map(i=>({price:70n*E+d*(i+1n),size:E}))
 return {key:'mainnet',index:159,chain:99901,readOnly:true,maySign:false,
  started:at-5,stamp:at,mark:70n*E,oracle:70n*E,freshInfo:true,
  book:{time:at-2,bids:side(-1n),asks:side(1n)}}
}
test('book reference computes directional VWAP at the net WHYPE size only and never permits a review',()=>{
 for(const buy of [true,false]){
  const v=reference(snap(),E+1n,buy,at)
  a.equal(v.price,70n*E+(buy?2n:-2n));a.equal(v.until,at+14995);a.equal(v.executable,false)
  a.equal(reference(snap(),2n*E+1n,buy,at).reason,'INSUFFICIENT_DEPTH')
  a.equal(reference(snap(),E,buy,at+14995).reason,'STALE')
  for(const edit of [x=>x.index++,x=>x.chain=99801,x=>x.errors={book:'TIMEOUT'},
   x=>x.book.asks=[],x=>x.book.bids.reverse(),x=>x.book.asks[0].price=E,x=>x.mark=75n*E]){
   const x=snap();edit(x)
   a.ok(!('price' in reference(x,E,buy,at)))
  }
 }
})
function actor(){
 const logs=[]
 const code=relay(src).split('export default {')[0].replace("import app from './candidate.mjs'",'')
 const run=new Function('console','fetch',code+';return {preferred,market}')({log:s=>logs.push(JSON.parse(s))},()=>{throw Error('NO_EGRESS')})
 return {...run,logs}
}
test('network failure, risk veto and missing observations keep their cause during cooldown',async()=>{
 for(const [status,code,expected,category] of [
  [409,'REDUCTION_ONLY','LIMIT','risk'],[409,'INCOMPLETE_CANDLES','CANDLES','candles'],
  [409,'PRICE_DIVERGENCE','INCONSISTENT','divergence'],[409,'NO_MARKET','NO_MARKET','market'],
  [503,'SOURCE_UNAVAILABLE','UNAVAILABLE','source'],[503,'RPC_UNAVAILABLE','UNAVAILABLE','transport']]){
  const {preferred,logs}=actor()
  let sent=0
  const env={PRICE_2312A:{fetch:async(u,opt)=>{
   a.equal(opt.method,'GET')
   sent++
   return Response.json({error:code,opaque:'HIDE_ME'},{status,headers:{'retry-after':'11'}})
  }}}
  for(let i=0;i<2;i++){
   const r=await preferred(env)
   a.equal(r.status,status);a.equal(r.headers.get('x-quote-class'),category)
   a.ok(+r.headers.get('retry-after')>=10);a.deepEqual(await r.json(),{error:expected})
  }
  a.equal(sent,1);a.doesNotMatch(JSON.stringify(logs),/HIDE_ME/)
 }
})
test('retry signal suppresses replay, even with missing or malformed upstream details',async()=>{
 for(const [http,hint] of [[200,'6'],[409,'bad-date'],[503,'0']]){
  let n=0
  const {preferred}=actor()
  const r=await preferred({EXECUTOR:{fetch:async()=>{
   n++
   return Response.json({error:'STATE_CHANGED'},{status:http,headers:{'retry-after':hint}})
  }}})
  a.equal(n,1);a.equal(r.ok,false)
 }
})
test('overlapping read errors are coalesced, backoff is preserved, no market data on 503',async()=>{
 const {market}=actor()
 let n=0
 const env={PUBLIC_READ:{fetch:async()=>{
  n++
  return Response.json({private:'HIDE_ME'},{status:503,headers:{'Retry-After':'12'}})
 }}}
 const batch=await Promise.all(Array.from({length:14},()=>market('/api/v5/live',env)))
 for(const r of batch){
  a.equal(r.status,503);a.ok(Number(r.headers.get('retry-after'))>=11)
  a.deepEqual(await r.json(),{error:'SOURCE_UNAVAILABLE'})
 }
 a.equal(n,1)
})
test('the recovery build leaves POST routing, eligibility and review gates intact',()=>{
 const built=relay(src),view=dashboard(ui)
 for(const prefix of ['export default {','function eligible(v,now){']){
  a.equal(built.split(prefix)[1].split('\n}')[0],src.split(prefix)[1].split('\n}')[0])
 }
 a.throws(()=>relay(src+' '),/PREVIEW_DRIFT/)
 a.equal(view.split('function canReview()')[1],ui.split('function canReview()')[1])
 a.match(view,/paintDepth\(net,x,buy,now\)/)
})
