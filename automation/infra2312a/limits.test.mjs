import {test} from 'node:test'
import a from 'node:assert/strict'
import {decide,ReadBudget} from './capacity.mjs'
import {guarded} from './guarded.mjs'
const state=()=>({starts:[],busy:[],q:[],errors:0,until:0})
const start=(i,w=1,candle=false)=>({op:'start',id:String(i).padStart(36,'0'),rank:1,weight:w,candle})
const end=(i,rest={})=>({op:'release',id:start(i).id,...rest})
const url='https://elysium.drpc.org'
const opts=b=>({method:'POST',body:JSON.stringify(b)})
const call={id:77,method:'eth_call',params:['redacted']}
function harness(upstream){
 const logs=[],events=[],states=new Map()
 const bind={fetch:async(_,opt)=>{
  const x=JSON.parse(opt.body);events.push(x)
  if(!states.has(x.source))states.set(x.source,state())
  return Response.json(decide(states.get(x.source),x,Date.now()))
 }}
 const read=guarded(()=>bind,'review',upstream,v=>logs.push(v))
 return {read,events,logs}
}
test('weighted sliding window counts calls, not HTTP envelopes',()=>{
 const s=state(),cap={starts:5,slots:1}
 a(decide(s,start(1,3),100,cap).admit)
 a(decide(s,start(2),110,cap).again)
 decide(s,end(1),111,cap)
 a(decide(s,start(2),112,cap).admit)
 decide(s,end(2),120,cap)
 a.equal(decide(s,start(3,2),140,cap).again,960)
 a.equal(decide(s,start(3,1),190,cap).why,'SCOPE')
 a.equal(decide(s,start(4,6),200,cap).why,'WEIGHT')
 a(decide(s,start(3,2),1100,cap).admit)
 a.equal(s.starts.length,3)
})
test('no unconfigured production admission and no raising the original ceiling',async()=>{
 for(const READ_LIMITS of [undefined,{}, {KINETIQ:{starts:2}}]){
  const obj=new ReadBudget({},{READ_LIMITS})
  const r=await obj.fetch(new Request('https://budget.invalid',opts({source:'KINETIQ'})))
  a.equal((await r.json()).why,'CONFIG')
 }
 for(const x of [{starts:13},{slots:3},{starts:0}])a.equal(decide(state(),start(1),0,x).why,'CONFIG')
})
test('two bad snapshots isolate candle recovery, HTTP limit blocks the provider',()=>{
 const s=state()
 for(const i of [1,2]){
  a(decide(s,start(i,1,true),i*500).admit)
  decide(s,end(i,{partial:true,inconclusive:true}),i*500+2)
 }
 a.equal(decide(s,start(3,1,true),1010).why,'CANDLE_PAUSE')
 a(decide(s,start(4),1011).admit)
 decide(s,end(4,{limited:true,wait:98000}),1020)
 a.equal(decide(s,start(5,1,true),1800).wait,97220)
 a.equal(decide(s,start(6),1800).wait,97220)
})
test('no bypass through Request overrides, typed bodies, HyperEVM paths or testnet',async()=>{
 const {read,events,logs}=harness(async()=>Response.json({id:77,result:'0x1'}))
 await read(new Request(url,opts(call)),{headers:{'x-test':'redacted'}})
 await read('https://rpc.hyperliquid.xyz/evm',{method:'post',body:new TextEncoder().encode(opts(call).body)})
 await read('https://rpc.hyperliquid-testnet.xyz/evm',opts(call))
 await read('https://testnet-rpc.elysium.kinetiq.xyz',opts(call))
 await read('https://api.hyperliquid-testnet.xyz/info',opts({type:'openOrders',user:'redacted'}))
 a.deepEqual(logs.map(x=>x.source),['DRPC','HYPER_EVM','HYPER_EVM_TEST','KINETIQ_TEST','HYPER_INFO_TEST'])
 a(logs.every(x=>x.rank===0))
 a.doesNotMatch(JSON.stringify([events,logs]),/redacted|params|0x1/)
})
test('reject mixed batches, bad scope and unknown methods without forwarding',async()=>{
 let count=0
 const {read}=harness(()=>count++)
 for(const body of [[call,{method:'eth_sendRawTransaction'}],[],{method:'eth_signTypedData_v4'},Array(13).fill(call)])
  await a.rejects(read(url,opts(body)),/READ_SCOPE/)
 for(const path of ['/bad','/?a=1'])await a.rejects(read(url+path,opts(call)),/READ_SCOPE/)
 a.equal(count,0)
})
test('an unsupported method and a malformed 200 are not successful probes',async()=>{
 let n=0
 const {read,logs}=harness(async()=>Response.json(++n===1?{id:77,error:{code:-32601,message:'redacted'}}:{id:55,result:0}))
 await read(url,opts(call))
 await read(url,opts(call))
 a.deepEqual(logs.map(x=>x.reason),['UNSUPPORTED_METHOD','MALFORMED'])
})
test('classify six time slots, not array length, and never reuse conflicting data',async()=>{
 const end=Math.floor(Date.now()/60000)*60000
 const rows=Array.from({length:6},(_,i)=>({s:'HYPE',i:'1m',t:end-(6-i)*60000,T:end-(5-i)*60000-1,c:'64'}))
 const args=opts({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}})
 for(const [values,expected] of [[rows.slice(1).concat(rows[1]),'INCOMPLETE_CANDLES'],[rows.concat({...rows[0],c:'5'}),'CONFLICTING_CANDLES'],[[{...rows[0],i:'1h'},...rows.slice(1)],'BAD_CANDLES']]){
  const {read,logs}=harness(async()=>Response.json(values))
  const r=await read('https://api.hyperliquid.xyz/info',args)
  a.deepEqual(await r.json(),values)
  a.equal(logs[0].reason,expected)
 }
})
test('caller cancellation does not count as provider downtime',async()=>{
 const c=new AbortController()
 const {read,logs,events}=harness(async()=>{c.abort();throw c.signal.reason})
 await a.rejects(read(url,{...opts(call),signal:c.signal}),{name:'AbortError'})
 a.equal(logs[0].reason,'ABORTED')
 a.equal(events.at(-1).failed,false)
 a.equal(events.at(-1).inconclusive,true)
})
