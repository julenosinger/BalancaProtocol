'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const Flow=require('../../vault/swap-flow.cjs')
const W=require('../../vault/swap-wallet.cjs')
const R=require('../../vault/review235.cjs')
const T=require('../../vault/ticket237a.cjs')
const c={chain:99901},key=Flow.scope(c,'a','homeTab','sell','0.001',3)
const paid={kind:'approve',version:5,hash:'hash',tx:{from:'a',to:'w',data:'approval'},amm:'market',chain:99901,included:true}
const intent={from:'a',token:'w',calldata:'approval',hash:'hash',session:key,chain:99901,amm:'market'}
test('237a flow · no approval or wallet bypass',()=>{
 const f=Flow.create()
 f.begin()
 assert.throws(()=>f.move('WALLET_CONFIRMATION'))
 f.move('SWAP_READY');f.move('WALLET_CONFIRMATION')
 assert.throws(()=>f.move('WALLET_CONFIRMATION'))
 f.move('SWAP_PENDING')
 assert.throws(()=>f.begin())
 f.move('SWAP_CONFIRMED')
 f.begin();f.move('FAILED')
 assert.throws(()=>f.move('WALLET_CONFIRMATION'))
})
test('237a flow · approval receipt leads to a separate review with no implicit dispatch',()=>{
 const stages=[],f=Flow.create(state=>stages.push(state))
 f.begin()
 for(const state of ['APPROVAL_REQUIRED','WALLET_CONFIRMATION','APPROVAL_PENDING'])f.move(state)
 assert.throws(()=>f.begin())
 assert(Flow.resume(intent,paid,key))
 f.move('APPROVAL_CONFIRMED')
 assert.throws(()=>f.move('WALLET_CONFIRMATION'))
 f.begin();f.move('SWAP_READY')
 assert.equal(stages.at(-1),'SWAP_READY')
 assert.equal(stages.filter(s=>s==='WALLET_CONFIRMATION').length,1)
})
for(const patch of [{hash:'other'},{included:false},{reverted:true},{kind:'swap'},{chain:99801},{amm:'other'},{version:4},{tx:{...paid.tx,data:'other'}}]){
 test('237a flow · invalid continuation '+JSON.stringify(patch),()=>assert(!Flow.resume(intent,{...paid,...patch},key)))
}
test('237a flow · never continue a reset, account switch, new size or direction',()=>{
 assert(!Flow.resume({...intent,reset:true},paid,key))
 for(const k of [Flow.scope(c,'b','homeTab','sell','0.001',3),Flow.scope(c,'a','homeTab','buy','0.001',3),
  Flow.scope(c,'a','homeTab','sell','0.002',3),Flow.scope(c,'a','homeTab','sell','0.001',4)])
  assert(!Flow.resume(intent,paid,k))
})
test('237a flow · diagnostics bounded and copied, including failed stages',async()=>{
 let now=100
 const f=Flow.create(()=>{},()=>now)
 for(let i=0;i<90;i++)f.note('prefetch')
 await assert.rejects(f.measure('proofs',async()=>{now+=399;throw Error('test')}))
 const {events}=f.diagnostics()
 assert.equal(events.length,80);assert.equal(events.at(-1).ms,399)
 events[0].stage='altered'
 assert.notEqual(f.diagnostics().events[0].stage,'altered')
})
test('237a flow · expired proof cannot outlive the oldest observation',()=>{
 const now=Date.now(),p={block:{time:now-14000},proof:{expires:now+9000},until:now+5000}
 assert.equal(T.remaining(p,now),1000)
 p.block.time=now
 assert.equal(T.remaining(p,now),5000)
})
test('237a flow · interactive collection has at most one retry and no retry after uncertain timeout',async()=>{
 const signal=new AbortController().signal
 for(const [kind,count] of [['BUSY',2],['INSUFFICIENT_MARGIN',1],['TimeoutError',1]]){
  let calls=0
  await assert.rejects(R.requestProof(false,'same',signal,async()=>{
   calls++
   if(kind==='TimeoutError')throw new DOMException('Timeout',kind)
   return Response.json({error:kind},{status:409})
  },async()=>{},null,true))
  assert.equal(calls,count)
 }
})
test('237a flow · percentages use integers, wallet balance, reserve and size limits in both directions',()=>{
 const now=Date.now(),view={atomic:true,market:{fee:10n,cap:5000000000000000n,base:{available:1000000000000000n}},
  freshInfo:true,mark:70n*10n**18n,oracle:70n*10n**18n,started:now,stamp:now}
 assert.equal(W.portion(false,11n,view,25,now),2n)
 assert.equal(W.portion(false,11n,view,50,now),5n)
 assert.equal(W.portion(false,10n**18n,view,100,now),view.market.cap)
 assert.equal(W.portion(true,40000n,view,25,now),10000n)
 assert.equal(W.portion(true,40000n,view,50,now),20000n)
 assert(W.portion(true,1000000n,view,100,now)<74000n)
 assert.equal(W.portion(true,null,view,50,now),0n)
 assert.equal(W.portion(false,500n,{...view,market:{...view.market,paused:true}},50,now),0n)
 assert.throws(()=>W.portion(true,50n,view,33,now))
})
