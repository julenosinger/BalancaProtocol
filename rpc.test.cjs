const test=require('node:test'),assert=require('node:assert/strict')
const {create}=require('./multi/reads')
const C=require('./multi/registry'),c=C.get('testnet')
function clock(){
 const delays=[]
 let time=0
 return {delays,now:()=>time,sleep:async ms=>{delays.push(ms);time+=ms},advance:n=>time+=n,random:()=>0,spacing:0}
}
const ok=({id},result='0x185d9')=>({jsonrpc:'2.0',id,result})
function http(status,retryAfter){throw Object.assign(Error('HTTP '+status),{status,retryAfter})}
for(const status of [429,408,502,503,504]){
 test('transient HTTP '+status+' retries only a read with bounded delays',async()=>{
  const t=clock()
  let sends=0
  const read=create(async(_,q)=>++sends<3?http(status,status===429?'2':null):ok(q),t)(c)
  assert.equal(await read('eth_chainId'),'0x185d9')
  assert.deepEqual(t.delays,status===429?[2000,2000]:[500,1000])
 })
}
test('long Retry-After date blocks new requests, including other categories, without sleeping indefinitely',async()=>{
 const t=clock()
 let n=0
 const connect=create(async(_,q)=>++n===1?http(429,new Date(120000).toUTCString()):ok(q),t)
 await assert.rejects(connect(c)('eth_call'),/120s/)
 await assert.rejects(connect(c,null,'index')('eth_getLogs'),/Cooldown/)
 assert.equal(n,1)
 t.advance(120000)
 await connect(c)('eth_call')
 assert.equal(n,2)
})
test('persistent throttling bounded, category recovers, providers isolated',async()=>{
 const t=clock()
 let n=0
 const connect=create(async(_,q)=>++n<=3?http(429,'1'):ok(q),t)
 await assert.rejects(connect(c)('eth_call'),/429/)
 await assert.rejects(connect(c)('eth_call'),/Cooldown/)
 assert.equal(n,3)
 await connect(C.get('mainnet'))('eth_call')
 t.advance(1500)
 await connect(c,null,'index')('eth_getLogs')
 await assert.rejects(connect(c)('eth_call'),/Cooldown/)
 t.advance(5000)
 await connect(c)('eth_call')
 assert.equal(n,6)
})
test('two failed providers cannot open circuits on unrelated networks',async()=>{
 const pool=create(async(url,q)=>url===c.rpcURL?ok(q):http(503,'30'),clock())
 for(const key of ['mainnet','arc-testnet'])await assert.rejects(pool(C.get(key))('eth_chainId'),/503/)
 assert.equal(await pool(c)('eth_chainId'),'0x185d9')
})
test('read pool never sends financial messages',async()=>{
 let count=0
 const call=create(async()=>{count++})(c)
 for(const m of ['eth_sendTransaction','eth_sendRawTransaction','eth_signTypedData_v4','personal_sign','approve','deposit','order'])
  await assert.rejects(call(m),/Read-only/)
 assert.equal(count,0)
})
test('deduplication, independent cancellation and object isolation',async()=>{
 let n=0,release
 const pool=create((_,q)=>new Promise(resolve=>{n++;release=()=>resolve(ok(q,{x:1}))}))
 const a=new AbortController(),b=new AbortController()
 const gone=pool(c,a.signal)('eth_call'),one=pool(c,b.signal)('eth_call'),two=pool(c)('eth_call')
 await Promise.resolve()
 a.abort();release()
 await assert.rejects(gone,/Cancelled/)
 const [x,y]=await Promise.all([one,two])
 x.x=2;assert.equal(y.x,1);assert.equal(n,1)
})
test('bounded per-provider concurrency and foreground priority over indexing',async()=>{
 const order=[]
 let active=0,peak=0
 const pool=create(async(_,q)=>{
  active++;peak=Math.max(active,peak);order.push([].concat(q)[0].method)
  await new Promise(setImmediate);active--;return Array.isArray(q)?q.map(v=>ok(v)):ok(q)
 })
 await Promise.all([...Array.from({length:8},(_,i)=>pool(c,null,'index')('eth_getLogs',[i])),pool(c,null,'verify')('eth_chainId')])
 assert.equal(order[0],'eth_chainId')
 assert.equal(peak,2)
})
test('partial -32017 batch retries only refused IDs and preserves order',async()=>{
 const t=clock(),sent=[]
 const rpc=create(async(_,q)=>{
  sent.push([].concat(q).map(x=>x.id))
  return Array.isArray(q)?[{id:q[1].id,jsonrpc:'2.0',error:{code:-32017}},ok(q[0],1)]:ok(q,2)
 },t)(c,null,'verify')
 assert.deepEqual(await Promise.all([rpc('eth_call',[1]),rpc('eth_call',[2])]),[1,2])
 assert.deepEqual(sent,[[1,2],[2]])
 assert.deepEqual(t.delays,[500])
})
test('unsupported batch downgrades, duplicate or wrong RPC IDs cannot pass',async()=>{
 for(const scenario of ['unsupported','duplicate','foreign']){
  const call=create(async(_,q)=>!Array.isArray(q)?ok(q):scenario==='unsupported'?{error:{code:-32600}}:
   [ok(q[0]),ok(scenario==='duplicate'?q[0]:{id:777})])(c,null,'verify')
  const both=Promise.all([call('eth_chainId'),call('eth_blockNumber')])
  if(scenario==='unsupported')assert.equal((await both).length,2)
  else await assert.rejects(both,/Invalid RPC/)
 }
})
test('wrong chains and stale heads rejected across six networks',async()=>{
 for(const chain of Object.values(C.chains)){
  await assert.rejects(C.block(chain,async()=> '0x0'),/Wrong RPC/)
  await assert.rejects(C.block(chain,async m=>m==='eth_chainId'?'0x'+chain.chain.toString(16):{number:'0x1',timestamp:'0x1'}),/stale/)
 }
})
