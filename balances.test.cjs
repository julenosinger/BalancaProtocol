const test=require('node:test'),assert=require('node:assert/strict')
const {create,sources}=require('./balances/engine.js')
const {config,domains,display}=require('./balances/common.js')
const {gatewayRows}=require('./balances/reconciliation.js')
const {coreSummary}=require('./balances/hypercore.js')
const {rpc,readWallet}=require('./balances/evm.js')
const routes=require('./balances/routes.js')
const addr='0x'+'a'.repeat(40),other='0x'+'b'.repeat(40)
const data=()=>({token:'USDC',balances:Object.keys(domains).map((id,i)=>({domain:+id,depositor:addr,balance:i<3?'1':'0',pendingBatch:'0.5'}))})
test('confirmed Gateway amounts exclude pending batches and allocations sum to 100%',()=>{
 const r=gatewayRows(data(),addr)
 assert.equal(r.total,3000000n)
 assert.equal(r.pending,6000000n)
 assert.deepEqual(r.funded.map(x=>x.tenths),[334n,333n,333n])
 assert.equal(display(123456789000000000000000001n,18),'123,456,789.000000000000000001')
 assert.equal(display(0n),'0.00')
 assert.equal(display(-1n,8),'-0.00000001')
})
test('incomplete Gateway suppresses percentages and totals; depositor and token are required',()=>{
 const d=data();d.balances.pop()
 const result=gatewayRows(d,addr)
 assert.equal(result.total,null);assert.equal(result.pending,null)
 assert(result.funded.every(x=>x.tenths===undefined))
 delete d.balances[0].depositor
 assert.throws(()=>gatewayRows(d,addr))
 assert.throws(()=>gatewayRows({balances:[]},addr))
 assert.throws(()=>gatewayRows(data(),other))
})
test('perpetual short and long notionals remain separate from negative equity',()=>{
 const input={time:1000,marginSummary:{accountValue:'-2',totalMarginUsed:'6',totalNtlPos:'100'},withdrawable:'0',
 assetPositions:['HYPE','BTC'].map((coin,i)=>({type:'oneWay',position:{coin,szi:i?'2':'-1',positionValue:'50'}}))}
 const r=coreSummary(input,1001)
 assert.equal(r.positions[0].size,-100000000n);assert.equal(r.notional,10000000000n)
 assert.equal(r.equity,-200000000n)
 input.marginSummary.totalNtlPos='110'
 assert.throws(()=>coreSummary(input,1001),/exposure/)
 input.assetPositions[1]=input.assetPositions[0]
 assert.throws(()=>coreSummary(input,1001),/duplicate/)
 assert.throws(()=>coreSummary(input,50000),/Stale/)
})
test('duplicate RPC ids and an empty token contract are rejected',async()=>{
 const call=rpc('test',null,async(_,rows)=>rows.map(()=>({jsonrpc:'2.0',id:rows[0].id,result:'0x1'})))
 await assert.rejects(call.batch([['eth_chainId',[]],['eth_getBlockByNumber',[]]]),/rejected/)
 const read=async method=>({eth_chainId:'0x1',eth_getBlockByNumber:{number:'0x2',timestamp:'0x1'},eth_getBalance:'0x0',eth_getCode:'0x'})[method]
 await assert.rejects(readWallet(read,1,addr,[{token:other,decimals:6,symbol:'USDC'}],()=>1000),/Missing token/)
})
test('account, network and tab changes abort reads, ignore late data, and prevent duplicate refreshes',async()=>{
 for(const change of [['testnet',other,true],['mainnet',addr,true],['testnet',addr,false]]){
   const events=[],calls=[]
   const engine=create(e=>events.push(e),{request:(url,body,signal)=>new Promise(resolve=>calls.push({signal,resolve}))})
   engine.context('testnet',addr,true)
   const pending=engine.refresh()
   await engine.refresh();assert.equal(calls.length,4)
   engine.context(...change)
   assert(calls.every(x=>x.signal.aborted))
   for(const x of calls)x.resolve(data())
   await pending
   assert.deepEqual(events.map(e=>e.type),['clear','loading','clear'])
 }
})
test('the earliest source timestamp bounds the whole snapshot even with API failures',async()=>{
 let time=Date.now()
 const events=[],engine=create(e=>events.push(e),{now:()=>time,request:async url=>{
   if(url===config.mainnet.gateway)return data()
   if(url===config.mainnet.core)return {time:time-25000,marginSummary:{accountValue:'0',totalMarginUsed:'0'},withdrawable:'0',assetPositions:[]}
   throw Error('Offline')
 }})
 engine.context('mainnet',addr,true);await engine.refresh()
 assert.equal(events.at(-1).ok,2)
 time+=5100;engine.tick();assert.equal(events.at(-1).type,'expired')
})
test('no reads for disconnected, invalid or changed accounts; no write capabilities',async()=>{
 let count=0
 const events=[],engine=create(e=>events.push(e),{identity:async()=>false,request:()=>count++})
 for(const who of [null,'bad','0x'+'0'.repeat(40),addr]){engine.context('testnet',who,true);await engine.refresh()}
 assert.equal(count,0);assert.equal(events.at(-1).type,'identity')
 assert.throws(()=>sources('__proto__',addr))
 assert(Object.values(routes.capabilities).every(v=>!v))
 assert.deepEqual(routes.routes.map(r=>r.domain),[19,null,null])
})
test('a silent account change during a query invalidates the pending snapshot',async()=>{
 let checks=0
 const events=[],engine=create(e=>events.push(e),{identity:async()=>++checks===1,request:async()=>data()})
 engine.context('testnet',addr,true)
 await engine.refresh()
 assert.equal(events.at(-1).type,'identity')
 assert(!events.some(e=>e.type==='result'))
})
test('timeout aborts an unresponsive API and HTTP failures do not turn into zero',async t=>{
 const {post}=require('./balances/common.js')
 t.mock.timers.enable({apis:['setTimeout']})
 t.mock.method(globalThis,'fetch',(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(Error('aborted')))))
 const pending=post(config.testnet.gateway,{})
 t.mock.timers.tick(14001)
 await assert.rejects(pending,/timed out/)
 globalThis.fetch.mock.mockImplementation(async()=>({ok:false,status:429}))
 await assert.rejects(post(config.mainnet.gateway,{}),/HTTP 429/)
})
test('wrong symbol cannot pass just by matching decimals',async()=>{
 const call=async(method,p)=>{
   if(method==='eth_chainId')return '0x1'
   if(method==='eth_getBlockByNumber')return {number:'0x1',timestamp:'0x1'}
   if(method==='eth_getCode')return '0x6001'
   if(method==='eth_getBalance')return '0x0'
   return '0x'+(p[0].data==='0x313ce567'?'6':'0').padStart(64,'0')
 }
 await assert.rejects(readWallet(call,1,addr,[{token:other,decimals:6,symbol:'USDC'}],()=>1000),/symbol/)
})
