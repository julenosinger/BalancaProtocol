import {test} from 'node:test'
import assert from 'node:assert/strict'
import service,{decide,ReadBudget} from './capacity.mjs'
import {guarded} from './guarded.mjs'
const id=n=>n.toString().padStart(36,'0')
const start=(n,rank=1)=>({id:id(n),op:'start',rank})
const release=(n,patch={})=>({id:id(n),op:'release',...patch})
const state=()=>({busy:[],q:[],starts:[],errors:0,until:0})
const url='https://elysium-rpc.publicnode.com'
const opts=(method='eth_call')=>({method:'POST',body:JSON.stringify({method,id:77,params:['hidden']})})
const ok=()=>Response.json({id:77,result:'0x1'})
test('one rolling budget for three independent workers, 12 starts then recovery',()=>{
 const s=state()
 for(let i=0;i<12;i++){
  assert.ok(decide(s,start(i,i%3),1000+i).admit)
  assert.ok(decide(s,release(i),1000+i).closed)
 }
 assert.ok(decide(s,start(20),1013).again>=987)
 assert.ok(decide(s,start(20),2000).admit)
 assert.equal(s.starts.length,12)
})
test('two connections, proof before public, queue cancellation does not release another lease',()=>{
 const s=state()
 for(let n=1;n<3;n++)assert.ok(decide(s,start(n),0).admit)
 assert.ok(decide(s,start(3,2),1).again)
 assert.ok(decide(s,start(4,0),1).again)
 decide(s,release(1),2)
 assert.ok(decide(s,start(3,2),4).again)
 assert.ok(decide(s,start(4,0),5).admit)
 decide(s,{op:'cancel',id:id(3)},6)
 assert.equal(s.busy.length,2);assert.equal(s.q.length,0)
 assert.ok(decide(s,start(5),12506).admit)
})
test('source backoff isolates concurrent arrivals, one half-open check',()=>{
 const s=state()
 decide(s,start(1),0);decide(s,start(2),1)
 decide(s,release(1,{limited:true,wait:43000}),5)
 decide(s,release(2),6)
 assert.equal(decide(s,start(3),6).wait,42999)
 assert.ok(decide(state(),start(3),6).admit)
 assert.ok(decide(s,start(4),43005).probe)
 assert.equal(decide(s,start(5),43006).why,'PROBING')
 decide(s,release(4),43007)
 assert.ok(decide(s,start(6),43008).admit)
})
test('bounded public queue reserves six slots for in-progress work',()=>{
 const s=state()
 for(let i=0;i<20;i++)decide(s,start(i,2),20)
 assert.equal(decide(s,start(20,2),21).why,'QUEUE_FULL')
 for(let i=20;i<26;i++)assert.ok(decide(s,start(i,0),21).again)
 assert.equal(decide(s,start(26,0),21).why,'QUEUE_FULL')
})
function shared(){
 const store=new Map(),logs=[]
 const ns={idFromName:key=>key,get:key=>{
  if(store.has(key))return store.get(key)
  let v,lock=Promise.resolve()
  const ctx={storage:{transaction:fn=>lock=lock.then(()=>fn({get:async()=>v,put:async(k,x)=>{v=x}}))}}
  const inst=new ReadBudget(ctx)
  const stub={fetch:(url,init)=>inst.fetch(new Request(url,init))}
  store.set(key,stub)
  return stub
 }}
 const bind={fetch:(url,init)=>service.fetch(new Request(url,init),{READ_BUDGET:ns})}
 return {logs,wrap:(role,upstream)=>guarded(()=>bind,role,upstream,x=>logs.push(x))}
}
test('competing services share the same capacity namespace and priority',async()=>{
 const {logs,wrap}=shared()
 let active=0,peak=0
 const send=async()=>{active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,18));active--;return ok()}
 const clients=['public','executor','proof','public','proof'].map(role=>wrap(role,send))
 const results=await Promise.all(clients.map(f=>f(url,opts())))
 assert.equal(peak,2);assert.equal(results.length,5)
 assert.equal(logs.length,5);assert.ok(logs.some(x=>x.rank===0))
 assert.doesNotMatch(JSON.stringify(logs),/hidden|publicnode.com|params|0x1/)
})
test('global throttle blocks HTTP 200 JSON-RPC rate errors and respects Retry-After',async()=>{
 const {logs,wrap}=shared()
 let n=0
 const send=async()=>{n++;return Response.json({id:77,error:{code:-32005,message:'private'}},{headers:{'Retry-After':'75'}})}
 const one=wrap('proof',send),two=wrap('executor',send)
 await one(new URL(url),opts())
 await assert.rejects(two(url,opts('eth_gasPrice')),e=>e.wait2312>73000)
 assert.equal(n,1);assert.equal(logs[0].reason,'LIMIT')
 assert.ok(!JSON.stringify(logs).includes('private'))
})
test('six closed candle requirement and source transport failures stay distinct',async()=>{
 const {logs,wrap}=shared()
 const info='https://api.hyperliquid.xyz/info'
 const ask={method:'POST',body:JSON.stringify({type:'candleSnapshot',req:{}})}
 const first=wrap('proof',async()=>Response.json([]))
 assert.deepEqual(await (await first(info,ask)).json(),[])
 assert.equal(logs[0].reason,'INCOMPLETE_CANDLES')
 await wrap('executor',async()=>new Response('rate',{status:429,headers:{'Retry-After':'30'}}))(info,ask)
 await assert.rejects(first(info,ask),/RPC_THROTTLED/)
 await first(url,opts())
 assert.equal(logs.at(-1).source,'PUBLICNODE')
})
test('transport failure is not replayed, financial POST stays byte-identical',async()=>{
 let n=0,g=0
 const send=async(u,opt)=>{n++;assert.equal(opt.body,opts('eth_sendRawTransaction').body);throw Error('lost')}
 const f=guarded(()=>{g++;throw Error('no')},'executor',send,()=>{})
 await assert.rejects(f(url,opts('eth_sendRawTransaction')),/lost/)
 assert.equal(g,0);assert.equal(n,1)
 await assert.rejects(f(new Request(url,opts('eth_getBalance'))),/no/)
 assert.equal(g,1);assert.equal(n,1)
})
test('invalid or public quota requests rejected before touching state',async()=>{
 assert.equal((await service.fetch(new Request('https://arbitrary.url/'),{})).status,404)
 assert.equal((await service.fetch(new Request('https://capacity.invalid/read',{method:'POST',body:'{}'}),{})).status,403)
})
