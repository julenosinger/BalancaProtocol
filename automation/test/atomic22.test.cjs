'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const F=require('../v5/finality.cjs'),P=require('../v5/pool.cjs')
const {derive}=require('../v5/derive.cjs'),{candidate}=require('../v5/prepare.cjs')
const E=require('../../vault/node_modules/ethers')
const id=E.id,tx=id('transaction'),q=E.toQuantity,now=1800000000000
const block=(n,t=now)=>({number:q(n),hash:id('block'+n),transactions:[tx],timestamp:q(Math.floor(t/1000))})
const receipt={transactionHash:tx,transactionIndex:'0x0',blockNumber:q(50),blockHash:block(50).hash,status:'0x1'}
const view=(h=51,s=48,f=47,n=now)=>({tx,chainId:q(99801),latest:block(h,n),safe:block(s),finalized:block(f),receipt,block:block(50)})
const initial=()=>F.start(99801,tx,now-150,'public')
const done=()=>F.advance(initial(),view(60,56,53),now)
test('V4 sources pinned. No externally callable legacy price, position or swap ingress in derived cores',()=>{
 const x=derive()
 assert.doesNotMatch(x.AtomicCore,/function (?:swap|attest|observe)\(/)
 assert.doesNotMatch(x.PositionCore,/function (?:attestPosition|reconcilePosition)\(/)
 assert.match(x.AtomicCore,/hedgeMandate.checkSwap/)
 assert.match(x.PositionCore,/block.timestamp<=uint256\(a.observedAt\)\+MAX_AGE/)
})
test('journal distinguishes broadcast, inclusion, canonical receipt, depth, safe and finalized',()=>{
 let j=F.advance(initial(),{...view(),receipt:null,block:null},now-100)
 assert.equal(j.state,'TRANSMITTED')
 j=F.advance(j,{...view(),block:null},now)
 assert.equal(j.state,'INCLUDED');assert.equal(j.inclusionMs,150)
 for(const [v,state] of [[view(50),'CANONICAL'],[view(),'CONFIRMED'],[view(51,50),'SAFE'],[view(52,52,51),'FINALIZED']]){
  j=F.advance(JSON.parse(JSON.stringify(j)),v,now+1)
  assert.equal(j.state,state);assert.equal(j.settled,state==='FINALIZED')
 }
 assert.equal(j.events.length,5);assert.equal(j.mayResend,false)
})
for(const minutes of [5,10,15,30,45,60])test('finality can lag inclusion by '+minutes+' min without reusing price credit',()=>{
 const j=F.advance(initial(),view(),now),later=now+minutes*60000
 const k=F.advance(j,view(900,880,870,later),later)
 assert.equal(k.afterInclusionMs,minutes*60000);assert.equal(k.inclusionMs,150)
 assert.throws(()=>F.fresh(j.inclusion&&view().latest,later),/STALE_BLOCK/)
})
test('lost reply and receipt recovery never resubmit or invent the broadcast clock',()=>{
 const j=F.advance(F.start(99801,tx),view(),now)
 const missing=F.advance(j,{...view(),receipt:null},now)
 assert.equal(missing.state,'RECOVERY_REQUIRED');assert(!missing.mayResend)
 assert.equal(F.advance(missing,view(),now).inclusionMs,null)
})
test('finalized revert cannot count as a successful swap',()=>{
 const j=F.advance(initial(),{...view(54,53,52),receipt:{...receipt,status:'0x0'}},now)
 assert.equal(j.state,'FINALIZED');assert.equal(j.settled,false)
})
test('contradictory finality tags quarantine, no silent reclassification',()=>{
 let j=F.advance(done(),view(70,51,45),now)
 assert.equal(j.state,'FINALITY_CONFLICT')
 j=F.advance(j,view(90,89,88),now+100)
 assert(j.quarantine&&!j.settled&&!j.mayResend)
})
test('reorg after inclusion detected despite missing receipt',()=>{
 const j=F.advance(initial(),view(),now)
 const k=F.advance(j,{...view(),receipt:null,block:{...block(50),hash:id('other')}},now)
 assert.equal(k.state,'REORG');assert(k.quarantine&&!k.settled)
})
test('receipt index, chain, time, hash, tag order and finality are checked separately',()=>{
 for(const patch of [{receipt:{...receipt,transactionIndex:'0x1'}},{chainId:q(99901)},{tx:id('different')},
  {latest:block(51,now-15000)},{latest:block(51,now+5000)},{finalized:block(52)},{safe:block(0)}])
  assert.throws(()=>F.advance(initial(),{...view(),...patch},now))
})
test('a single provider cannot discharge the two-provider check',()=>{
 const j=done();assert.throws(()=>F.assertPair(j,j))
 assert.throws(()=>F.assertPair(j,{...j,source:'secondary',chain:99901}))
 assert(F.assertPair(j,{...j,source:'secondary'}))
})
test('a changed tag hash is rejected before classification',async()=>{
 let round=0
 await assert.rejects(F.readView(initial(),async()=>++round===1?[q(99801),block(51),block(48),block(47),receipt]:
  [block(50),block(49),block(47)]),/UNSTABLE_TAG/)
})
for(const [label,e] of [['429',{status:429}],['-32017',{code:-32017}],['STALE_BLOCK',Error('STALE_BLOCK')]]){
 test('provider failover without merging snapshots '+label,async()=>{
  let t=now,count=0
  const pool=P.createPool({chain:99801,clock:()=>t,random:()=>0})
  const run=()=>pool.run('fixed',[{name:'direct'},{name:'backup'}],async(_,name)=>{
   if(name==='direct'&&++count===1)throw e
   return {chain:99801}
  })
  const z=await run();assert.equal(z.provider,'backup')
  assert.equal(z.attempts[0].reason,label==='STALE_BLOCK'?label:'RPC_THROTTLED')
  assert.equal((await run()).provider,null);assert.equal(count,1)
  t+=13000;assert.equal((await run()).provider,'direct');assert.equal(count,2)
 })
}
test('one in-flight read and bounded timeout',async()=>{
 let count=0
 const pool=P.createPool({chain:99901,timeout:15})
 const call=()=>pool.run('k',[{name:'one'}],async()=>{count++;await new Promise(()=>{})})
 const [r,s]=await Promise.all([call(),call()])
 assert.equal(r,s);assert.equal(count,1);assert.equal(r.attempts[0].reason,'TIMEOUT')
})
test('method and rate budgets reject writes before any transport',async()=>{
 for(const [method,reason] of [['eth_sendRawTransaction','READ_ONLY'],['eth_getTransactionReceipt','RPC_BUDGET']]){
  const pool=P.createPool({chain:99801,capacity:1})
  let calls=0
  const result=await pool.run('k',[{name:'one',batch:()=>calls++}],send=>send([[method],['eth_chainId']]))
  assert.equal(calls,0);assert.equal(result.attempts[0].reason,reason)
 }
})
function fixture(key){
 const main=key==='mainnet',chain=main?99901:99801,index=main?159:135
 const addr=n=>E.getAddress('0x'+String(n).repeat(40).slice(0,40))
 const roles=Object.fromEntries(require('../readiness.cjs').roles.map((r,i)=>[r,addr(i+1)]))
 const amm=addr('a'),mandate=addr('b'),proofs=E.getCreateAddress({from:amm,nonce:1}),trader=addr('c')
 const plan={network:key,schema:'balanca.atomic/5',chain,amm,mandate,proofs,roles}
 const order={trader,buy:true,size:500000000000000n,maxIn:35000n,minOut:1n,deadline:now/1000+20,nonce:0,
  version:10,sequence:3,height:10,anchor:id('parent')}
 const state={...roles,amm,mandate,proofs,chain,trader,operator:E.ZeroAddress,paused:false,stop:false,breaker:false,
  active:E.ZeroHash,pending:'0',firstEvidence:E.ZeroHash,block:{...block(11),parentHash:order.anchor},
  nonce:0,sequence:2,revision:10,roleEpoch:1,epoch:1,expiry:0,maxOrder:0,lastObservation:0,marketId:id('market'),
  market:{time:0,depth:0},referenceTime:0,consumed:0,maxSize:10n**17n}
 const data=(height,t)=>({chain,key,index,started:t,coin:'HYPE',
  account:{time:t,user:roles.account,position:'0',free:'0'},orders:{user:roles.account,at:t,all:0},
  external:{chain:main?999:998,index,time:t,hash:id('source'+height),height:q(height),account:roles.account,position:'0',free:'0',
   mark:65n*10n**18n,oracle:65n*10n**18n},
  context:{index,szDecimals:2,received:t,mark:65n*10n**18n,oracle:65n*10n**18n,funding:0n},
  book:{time:t,bids:[{price:64999n*10n**15n,size:10n**18n}],asks:[{price:65001n*10n**15n,size:10n**18n}]}})
 return {plan,order,state,first:data(20,now-2500),second:data(22,now-1000),candles:{end:now,count:6,rmsBps:'1',key}}
}
const prepare=x=>candidate(x.plan,x.order,x.state,x.first,x.second,x.candles,now)
for(const network of ['mainnet','testnet'])test('V5 typed messages bind all four roles and trader on '+network,()=>{
 const x=fixture(network),a=prepare(x)
 const ds=['witness','reconciler','reporter','verifier'].map(k=>a.typed[k].digest)
 assert.equal(new Set(ds).size,4);assert.equal(a.typed.reconciler.value.predecessor,ds[0])
 assert.equal(a.prices.price,65000000n);assert.equal(a.maySign,false)
 x.order.minOut++;assert.notEqual(prepare(x).typed.scope,a.typed.scope)
})
for(const [issue,change] of Object.entries({
 emergency:x=>x.state.stop=true,breaker:x=>x.state.breaker=true,paused:x=>x.state.paused=true,
 signer:x=>x.state.reporter=x.state.verifier,nonce:x=>x.order.nonce++,revision:x=>x.state.revision++,
 deadline:x=>x.order.deadline-=20,anchor:x=>x.order.anchor=id('fork'),order:x=>x.first.orders.all++,
 stale:x=>x.first.account.time-=20000,source:x=>x.second.external.chain=999,position:x=>x.first.account.position='1',
 predecessor:x=>x.second.external.height=x.first.external.height,price:x=>x.second.context.oracle=110n*10n**18n,
 depth:x=>x.second.book.bids[0].size=1n
}))test('V5 candidate rejects '+issue,()=>{const x=fixture('testnet');change(x);assert.throws(()=>prepare(x))})
test('independent reconciliation has no market role or quote',()=>{
 const x=fixture('mainnet');Object.assign(x.order,{buy:false,minOut:0,maxIn:0,size:0})
 const p=prepare(x)
 assert(!p.typed.reporter&&!p.typed.verifier&&p.typed.reconciler&&!p.prices)
})
test('fixed preview route refuses arbitrary query and all writes',async()=>{
 const {atomic}=await import('../../worker/atomic.mjs')
 for(const [suffix,method] of [['?network=mainnet&tx='+tx,'GET'],['?network=testnet','POST'],['?network=bad','GET']])
  assert.equal((await atomic(new Request('https://example.org/api/atomic'+suffix,{method}),{})).status,400)
})

test('throttled public receipt cannot gain finality from private cached headers',async t=>{
 const {atomic}=await import('../../worker/atomic.mjs')
 let direct=0,authenticated=0
 t.mock.method(global,'fetch',async()=>{direct++;return new Response(null,{status:429})})
 const network='testnet',chain=99801
 const env={LIVE:{async fetch(){
  authenticated++
  const h=block(90,Date.now()-50000)
  return Response.json({chain,network,writes:0,maySign:false,observed:{chain,provider:'Alchemy',
   block:h,finalized:block(60,Date.now()-80000),live:{arb:{id:String(chain),height:90}}}})
 }}}
 const fetchOne=async()=>await (await atomic(new Request('https://local/api/atomic?network=testnet'),env)).json()
 const [a,b]=await Promise.all([fetchOne(),fetchOne()])
 assert.equal(a.historical,true);assert.equal(a.observation.receipt,null)
 assert.deepEqual(a.attempts.map(x=>x.reason),['RPC_THROTTLED','STALE_BLOCK'])
 assert.equal(b.maySign,false);assert.equal(direct,1);assert.equal(authenticated,1)
 const after=await fetchOne()
 assert.equal(after.observation.scope,'HEADERS_ONLY')
 assert.equal(after.historical,true);assert.equal(direct,1)
})
test('read-only RPC classifies a real JSON-RPC rate error without recording error bodies',async()=>{
 const send=P.rpcTransport('mock',async()=>[{jsonrpc:'2.0',id:0,error:{code:-32017,message:'sensitive'}}])
 const pool=P.createPool({chain:99901})
 const result=await pool.run('r',[{name:'rpc',batch:send}],get=>get([['eth_chainId',[]]]))
 assert.equal(result.attempts[0].reason,'RPC_THROTTLED')
 assert(!JSON.stringify(result).includes('sensitive'))
})

for(const key of ['testnet','mainnet'])test('edge throttling switches to one complete canonical '+key+' sample, no quorum',async()=>{
 const {reader,pinned}=require('../v5/recheck.cjs'),hash=pinned[key],chain=key==='testnet'?99801:99901
 let hits=0
 const request=async()=>Response.json({network:key,chain,hash,writes:0,maySign:false,version:'2.2',historical:true,
  attempts:[{reason:'RPC_THROTTLED'}],observation:{chain,scope:'HEADERS_ONLY',head:block(9,now-16000)}})
 const transport=async(url,requests)=>{
  hits++
  assert.equal(url,require('../../balances/common').config[key].elysium)
  return requests.map(({id,method,params:[t]})=>{
   const height=({latest:80,safe:75,finalized:60})[t]||Number(t)
   const result=method==='eth_chainId'?q(chain):method==='eth_getTransactionReceipt'?{...receipt,transactionHash:hash}:
    {...block(height),transactions:[hash]}
   return {id,jsonrpc:'2.0',result}
  })
 }
 const run=reader(key,{request,transport,clock:()=>now})
 const r=await run()
 assert.equal(hits,2);assert.equal(r.provider,'direct')
 assert.equal(r.value.receipt.state,'FINALIZED')
 assert.equal(r.value.tx,hash);assert.equal(r.maySign,false)
 assert.equal(r.quorum,false);assert.equal(r.edge.reasons[0],'RPC_THROTTLED')
 assert.equal((await run()).value,null);assert.equal(hits,2)
})
test('V5 review refuses stale plans, uncertain sends, duplicate history, identical RPCs and missing budget',()=>{
 const {guard}=require('../v5/review.cjs'),p={planHash:id('v5')}
 const intent={reviewedPlan:p.planHash,uncertain:false,hashes:[],maxStepWei:'12'},read=()=>{}
 assert.equal(guard(p,intent,read),12n)
 for(const patch of [{reviewedPlan:id('v4')},{uncertain:true},{uncertain:undefined},{hashes:[tx,tx]},
  {hashes:[tx]},{hashes:[id('1'),'bad']},{maxStepWei:'1e8'},{maxStepWei:0}])
  assert.throws(()=>guard(p,{...intent,...patch},read,read))
 assert.equal(guard(p,{...intent,hashes:[tx]},read,()=>{}),12n)
})
test('V5 rejects stale compiler output, unknown source roots and wrong settings',()=>{
 const {provenance}=require('../v5/plan.cjs')
 const file='src/AtomicProofs.sol',keccak256=E.keccak256(require('node:fs').readFileSync(__dirname+'/../v5/'+file))
 const m={compiler:{version:'0.8.30+commit.73712a01'},settings:{evmVersion:'paris',viaIR:true,optimizer:{enabled:true,runs:200},
  metadata:{bytecodeHash:'none'},compilationTarget:{[file]:'AtomicProofs'}},sources:{[file]:{keccak256}}}
 provenance('AtomicProofs',m)
 assert.throws(()=>provenance('AtomicProofs',{...m,sources:{[file]:{keccak256:id('stale')}}}),/OUTDATED_ARTIFACT/)
 assert.throws(()=>provenance('AtomicProofs',{...m,sources:{...m.sources,'../escape.sol':{keccak256}}}),/WRONG_SOURCE/)
 assert.throws(()=>provenance('AtomicProofs',{...m,settings:{...m.settings,viaIR:false}}),/WRONG_BUILD/)
})
