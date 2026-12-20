'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {pins:p,vars}=require('../config.cjs')
const {ZeroHash,id,ZeroAddress}=require('../../vault/node_modules/ethers')
const C=require('../chain.cjs'),W=require('../policy.cjs'),{inspect}=require('../receipts.cjs')
const P=require('../../vault/positions.cjs')
const now=()=>BigInt(Math.floor(Date.now()/1000))
const state=()=>({...p,epoch:1n,roleEpoch:1n,unit:10n**18n,hedgeMandate:p.mandate,vault:p.amm,marketId:p.market,paused:true,
 MAX_AGE:300n,riskConfigured:true,first:{evidence:ZeroHash},sequence:1n,active:ZeroHash,pending:0n,
 lastObservation:now()-600n,positionAt:now()-650n,marginAt:now()-650n,position:0n,margin:0n,marginFresh:false,positionFresh:false})
function samples(position=0n,free=0n){
 const item={id:998,index:135,user:p.account,coin:'HYPE',time:Date.now()-1000,position,free}
 return [{...item,source:'Hyperliquid Info',responseHash:id('info')},{...item,source:'HyperEVM L1Read',hash:id('l1'),height:'0x1'}]
}
function pending(size=0n){
 const g=state();g.lastObservation=now()-40n
 g.first={evidence:id('witness'),market:p.market,user:p.account,next:2n,size,freeMargin:12000000n,observedAt:g.lastObservation}
 return g
}
for(const [field,bad] of Object.entries({hedgeMandate:ZeroAddress,vault:ZeroAddress,marketId:ZeroHash,guardian:p.treasury,account:p.operator,
 operator:p.account,reconciler:p.witness,reporter:p.verifier,verifier:p.treasury,witness:p.reconciler,base:p.usd,usd:p.base,
 minMargin:9999999n,unit:10n**6n,paused:false,MAX_AGE:301n,riskConfigured:false,epoch:2n})){
 test('pinned snapshot rejects changed '+field,()=>assert.throws(()=>C.verify({...state(),[field]:bad})))
}
test('wrong Elysium chain or stale head fails closed',async()=>{
 const block={hash:id('block'),number:'0x12',timestamp:'0x1'}
 for(const chain of [99901,998,999,1,99801])await assert.rejects(C.head(async m=>m==='eth_chainId'?'0x'+chain.toString(16):block))
})
test('a second source is mandatory and the HYPE instrument is pinned',()=>{
 const [info,l1]=samples()
 assert.throws(()=>W.compare(info,info))
 for(const b of [{hash:ZeroHash},{index:159},{id:999},{user:p.treasury},{coin:'ETH'},{time:Date.now()-16000},
  {position:10n**16n},{free:1n},{height:'0x0'},{free:-1n}])assert.throws(()=>W.compare(info,{...l1,...b}))
})
test('outstanding orders and failed Info do not turn into zero',async()=>{
 await assert.rejects(P.capture(C.network,async(_,q)=>q.type==='openOrders'?[{oid:1}]:{},p.account),/outstanding/)
 await assert.rejects(P.capture(C.network,async()=>{throw Error('offline')},p.account),/offline/)
})
for(const size of [0n,-(10n**16n),3n*10n**16n]){
 test('absolute position and two fixed selectors '+size,()=>{
  const g=state(),pair=samples(size,0n)
  C.verify(g)
  const x=W.build('witness',g,...pair)
  assert.equal(x.selector,'0xa68bc61c');assert.equal(x.tx.to,p.mandate);assert.equal(x.tx.value,'0x0')
  const prior=pending(size),y=W.build('reconciler',prior,...pair)
  assert.equal(y.selector,'0x6739b8c6');assert.equal(y.proof.first,prior.first.evidence)
  assert.equal(y.proof.free,0n);assert.equal(y.proof.source.position,size)
  assert.throws(()=>W.build('witness',prior,...pair))
  assert.throws(()=>W.build('reconciler',g,...pair))
 })
}
test('timestamps remain source-derived and the first window is inclusive',()=>{
 const g=pending(),expiry=(Number(g.first.observedAt)+300)*1000
 assert.equal(C.plan(g,expiry+999).action,'reconciler')
 assert.equal(C.plan(g,expiry+1000).action,'witness')
 const [info,l1]=samples()
 const y=W.build('reconciler',g,info,l1)
 assert.equal(C.h.decodeFunctionData(y.method,y.tx.data)[1].observedAt,BigInt(Math.floor(l1.time/1000)))
 g.lastObservation=g.first.observedAt=BigInt(Math.floor(l1.time/1000))
 assert.throws(()=>W.build('reconciler',g,info,l1),/WITNESS_MISMATCH/)
})
test('invalid pending witness or partial orders quarantine the cycle',()=>{
 for(const invalid of [{user:p.guardian},{next:3n},{market:ZeroHash},{observedAt:now()+1n}]){
  const g=pending();Object.assign(g.first,invalid);assert.throws(()=>C.plan(g))
 }
 for(const row of [{active:id('IOC')},{pending:1n},{pending:-1n}])assert.throws(()=>C.plan({...state(),...row}),/ORDER_UNSETTLED/)
})
test('adaptive monitor never requests protective renewal when paused',()=>{
 const g={...state(),positionAt:now()-100n,positionFresh:true,marginFresh:true}
 const d=C.plan(g)
 assert.equal(d.renewal,false);assert.equal(d.action,'observe')
 assert.equal(d.nextSeconds,120)
 assert.equal(C.plan(pending()).nextSeconds,30)
})
test('gas, operational ceiling and pending nonce guards',()=>{
 assert.throws(()=>W.budget(100n,2n,199n,1n,1n),/INSUFFICIENT/)
 assert.throws(()=>W.budget(500001n,1n,999999n,1n,1n),/GAS_LIMIT/)
 assert.throws(()=>W.budget(1n,1n,1n,3n,4n),/NONCE_BUSY/)
 assert.equal(p.writesPerDay,0)
})
test('arbitrary signing, role substitution and extra service arguments fail before network',async()=>{
 const good={role:'witness',fingerprint:id('audit')}
 for(const task of [{...good,to:p.mandate,data:'0x00',value:0},{...good,role:'reconciler'},{...good,key:'sensitive'},null]){
  assert.deepEqual(await W.review(vars,'witness',task),{ok:false,error:'DENIED_TASK'})
 }
 assert.equal((await W.review({...vars,DRY_RUN:'false'},'witness',good)).error,'INVALID_ENVIRONMENT')
 assert.equal((await W.review({...vars,WITNESS_PRIVATE_KEY:'sensitive'},'witness',good)).error,'UNEXPECTED_SECRET')
})
test('canonical block mismatch, reorg and missing receipt',async()=>{
 await assert.rejects(C.canonical(async()=>({hash:id('fork')}),{number:'0x1',hash:id('a')}),/REORG/)
 const o={role:'witness',tx:id('fixture')}
 const call=async m=>m==='eth_chainId'?'0x185d9':null
 assert.equal((await inspect(call,o)).finality,'UNCERTAIN')
})
test('reverted receipt cannot imply a confirmed position',async()=>{
 const tx=id('fixture'),blockHash=id('block'),blockNumber='0x1'
 const request=W.build('witness',state(),...samples()).tx
 const t={...request,hash:tx,input:request.data,blockHash,blockNumber}
 const r={...t,status:'0x0',transactionHash:tx}
 const map={eth_chainId:'0x185d9',eth_getTransactionReceipt:r,eth_getTransactionByHash:t,eth_getBlockByNumber:{hash:blockHash,number:blockNumber,transactions:[tx]}}
 const call=async m=>map[m]
 assert.equal((await inspect(call,{role:'witness',tx})).finality,'REVERTED')
 r.status='0x1';r.logs=[]
 await assert.rejects(inspect(call,{role:'witness',tx}),/EVENT_MISSING/)
})
test('no signing transport and no private identity verifier outside private workers',()=>{
 const fs=require('node:fs'),path=require('node:path')
 for(const f of ['chain.cjs','cycle.cjs','runtime.mjs','policy.cjs','private.mjs','receipts.cjs','status.mjs']){
  const source=fs.readFileSync(path.join(__dirname,'..',f),'utf8')
  assert.doesNotMatch(source,/eth_send|eth_sign|new Wallet|\.signTransaction|process\.env|\.PRIVATE_KEY/)
  if(f!=='private.mjs')assert.doesNotMatch(source,/key-preflight|secretFor/)
 }
})
test('Worker fetch rejects redirection without following the Location header',async t=>{
 let n=0
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  n++
  assert.equal(options.redirect,'manual')
  assert.equal(url,C.network.rpcURL)
  return new Response(null,{status:307,headers:{Location:'https://invalid.example/'}})
 })
 await assert.rejects(C.send(C.network.rpcURL,{method:'eth_chainId'},new AbortController().signal),/REDIRECT_DENIED/)
 assert.equal(n,1)
})
test('paused polling leaves time to detect a manual first inside MAX_AGE',()=>{
 const d=C.plan(state())
 assert.equal(d.renewal,false)
 assert.equal(d.nextSeconds,120)
})
