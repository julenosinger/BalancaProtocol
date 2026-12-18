const test=require('node:test')
const assert=require('node:assert/strict')
const {coreReport,read}=require('./balances/hypercore.js')
const {config,domains,post,display}=require('./balances/common.js')
const {create}=require('./balances/engine.js')
const user='0x'+'1'.repeat(40)
function account(){
 return {time:Date.now(),marginSummary:{accountValue:'-3245545.1732120002',totalMarginUsed:'6',totalNtlPos:'100.000000000000000001'},
   crossMarginSummary:{accountValue:'80',totalNtlPos:'40'},withdrawable:'0.0000000001',
   assetPositions:['BTC','ETH','SOL','HYPE'].map((coin,i)=>({type:'oneWay',position:{
     coin,szi:['1','-2','0.001','-1'][i],positionValue:['10','30','20','40.000000000000000001'][i],
     leverage:{type:i<2?'cross':'isolated'}}}))}
}
function gateway(){
 return {token:'USDC',balances:Object.keys(domains).map(id=>({depositor:user,domain:+id,balance:id==='6'?'1':'0',pendingBatch:'3'}))}
}
test('cross and isolated longs and shorts use unsigned gross, signed equity and exact decimals',()=>{
 const r=coreReport(account())
 assert.deepEqual(r.positions.map(p=>p.size<0n),[false,true,false,true])
 assert.equal(display(r.notional,r.places),'100.000000000000000001')
 assert.equal(display(r.equity,r.places),'-3,245,545.1732120002')
 assert.equal(r.withdrawable,100000000n)
 assert.equal(r.margin,6n*10n**18n)
})
for(const [reason,change] of Object.entries({
 mismatch:d=>d.marginSummary.totalNtlPos='100',
 duplicate:d=>d.assetPositions.push(d.assetPositions[0]),
 malformed:d=>d.assetPositions[0]=null,
 absent:d=>delete d.assetPositions,
 precision:d=>d.assetPositions[0].position.szi='0.0000000000000000001',
 leverage:d=>d.assetPositions[0].position.leverage.type='unknown'
}))test('adapter retains validated account only on '+reason,async()=>{
 const d=account()
 change(d)
 const r=await read({c:config.testnet,address:user,request:async()=>d})
 assert.equal(r.complete,false)
 assert.equal(r.positions,null)
 assert.equal(r.notional,null)
 assert.equal(r.equity,-3245545173212000200000000n)
 assert.equal(r.margin,6000000000000000000n)
 assert.equal(r.withdrawable,100000000n)
})
test('account faults cannot be rescued by positions',async()=>{
 const d=account()
 assert.throws(()=>coreReport({...d,time:d.time-30000}),/Stale/)
 assert.throws(()=>coreReport({...d,withdrawable:'-1'}))
 await assert.rejects(read({c:config.mainnet,address:user,request:async()=>({...d,user:'0x0'})}),/account/)
})
function setup(request,options={}){
 const events=[],engine=create(e=>events.push(e),{request,...options})
 engine.context('mainnet',user,true,'public')
 return {events,engine,last:()=>events.at(-1)}
}
test('total failure is unavailable, empty Gateway cannot count as a read',async()=>{
 const {events,engine,last}=setup(async()=>({balances:[],token:'USDC'}))
 await engine.refresh()
 assert.equal(events[1].status,'Loading')
 assert.equal(last().status,'Unavailable')
 assert.equal(last().ok,0)
 engine.context('mainnet',null,true)
 assert.equal(last().status,'Disconnected')
})
test('independent reads preserve other lifetimes and never count pending funds',async()=>{
 let now=Date.now()
 const {events,engine,last}=setup(async url=>url===config.mainnet.core?{...account(),time:now-25000}:gateway(),{now:()=>now})
 await engine.refresh('core')
 await engine.refresh('gateway')
 assert.equal(last().ok,2)
 assert.equal(events.find(e=>e.key==='gateway'&&e.type==='result').value.total,1000000n)
 now+=5100
 engine.tick()
 assert.equal(last().key,'core')
 assert.equal(last().status,'Partial data')
 assert.equal(last().ok,1)
 now+=25000
 engine.tick()
 assert.equal(last().status,'Stale data')
 assert.equal(last().ok,0)
})
test('public and wallet sessions with identical address reject late, duplicate and wrong environment reads',async()=>{
 const calls=[]
 const {engine,events}=setup((url,body,signal)=>new Promise(resolve=>calls.push({resolve,signal})))
 for(const args of [['mainnet',user,true,'wallet'],['testnet',user,true,'public']]){
   const pending=engine.refresh('gateway')
   await engine.refresh('gateway')
   engine.context(...args)
   const call=calls.at(-1)
   assert(call.signal.aborted)
   call.resolve(gateway())
   await pending
 }
 assert.equal(calls.length,2)
 assert(!events.some(e=>e.type==='result'))
})
test('independent refresh rechecks identity even on failure',async()=>{
 let count=0
 const {engine,last}=setup(async()=>{throw Error('Offline')},{identity:async()=>++count===1})
 await engine.refresh('core')
 assert.equal(last().type,'identity')
})
test('network and CORS failures are explicit',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw new TypeError('Failed to fetch')})
 await assert.rejects(post(config.mainnet.core,{}),/Network or CORS/)
})
test('recorded HLP snapshot with a 0.0000000001 USD difference preserves account fields',()=>{
 const d=require('./test/fixtures/hlp-1797599409935.json')
 const assetPositions=d.positions.map(([coin,szi,positionValue,type])=>({type:'oneWay',position:{coin,szi,positionValue,leverage:{type}}}))
 const report=coreReport({...d,assetPositions},d.time)
 assert.equal(report.positionError,'Inconsistent position exposure')
 assert.equal(report.notional,null)
 assert.equal(report.positions,null)
 assert.equal(report.equity,3245790014446999900000000n)
 assert.equal(report.margin,136173912762000000000000n)
 assert.equal(report.withdrawable,2973442188860999900000000n)
 const exact={...d.marginSummary,totalNtlPos:'2723478.256311'}
 assert.equal(coreReport({...d,assetPositions,marginSummary:exact},d.time).positions.length,176)
})
