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
 // A fresh, parsed one-sided book itself vetoes R0. A phase with no
 // candle request has no controller delay and no candle evidence.
 const bookVeto=!pages.length&&events.some(e=>e.source==='HYPER_INFO_TEST'&&e.methods?.includes('l2Book')&&
  e.http===200&&['OK','RECOVERED'].includes(e.reason))
 // A pause is not a market sample. A prior, valid 200 in this invocation
 // with a fully acknowledged partial page can still prove a missing side.
 if(!bookVeto&&!pages.some(e=>e.http===200&&e.reason==='INCOMPLETE_CANDLES'))
  return reject(pages.some(e=>e.reason==='CANDLE_PAUSE')?'CANDLES_UNAVAILABLE':'UNVERIFIED')
 const b=t?.book
 if(t?.stale||!b||Object.keys(t.errors||{}).length||!Array.isArray(b.bids)||!Array.isArray(b.asks))return reject('SOURCE')
 if(![t.started,b.time,t.context?.received,t.external?.time,t.account?.time,t.orders?.at]
   .every(ms=>Number.isSafeInteger(ms)&&ms<=now&&now-ms<15000))return reject('STALE')
 if(!b.asks.length&&!b.bids.length)return reject('EMPTY_BOOK')
 if(!b.asks.length)return reject('EMPTY_ASK')
 if(!b.bids.length)return reject('EMPTY_BID')
 return reject(bookVeto?'UNVERIFIED':'INCOMPLETE_CANDLES')
}
// Preserve each of the original eight current-source reads. Only an
// already non-executable book can avoid starting the candle operation.
// A usable book still requires the original, complete normalized series.
async function ifLiquid(t,read){
 if(!Array.isArray(t?.book?.bids)||!Array.isArray(t.book.asks)||!t.book.bids.length||!t.book.asks.length)return null
 return read()
}
function gateBook(file){
 if(file!==require.resolve('../../v5/state23.cjs'))throw Error('BOOK_SCOPE')
 const s=require('node:fs').readFileSync(file,'utf8')
 const hash=require('node:crypto').createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex')
 if(hash!=='7c1ecc1f3c78f7f8637ab3ade6734d902e0b699e')throw Error('BOOK_PIN')
 const start='const [t,c]=await Promise.all([L.observe(p.network,fetch,external,p,{atomic}),'
 const end='.catch(()=>null)])'
 if(s.split(start).length!==2||s.split(end).length!==2)throw Error('BOOK_DRIFT')
 return {loader:'js',contents:s.replace(start,'const t=await L.observe(p.network,fetch,external,p,{atomic})\n const c=await ('+
  ifLiquid.toString()+')(t,()=>').replace(end,'.catch(()=>null))')}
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
 edit('opts.plugins.push(subsetPlugin)',"if(network==='testnet')opts.plugins.push({name:'book-first',setup(b){b.onLoad({filter:/state23[.]cjs$/},x=>gateBook(x.path))}})\n opts.plugins.push(subsetPlugin)")
 // Execute the hash-checked local compiler only. No input from a capture,
 // private bundle or RPC response ever enters code generation.
 const m={exports:{}}
 new Function('module','require','__dirname','gateBook',code)(m,require('node:module').createRequire(file),path.dirname(file),gateBook)
 return m.exports.compile
}
module.exports={compiler,classify,ifLiquid,gateBook}