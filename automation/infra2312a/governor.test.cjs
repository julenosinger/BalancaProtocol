'use strict'
const a=require('node:assert/strict')
const {test}=require('node:test')
const {control,discoveryHead,discoveryBalances,retry}=require('./policy.cjs')
const c=require('../live239/release.json')
const safe=()=>{}
const row=(id,block='0x120')=>({id,method:'eth_call',params:[{data:'0xdd62ed3eNEVER_EMIT'},block]})
const batch=id=>[row(id),{id:id+1,method:'eth_getBalance',params:['NEVER_EMIT','0x120']}]
const ok=b=>b.map(x=>({jsonrpc:'2.0',id:x.id,result:'0x1'}))
test('identical pinned pairs share transport, remap unordered IDs and retain no cached RPC result',async()=>{
 const logs=[],g=control('KINETIQ',x=>logs.push(x))
 let count=0
 const send=async b=>{count++;return [{id:b[1].id,result:'0x2'}, {id:b[0].id,result:'0x1'}]}
 const [,b]=await Promise.all([g.run(batch(11),send),g.run(batch(21),send)])
 a.deepEqual(b,[{id:21,result:'0x1'},{id:22,result:'0x2'}])
 a.equal(count,1)
 a.equal(logs[0].state,'JOINED')
 a.deepEqual(logs[0].kinds,['allowance','balance'])
 a(!JSON.stringify(logs).includes('NEVER_EMIT'))
 await g.run(batch(31),send)
 a.equal(count,2)
})
test('a join cannot turn missing, conflicting or server error responses into values',async()=>{
 const g=control('PUBLICNODE',safe)
 for(const rows of [[{id:1,result:'0x1'}],[{id:1,result:'0x1'},{id:1,result:'0x2'}],
  [{id:1,result:'0x1'},{id:2,result:'0x2',error:{code:-1}}]]){
  const p=g.run(batch(1),async()=>rows)
  await a.rejects(g.run(batch(3),async()=>ok(batch(3))),/BAD_RPC/)
  await p
 }
 const p=g.run([row(1)],async()=>[{id:1,error:{code:-32005}}])
 const r=await g.run([row(2)],async()=>ok([row(2)]))
 await p
 a.deepEqual(r,[{id:2,error:{code:-32005}}])
})
test('no sharing across provider, height, calldata, unpinned tags or gas support checks',async()=>{
 const x=control('DRPC',safe),y=control('KINETIQ',safe)
 let n=0
 const send=async b=>{n++;return ok(b)}
 await Promise.all([x.run([row(1)],send),y.run([row(2)],send),x.run([row(3,'0x121')],send),
  x.run([{...row(4),params:[{data:'0x00'},'0x120']}],send)])
 a.equal(n,4)
 for(const q of [row(5,'pending'),row(6,'latest'),{method:'eth_getTransactionCount',params:['a','latest']},
  {method:'eth_feeHistory',params:['0x1','latest',[]]},{method:'eth_gasPrice',params:[]},
  {method:'eth_estimateGas',params:[{}]}]){
  const before=n
  await Promise.all([x.run([q],send),x.run([q],send)])
  a.equal(n,before+2)
 }
 await a.rejects(x.run([row(1),{method:'eth_sendTransaction'}],send),/READ_ONLY/)
})
test('a queued cooldown does not compound an upstream 429 or reset Retry-After',async()=>{
 let now=9000
 const log=[],g=control('DRPC',x=>log.push(x),()=>now)
 const first=batch(1),second=batch(3)
 await g.start(safe,first)
 await g.start(safe,second)
 g.signal(first,'RPC_THROTTLED',429,-32017,'8',94,2)
 a.equal(g.active(),8000)
 for(let k=0;k<8;k++){
  now+=100
  const b=batch(10+k)
  await a.rejects(g.start(safe,b),/RPC_THROTTLED/)
  g.signal(b,'RPC_THROTTLED',null,null,null,0,1)
  a.equal(g.active(),17000-now)
 }
 a.equal(g.health().failures,1)
 g.signal(second,'OK',200,null,null,240,1)
 a.equal(g.health().state,'OPEN')
 a.equal(log.filter(x=>x.state==='HTTP_LIMIT').length,1)
 a.equal(log.filter(x=>x.state==='LOCAL_LIMIT').length,8)
 now=17000
 a.equal(g.health().state,'HALF_OPEN')
 const b=batch(21)
 await g.start(safe,b)
 a.equal(g.health().state,'PROBING')
 await a.rejects(g.start(safe,batch(41)),/BUSY/)
 g.signal(b,'OK',200,null,null,33,1)
 a.equal(g.health().state,'HEALTHY')
 a.equal(log.at(-1).state,'RECOVERED')
 a.equal(log.at(-1).attempt,1)
})
test('simultaneous outages remain independent, one provider recovering cannot unblock its peer',async()=>{
 let now=0
 const x=control('DRPC',safe,()=>now),y=control('PUBLICNODE',safe,()=>now)
 x.signal(batch(1),'RPC_THROTTLED',200,-32017,'20',22,2)
 y.signal(batch(3),'RPC_THROTTLED',429,null,'5',18,1)
 now=5000
 const b=batch(5)
 await y.start(safe,b)
 y.signal(b,'OK',200,null,null,19,1)
 a.equal(x.active(),15000)
 a.equal(y.active(),0)
 a.equal(retry(new Date(25000).toUTCString(),now),20000)
})
test('a transport failure and local throttling remain distinct and a successful retry is correlated',async()=>{
 let now=0
 const logs=[],g=control('DRPC',x=>logs.push(x),()=>now)
 const b=batch(1)
 await g.start(safe,b)
 g.signal(b,'TIMEOUT',null,null,null,51,1)
 await g.start(safe,b)
 g.signal(b,'OK',200,null,null,50,1)
 a.equal(logs[0].request,logs[1].request)
 a.equal(logs[1].attempt,2)
 a.equal(logs[1].state,'RECOVERED')
 for(let j=0;j<3;j++)g.signal(batch(j),'RPC_UNAVAILABLE',503,null,null,87,1)
 a.equal(g.health().state,'OPEN')
 a.throws(()=>g.guard(),/RPC_UNAVAILABLE/)
 now+=g.active()
 const probe=batch(6)
 await g.start(safe,probe)
 g.signal(probe,'READ_ERROR',200,-32601,null,88,1)
 a.equal(logs.at(-1).state,'UNSUPPORTED_METHOD')
 a.equal(g.health().state,'HEALTHY')
})
test('concurrent readers are bounded, and completed requests release every local slot',async()=>{
 const g=control('PUBLICNODE',safe)
 let done
 const wait=new Promise(r=>{done=r})
 const jobs=Array.from({length:26},(_,k)=>g.run([row(k,'latest')],async b=>{await wait;return ok(b)}))
 a.equal(g.health().running,26)
 await a.rejects(g.run([row(27,'latest')],safe),/BUSY/)
 done()
 await Promise.all(jobs)
 a.equal(g.health().running,0)
 const h=control('KINETIQ',()=>{throw Error('logger unavailable')})
 a.doesNotThrow(()=>h.signal(batch(1),'TIMEOUT',null,null,null,55,1))
})
test('two occupied slots cannot create more than 12 starts in a rolling second',async()=>{
 let now=0
 const g=control('DRPC',safe,()=>now),starts=[]
 for(let k=0;k<12;k++){await g.start(safe,batch(2*k));starts.push(now);now+=42}
 const wakes=[]
 const take=async b=>{
  await g.start(dt=>new Promise(resolve=>wakes.push({at:now+dt,resolve})),b)
  starts.push(now)
 }
 const p=Promise.all([take(batch(31)),take(batch(41))])
 while(wakes.length){
  now=wakes[0].at
  for(const v of wakes.splice(0))v.resolve()
  await Promise.resolve();await Promise.resolve()
 }
 await p
 a.equal(starts.length,14)
 for(const end of starts)a(starts.filter(x=>x<=end&&x>end-1000).length<=12)
})
test('unsigned discovery can consume its paired header only once for exactly the same frame',()=>{
 const at=1900000000000
 let now=at+100
 const g=discoveryHead(()=>now)
 const head={hash:'0x'+'a'.repeat(64),number:23,base:123n,time:at/1000}
 const frame={height:head.number,hash:head.hash,at,until:at+12000,chain:99901,plan:c.planHash,market:c.amm,
  feed:{mark:'70000000',oracle:'70000000',depth:'1',spread:'1',volatility:'1',slippage:'1',time:String(at/1000),funding:'0'},
  state:{target:'0',whype:'10',usdc:'20',economicExposure:'0',maxSize:c.maxSize}}
 g.rememberHead(head,frame)
 a.deepEqual(g.take(frame),head)
 a.equal(g.take(frame),null)
 for(const change of [{hash:'0x'+'b'.repeat(64)},{height:24},{at:at+1},{until:at+9000},
  {plan:'wrong'},{chain:99801},{market:c.router}]){
  g.rememberHead(head,frame)
  a.equal(g.take({...frame,...change}),null)
 }
 for(const change of [{base:0n},{time:at/1000-16},{time:undefined},{time:at},{number:24}]){
  g.rememberHead({...head,...change},frame)
  a.equal(g.take(frame),null)
 }
 g.rememberHead(head,frame)
 now=at+1501
 a.equal(g.take(frame),null)
})
test('anonymous projection reads 6 methods on each provider and checks both nonces and the immutable anchor',async()=>{
 const b={hash:'0x'+'aa'.repeat(32),number:33000,time:1900000000},methods=[]
 const net={paired:async(rs,fn)=>{
  const [x,y]=await Promise.all(rs.map(fn))
  a.deepEqual(x,y)
  return x
 }}
 const make=()=>({
  call:async({to,data,blockTag})=>{
   a(c.tokens.includes(to));a.match(data,/^0x70a08231/);a.equal(blockTag,b.number)
   methods.push('balanceOf')
   return '0x'+(to===c.tokens[0]?'1':'2').padStart(64,'0')
  },
  getBalance:async(owner,n)=>{a.equal(owner,c.executor);a.equal(n,b.number);methods.push('native');return 4n},
  getTransactionCount:async(owner,n)=>{a.equal(owner,c.executor);a(n==='pending'||n===b.number);methods.push(n);return 7},
  getBlock:async n=>{a.equal(n,b.number);methods.push('anchor');return {number:n,hash:b.hash,timestamp:b.time}}
 })
 const result=await discoveryBalances(net,[make(),make()],c.executor,b)
 a.deepEqual(result,{gas:4n,amounts:[[1n],[2n]],nonce:7,pending:7})
 a.equal(methods.length,12)
 a.equal(methods.filter(x=>x==='pending').length,2)
 for(const change of [{call:async()=>null},{getTransactionCount:async()=>null},{getBalance:async()=>undefined}]){
  await a.rejects(discoveryBalances(net,[make(),{...make(),...change}],c.executor,b),/BAD_RPC/)
 }
 await a.rejects(discoveryBalances(net,[make(),{...make(),getBlock:async()=>({...b,hash:'other'})}],c.executor,b),/STATE_CHANGED/)
 await a.rejects(discoveryBalances(net,[make(),{...make(),getTransactionCount:async()=>8}],c.executor,b))
 await a.rejects(discoveryBalances(net,[make(),make()],c.router,b),/GAS_RPC/)
})
