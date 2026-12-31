'use strict'
// Candidate build only. Keep originals and Price2312A byte-for-byte on disk.
// Two injection points: the anonymous relay GET and the existing private
// executor fetch. Only an internally generated ID crosses the service binding.
const {createHash}=require('node:crypto')
const sha=s=>createHash('sha256').update(s).digest('hex')
const {edits}=require('./stage.cjs')
function preview(code){
 if(sha(code)!=='9f10f67d6fd3109aea2c5cfb2a60a60b2c5e8ce1df5a2a115c80197baf7cf9f1')throw Error('PREVIEW_DRIFT')
 return edits(code,[
  ["async function quote(env,ctx){","async function quote(env,ctx,track){"],
  ["const task=quote(env,ctx)",`const span=crypto.randomUUID(),began=now()
 const track=(event,data)=>{try{console.log(JSON.stringify({event:'p2312a.'+event,span,ms:now()-began,...data}))}catch{}}
 const task=quote(env,ctx,{span,track}).then(response=>{
  track('result',{status:response.status,attempts:Number(response.headers.get('X-Quote-Attempts')),
   origin:response.headers.get('X-Quote-Source'),category:response.headers.get('X-Quote-Class')})
  return response
 })`],
  ["const r=await lane(env).fetch('https://private.invalid/intent/fees',{",`const trace=track.span+'.'+attempts
   const r=await lane(env).fetch('https://private.invalid/intent/fees',{
    headers:env.PRICE_2312A?{'x-quote-observation':trace}:{},`],
  ['const reason=String(body?.error||\'\'),hint=retryHint(r)',`const reason=String(body?.error||''),hint=retryHint(r)
    const kind=['REDUCTION_ONLY','V5_BOOK_LIMIT','MARKET_LIMIT','NO_MARKET','UNVERIFIED_ACCOUNT',
     'RPC_THROTTLED','STATE_CHANGED','BUSY','QUOTE_BUSY','STALE_CANDLES','INCOMPLETE_CANDLES',
     'CANDLES_UNAVAILABLE','CANDLE_ROLLOVER','SOURCE_UNAVAILABLE','STALE_BLOCK','RPC_UNAVAILABLE',
     'PRICE_DIVERGENCE','CONFLICTING_CANDLES','GAS_REVIEW','NO_NATIVE_COVERAGE'].includes(reason)?reason:'OTHER'
    track.track('upstream',{status:r.status,attempt:attempts,wait:hint,kind})`]
 ])
}
// Created inside the private controller module only. No global request
// variable. Independent overlapping async requests cannot inherit each other.
function observe(storage,emit){
 const methods=new Set(['eth_chainId','eth_getCode','eth_getStorageAt','eth_call','eth_blockNumber',
  'eth_getBlockByNumber','eth_getBalance','eth_getTransactionCount','eth_getTransactionReceipt',
  'eth_getTransactionByHash','eth_gasPrice','eth_estimateGas','eth_feeHistory','eth_maxPriorityFeePerGas'])
 const log=fields=>{
  const task=storage.getStore()
  if(task)try{emit({event:'p2312a.cause',trace:task.id,ms:Date.now()-task.start,...fields})}catch{}
 }
 function bind(request,fn){
  const id=request.headers.get('x-quote-observation')
  if(request.url!=='https://private.invalid/intent/fees'||request.method!=='GET'||
     request.headers.get('x-internal-2312a')!=='v1'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[12]$/).test(id))return fn()
  return storage.run({id,start:Date.now()},async()=>{
   try{const response=await fn();log({stage:'executor',http:response.status});return response}
   catch(e){log({stage:'exception'});throw e}
  })
 }
 function meter(policy,source){
  if(!['PUBLICNODE','DRPC','KINETIQ'].includes(source))throw Error('SOURCE_DRIFT')
  const c=policy.control(source)
  let cause='UNKNOWN'
  const mark=(stage,extra={})=>log({stage,source,cause,remaining:c.active(),...extra})
  function guard(){
   try{return c.guard()}catch(e){mark('circuit');throw e}
  }
  return {...c,guard,
   async start(pause){try{return await c.start(pause)}catch(e){mark(c.active()?'circuit':'queue');throw e}},
   async run(batch,send){guard();return c.run(batch,send)},
   signal(...args){
    const [batch,reason,http,rpc,hint,ms]=args
    const before=c.active()
    const out=c.signal(...args)
    const kind=http===429?'PROVIDER_429':(hint&&policy.retry(hint)>0)?'RETRY_AFTER':
     [429,-32005,-32017].includes(rpc)?'RPC_LIMIT':reason==='TIMEOUT'?'TIMEOUT':
     reason==='RPC_THROTTLED'?'THROTTLE_SIGNAL':reason==='RPC_UNAVAILABLE'?'TRANSPORT':
     reason==='OK'?'OK':'RPC_ERROR'
    if(c.active()>before)cause=kind
    if(kind!=='OK')mark('rpc',{kind,http:Number.isInteger(http)?http:null,latency:Number.isFinite(ms)?ms:null,
     methods:[...new Set(batch.map(x=>x.method).filter(m=>methods.has(m)))]})
    return out
   }}
 }
 return {bind,meter}
}
function privateBuild(core,gate,policy){
 if(sha(core)!=='69af3265ff1a21f1a321db3d2fa6490a789e16b8b480f27b0c345d166eadfb7b'||
    sha(gate)!=='46dc74e36626d1f7deb5ff52b5d99deb84a01e947d214f9424e522b45c377f44'||
    sha(policy)!=='f1223bfea882098ff7e69aa9cbf01654991b3ff0eb768252455d67a3a4502891')throw Error('PIN')
 const anchor=' const u=new URL(request.url),path=u.pathname,m=request.method'
 const at=gate.indexOf(anchor)
 const start=gate.lastIndexOf('async fetch(request){',at)
 if(start<0||at-start!==80||
    gate.includes('handleObservation2312a'))throw Error('GATE_DRIFT')
 const shared="import {AsyncLocalStorage as Store2312a} from 'node:async_hooks'\n"+
  'export const observer2312a=('+observe.toString()+')(new Store2312a(),x=>console.log(JSON.stringify(x)))\n'
 const header="import {observer2312a} from './observer2312a.mjs'\n"
 const nextCore=header+edits(core,[['policy2312a.control(source)','observer2312a.meter(policy2312a,source)']])
 // Do not add any callable method to the Durable Object.
 const body=gate.slice(start).replace('async fetch(request){',
  'async fetch(request){return observer2312a.bind(request,()=>this.#handleObservation2312a(request))}\n async #handleObservation2312a(request){')
 return {core:nextCore,gate:header+gate.slice(0,start)+body,observer:shared}
}
module.exports={preview,observe,privateBuild}
