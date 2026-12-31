'use strict'
// Applied only after building the 2312A candidate in an unpacked tree.
// No change to prices, eligibility, intent delivery, approvals or live assets.
const {edits}=require('../live2312a/stage.cjs')
const {preview}=require('../live2312a/trace.cjs')
const fs=require('node:fs')
function relay(source){
 const code=preview(source)
 const result=edits(code,[
  ["function faultKind(reason){",`function faultKind(reason){
 if(/^(REDUCTION_ONLY|V5_BOOK_LIMIT|MARKET_LIMIT|INSUFFICIENT_DEPTH)$/.test(reason))return 'risk'
 if(/^(NO_MARKET|INCOMPLETE_BOOK)$/.test(reason))return 'market'
 if(/^(SOURCE_IDENTITY|WRONG_CHAIN|REORG|BYTECODE_MISMATCH)$/.test(reason))return 'integrity'
 if(/^(GAS_REVIEW|NO_NATIVE_COVERAGE|GAS_RESERVED)$/.test(reason))return 'coverage'`],
  ["function publicError(status,reason){",`function publicError(status,reason){
 const kind=faultKind(reason)
 if(kind==='risk'||kind==='paused')return 'LIMIT'
 if(kind==='coverage')return 'COVERAGE'
 if(kind==='candles'&&!/THROTTLE|TIMEOUT|STALE/.test(reason))return 'CANDLES'`],
  ["cooled={until,error,category}", "cooled={until,error,category,status:rate?429:status}"],
  ["denied(cooled.error,429,", "denied(cooled.error,cooled.status??429,"],
  ["if(attempts===1&&retry&&!hint&&", "if(attempts===1&&retry&&!r.headers.has('Retry-After')&&"],
  ["if(!r.ok){\n    const reason=String(body?.error||''),hint=retryHint(r)",`if(r.ok&&r.headers.has('Retry-After'))
    return rejectQuote(503,'UNAVAILABLE',retryHint(r),attempts,'transport')
   if(!r.ok){
    const reason=typeof body?.error==='string'?body.error:'',hint=retryHint(r)`],
  ["if(response.status!==200||!response.headers.get('content-type')?.includes('application/json'))\n   return fail([409,429].includes(response.status)?response.status:503,retryHint(response))",`if(response.status!==200||response.headers.has('Retry-After')||!response.headers.get('content-type')?.includes('application/json')){
   const hint=retryHint(response)
   try{await response.body?.cancel()}catch{}
   return fail([409,429].includes(response.status)?response.status:503,hint)
  }`],
  ["if(samples.get(path)!==item||now()>=item.lease)return noSample()",`if(samples.get(path)!==item||now()>=item.lease){
   try{await response.body?.cancel()}catch{}
   return noSample()
  }`]
 ])
 // Original POST, recovery, and all external route guards stay byte-identical.
 if(result.split('export default {')[1]!==source.split('export default {')[1])throw Error('ROUTE_DRIFT')
 return result
}
function dashboard(source){
 return edits(source,[
  ["let seq=0,key=''", "let depthTimer,seq=0,key=''"],
  [' function reset(drop=true,preserve=false){',` function clearDepth(){
  clearTimeout(depthTimer)
  if(out.dataset.vwap==='1'){out.removeAttribute('title');delete out.dataset.vwap}
 }
 function paintDepth(net,x,buy,now){
  clearDepth()
  const v=require('../automation/dynamic2312a/display-depth.cjs').reference(x,net.size,buy,now)
  if(v.reason!=='OK'||v.price!==net.book.price||v.until<=now)return
  const expiry=Math.min(v.until,deadline),id=seq
  out.dataset.vwap='1'
  out.title+=' · VWAP '+formatUnits(v.price,18)+' USD · '+say('External book only','Somente livro externo')
  depthTimer=setTimeout(()=>{if(seq===id)clearDepth()},Math.max(0,expiry-Date.now()))
 }
 function reset(drop=true,preserve=false){
  clearDepth()`],
  ["  const prices=route.schedule(config)",`  clearDepth()
  const prices=route.schedule(config)`],
  ["    rows(net,x,buy)",`    paintDepth(net,x,buy,now)
    rows(net,x,buy)`],
  ['  },()=>{\n   if(id!==seq||key!==same())return',`  },error=>{
   if(id!==seq||key!==same())return
   clearDepth()`],
  ["say('Retrying automatically','Nova tentativa automática')",`error?.message==='QUOTE_LIMIT'?say('Market limit','Limite do mercado'):
    error?.message==='QUOTE_CANDLES'?say('Missing intervals','Intervalos ausentes'):
    error?.message==='QUOTE_INCONSISTENT'?say('Sources disagree','Fontes divergentes'):
    say('Retrying automatically','Nova tentativa automática')`]
 ])
}
function apply(){
 if(fs.existsSync('.git')||!fs.existsSync('vault/renew2311a.cjs'))throw Error('DISPOSABLE_ONLY')
 const ui='vault/renew2311a.cjs',worker='worker/parallel2312a.mjs'
 const next=dashboard(fs.readFileSync(ui,'utf8')),edge=relay(fs.readFileSync(worker,'utf8'))
 fs.writeFileSync(ui,next)
 fs.writeFileSync(worker,edge)
}
if(require.main===module)apply()
module.exports={relay,dashboard}
