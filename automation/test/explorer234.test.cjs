'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {feeReceipt}=require('../../worker/guardian-receipt.cjs')
const {receiptURL}=require('../../worker/explorer234.cjs')
const {controls,ledgerFailure}=require('../../worker/market234.mjs')
for(const network of ['testnet','mainnet']){
 const plan=require('../v5/releases234.cjs').record(network==='mainnet'?99901:99801)
 const chain=plan.input.chain,p={chain,network,planHash:plan.planHash}
 const data={chain,key:network,completed:Date.now(),ledger:{planHash:plan.planHash},blocked:['MARKET_PAUSED','RECONCILE_POSITION'],
  controls:{stopped:1,emergency_stop:0},maySign:false,writes:0}
 const status=(patch={})=>controls({status:async()=>({chain,key:network,stale:false,observed:{...data,...patch}})},p)
 test(network+' activity receives only the latest verified read-only monitor record',async()=>{
  const c=await status()
  assert.deepEqual(c.cycles,[{at:data.completed,stage:'V5 monitor',status:'Read only',reason:'MARKET_PAUSED · RECONCILE_POSITION'}])
  assert.equal(c.enabled,false)
  assert.equal(await status({ledger:{planHash:'wrong'}}),null)
  assert.equal(await status({maySign:true}),null)
  assert.equal(await status({completed:Date.now()-600001}),null)
  assert.equal(await status({chain:chain+1}),null)
  assert.equal((await status({ledger:null,error:'EMERGENCY_STOP'})).emergency,true)
 })
 test(network+' explorer migration requires a pinned API, exact hash, matching network and one hop',async t=>{
  for(const [i,variant] of ['exact','otherNet','crossOrigin','otherHash','secondHop','temporary','missing'].entries()){
   const hash='0x'+String(i+1).repeat(64),expected=receiptURL(network,hash)
   const req=new Request('https://unit.invalid/api/v5/fee-receipt?network='+network+'&hash='+hash)
   const calls=[]
   const fn=t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push(url)
    assert.equal(options.redirect,'manual')
    assert.deepEqual(options.headers,{accept:'application/json'})
    if(calls.length===1){
     const location={otherNet:receiptURL(chain===99901?'testnet':'mainnet',hash),crossOrigin:'https://not-authorized.invalid/api',otherHash:receiptURL(network,plan.hashes[7])}[variant]||expected
     return variant==='missing'?new Response(null,{status:308}):Response.redirect(location,variant==='temporary'?302:308)
    }
    assert.equal(url,expected)
    if(variant==='secondHop')return Response.redirect(expected,308)
    return Response.json({result:{transactionHash:hash,blockHash:plan.history[7].hash,transactionIndex:'0x0',blockNumber:'0x1234',gasUsed:'0x1',effectiveGasPrice:'0x1',status:'0x1',extra:'ignored'}})
   })
   try{
    const r=await feeReceipt(req)
    assert.equal(r.status,variant==='exact'?200:503,variant)
    assert.equal(calls.length,['exact','secondHop'].includes(variant)?2:1)
    assert.equal((await r.json()).extra,undefined)
   }finally{fn.mock.restore()}
  }
 })
}
test('reserve errors never forward raw provider and binding data',()=>{
 assert.equal(ledgerFailure(Error('secret')),'LEDGER_UNAVAILABLE')
 assert.equal(ledgerFailure(Error('Invalid or stale block')),'STALE_BLOCK')
 assert.equal(ledgerFailure(Error('Changed checkpoint.')),'REORG')
 assert.equal(ledgerFailure({temporary:true}),'RPC_THROTTLED')
 assert.equal(ledgerFailure({name:'TimeoutError'}),'RPC_TIMEOUT')
})

const {lane}=require('../../worker/read-lease234.mjs')
test('concurrent monitor requests share serialized observations, never a network handle',async()=>{
 let end,release,calls=0
 const work=[],ctx={waitUntil:p=>work.push(p)},read=lane({sleep:()=>new Promise(r=>release=r)})
 const own=read('99901',5000,ctx,()=>new Promise(r=>{calls++;end=r}))
 const other=read('99901',5000,ctx,()=>{calls++;return 'unreachable'})
 assert.equal(await read('99801',5000,ctx,async()=>'testnet'),'testnet')
 end('mainnet')
 assert.equal(await own,'mainnet')
 release()
 assert.equal(await other,'mainnet')
 assert.equal(calls,1)
 assert.equal(work.length,2)
 await Promise.all(work)
})
test('a disconnected owner cannot pin a ledger failure or overwrite the recovered request',async()=>{
 let now=0,finish,unblock
 const read=lane({clock:()=>now})
 const stuck=read('pool',100,null,()=>new Promise(r=>finish=r))
 now=100
 const recovered=read('pool',100,null,()=>new Promise(r=>unblock=r))
 finish('stale')
 await assert.rejects(stuck,/READ_EXPIRED/)
 unblock('canonical')
 assert.equal(await recovered,'canonical')
 await assert.rejects(read('pool',100,null,async()=>{throw Error('REORG')}),/REORG/)
 await assert.rejects(read('pool',100,null,async()=>({})),/READ_EXPIRED/)
 assert.equal(await read('pool',100,null,async()=>'valid'),'valid')
})
