'use strict'
// Preserve a rejected Testnet observation's actual cause. Only the failure
// path of the public read adapter is extended. No writes, second observer,
// change to the candle normalizer, or suppression of a controller refusal.
function classify(t,events,now){
 const retryMs=Math.max(0,...events.map(e=>Number.isSafeInteger(e.until)?e.until-now:0))
 const reject=error=>({error,retryMs})
 const pages=events.filter(e=>e.source==='HYPER_INFO_TEST'&&e.methods?.includes('candleSnapshot'))
 if(events.some(e=>e.reason==='LEASE_EXPIRY'))return reject('LEASE_UNCONFIRMED')
 if(events.some(e=>['LIMIT','OPEN'].includes(e.reason)||e.http===429))return reject('RPC_THROTTLED')
 if(events.some(e=>e.reason==='TIMEOUT'))return reject('TIMEOUT')
 if(events.some(e=>['BUSY','QUEUE_FULL','PROBING','WEIGHT'].includes(e.reason)))return reject('BUSY')
 if(pages.some(e=>['BAD_CANDLES','CONFLICTING_CANDLES'].includes(e.reason)))return reject('BAD_CANDLES')
 if(pages.some(e=>e.reason==='CANDLE_ROLLOVER'))return reject('STALE')
 if(events.some(e=>!['OK','RECOVERED','INCOMPLETE_CANDLES','CANDLE_PAUSE'].includes(e.reason)))return reject('SOURCE')
 // A pause is not a market sample. A prior, valid 200 in this invocation
 // with a fully acknowledged partial page can still prove a missing side.
 if(!pages.some(e=>e.http===200&&e.reason==='INCOMPLETE_CANDLES'))
  return reject(pages.some(e=>e.reason==='CANDLE_PAUSE')?'CANDLES_UNAVAILABLE':'UNVERIFIED')
 const b=t?.book
 if(t?.stale||!b||Object.keys(t.errors||{}).length||!Array.isArray(b.bids)||!Array.isArray(b.asks))return reject('SOURCE')
 if(![t.started,b.time,t.context?.received,t.external?.time,t.account?.time,t.orders?.at]
   .every(ms=>Number.isSafeInteger(ms)&&ms<=now&&now-ms<15000))return reject('STALE')
 if(!b.asks.length&&!b.bids.length)return reject('EMPTY_BOOK')
 if(!b.asks.length)return reject('EMPTY_ASK')
 if(!b.bids.length)return reject('EMPTY_BID')
 return reject('INCOMPLETE_CANDLES')
}
function compiler(){
 const file=require.resolve('../read-lanes.cjs')
 const path=require('node:path')
 let code=require('node:fs').readFileSync(file,'utf8')
 const hash=require('node:crypto').createHash('sha1').update('blob '+Buffer.byteLength(code)+'\0').update(code).digest('hex')
 if(hash!=='1cfdfb091412113f299e85895469e0b694379ad9')throw Error('ADAPTER_PIN')
 const edit=(old,value)=>{
  if(code.split(old).length!==2)throw Error('ADAPTER_DRIFT')
  code=code.replace(old,()=>value)
 }
 edit('async function run(env,op){',classify.toString()+'\nasync function run(env,op){\n const state={events:[]}')
 edit('emit:event=>console.log(JSON.stringify(event))',
  "emit:event=>{if(event.event==='read')state.events.push({...event,until:Date.now()+event.wait});console.log(JSON.stringify(event))}")
 edit('const value=await op()','const value=await op(state)')
 edit("pipe.finish(409,e?.message)","pipe.finish(409,e?.message)\n   if(e?.message==='INCOMPLETE_CANDLES'&&state.t)return classify(state.t,state.events,Date.now())")
 edit('async observe(){\n  return run(this.env,async()=>{\n   const {t,c}=await S.collect(plan,true,ROLE23)',
  'async observe(){\n  return run(this.env,async state=>{\n   const {t,c}=await S.collect(plan,true,ROLE23)\n   state.t=t')
 // Execute the hash-checked local compiler only. No input from a capture,
 // private bundle or RPC response ever enters code generation.
 const m={exports:{}}
 new Function('module','require','__dirname',code)(m,require('node:module').createRequire(file),path.dirname(file))
 return m.exports.compile
}
module.exports={compiler,classify}