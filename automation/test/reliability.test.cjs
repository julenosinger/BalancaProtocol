'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {id,Wallet,ZeroAddress}=require('../../vault/node_modules/ethers')
const {pins,postRotation,vars,validate,release,nominated,reason}=require('../config.cjs')
const {authority,evaluate}=require('../preflight.cjs')
const {matches,checkIdentity}=require('../key-preflight.cjs')
const {create,measured,counters,retryAt}=require('../telemetry.cjs')
const C=require('../chain.cjs'),S=require('../machine.cjs')
const {finish,acquire,due}=require('../cycle.cjs')
const session=require('./local-session.cjs')
const P=require('../../vault/positions.cjs')
test('two different contract addresses are mandatory for both services and monitor',()=>{
 assert.equal(pins.amm,'0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8')
 assert.equal(pins.mandate,'0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC')
 assert.notEqual(pins.code.amm,pins.code.mandate)
 for(const v of [{AMM_ADDRESS:pins.mandate},{HEDGE_MANDATE_ADDRESS:pins.amm}])assert.throws(()=>validate({...vars,...v}))
})
test('the prepared zero-operator profile is not an automatic change to live authority',()=>{
 assert.equal(postRotation.operator,ZeroAddress)
 assert.equal(postRotation.witness,nominated)
 assert.notEqual(pins.operator,ZeroAddress)
 const g={...pins,epoch:1n,roleEpoch:1n,unit:10n**18n,hedgeMandate:pins.mandate,vault:pins.amm,
  marketId:pins.market,paused:true,MAX_AGE:300n,riskConfigured:true}
 C.verify(g)
 assert.equal(authority(g).witnessAuthorized,false)
 assert.equal(authority(g).reconcilerAuthorized,true)
 const next={...g,...postRotation}
 assert.throws(()=>C.verify(next),/WRONG_ROLE/)
 C.verify(next,postRotation)
 assert.equal(authority(next).witnessAuthorized,true)
 assert.equal(authority(next).operatorRevoked,true)
 assert.equal(authority(next).maySign,false)
})
test('key derivation, chain authorization and permission to sign are separate checks',async()=>{
 const key=Wallet.createRandom()
 const intended={...postRotation,witness:key.address}
 assert.throws(()=>checkIdentity('witness',key.privateKey,pins,intended),/GUARDIAN/)
 assert.equal(checkIdentity('witness',key.privateKey,intended,intended),key.address)
 assert.equal(matches({...vars,WITNESS_PRIVATE_KEY:key.privateKey},'witness'),false)
 assert.equal(matches({...vars,WITNESS_PRIVATE_KEY:'0x'+'0'.repeat(64)},'witness'),false)
 const roleWorker=role=>({identityMatch:async()=>({role,matched:true,maySign:false})})
 const ok=await evaluate({WITNESS:roleWorker('witness'),RECONCILER:roleWorker('reconciler')},async()=>{})
 assert.deepEqual(ok,{release,witness:true,reconciler:true,maySign:false})
 assert(!authority(pins).witnessAuthorized)
})
test('a swapped binding, sign permission or secret echo is rejected',async()=>{
 for(const v of [{role:'reconciler'},{maySign:true},{secret:'unexpected'},{matched:'true'}]){
  const env={WITNESS:{identityMatch:async()=>({role:'witness',matched:true,maySign:false,...v})}}
  await assert.rejects(evaluate(env,async()=>{}),/INVALID_IDENTITY_RESPONSE/)
 }
})
test('identity audit cannot continue across emergency stop',async()=>{
 let calls=0
 await assert.rejects(evaluate({WITNESS:{identityMatch:async()=>{calls++;return {role:'witness',matched:true,maySign:false}}}},
  async()=>{if(calls)throw Error('EMERGENCY_STOP')}),/EMERGENCY_STOP/)
 assert.equal(calls,1)
})
test('HTTP 429 honors Retry-After on the transport and across a DO restart',async()=>{
 const t=create(),url=C.network.rpcURL
 let clock=5000,count=0
 const send=measured(async()=>{if(!count++)throw {status:429,retryAfter:'620'};return {}},t,C.network,()=>clock)
 await assert.rejects(send(url,{}))
 clock+=1000;await assert.rejects(send(url,{}))
 assert.equal(count,1)
 assert.equal(t.elysium.http429,1)
 assert.equal(retryAt(new Date(625000).toUTCString(),5000),625000)
 let state
 const kv={get:()=>structuredClone(state),put:(_,s)=>{state=structuredClone(s)}}
 const ticket=acquire(kv,1,5000)
 finish(kv,ticket,{status:'ERROR',reason:'SOURCE_OR_VALIDATION_FAILED',policyRpc:t},clock)
 assert.equal(due(state),625000)
 assert.equal(acquire(kv,4,624999),null)
 clock=625000
 const retry=acquire(kv,30,clock)
 await send(url,{})
 finish(kv,retry,{status:'SIMULATED',decision:{nextSeconds:120}},clock+1000)
 assert.equal(state.breaker,'CLOSED')
 assert.equal(count,2)
})
test('telemetry never stores RPC payloads, error strings or arbitrary service fields',async()=>{
 const t=create(),sentinel='never-leave-the-worker'
 const send=measured(async()=>[{error:{code:-32017,message:sentinel}},{result:sentinel}],t,C.network)
 await send(C.network.rpcURL,[{id:1},{id:2}])
 t.elysium.secret=sentinel
 assert.equal(t.elysium.rpc32017,1)
 assert.equal(t.elysium.operations,2)
 assert(!JSON.stringify(counters(t)).includes(sentinel))
 assert.equal(t.hyper.operations,0)
})
test('a throttled HyperEVM call does not produce a fake margin or consume the Elysium cooldown',async()=>{
 const t=create()
 const send=measured(async url=>{if(url===C.hyper.rpcURL)throw {status:503,retryAfter:'90'};return 'ok'},t,C.network)
 await assert.rejects(send(C.hyper.rpcURL,{}))
 assert.equal(t.hyper.unavailable,1)
 assert.equal(await send(C.network.rpcURL,{}),'ok')
 assert.equal(t.elysium.retryAt,0)
})
test('timestamps have a strict 15 second transport limit even in a 300 second contract window',()=>{
 assert(P.fresh(10000,24999));assert(!P.fresh(10000,25000))
 assert(!P.fresh(11501,10000))
 assert.equal(reason(Error('Missing or stale account')),'INFO_INVALID_OR_STALE')
 assert.equal(reason(Error('Reorganized or stale HyperEVM observation')),'L1_REORG_OR_STALE')
})
test('latency, confirmations and margin are not inferred from a successful send',()=>{
 const g={first:{observedAt:100n},paused:true}
 const options={collection:8,rpc:22,inclusion:6,confirmations:66,need:true,session:true,gasReady:true}
 const a=S.schedule(g,260,options)
 assert(a.renewal&&a.remaining===140&&a.one===107)
 assert(!S.schedule(g,293,options).renewal)
 assert(!S.schedule(g,220,{...options,rpc:70}).renewal)
})
test('per-role count survives finalization without borrowing another service quota',()=>{
 const s=session.open(':memory:')
 const add=(role,seq)=>session.reserve(s,role,seq,{nonce:BigInt(seq),calldataHash:id('sim')},1,300,1n,5n,1)
 add('witness',1)
 s.db.exec('UPDATE attempts SET final=1')
 assert.throws(()=>add('witness',2),/ROLE_CAP/)
 add('reconciler',1)
 assert.equal(s.pending().role,'reconciler')
 s.db.close()
})

test('partial JSON-RPC throttling increases spacing before another Elysium request',async()=>{
 let time=1000
 const stats=create(),seen=[],signal=new AbortController().signal
 const tx=C.paced(measured(async()=>{
  seen.push(time)
  return seen.length===1?[{error:{code:-32017}},{result:'ok'}]:[{result:'ok'}]
 },stats,C.network,()=>time),signal,()=>time,async ms=>{time+=ms},stats.elysium)
 await tx(C.network.rpcURL,[{},{}],signal)
 await tx(C.network.rpcURL,{},signal)
 assert.equal(seen[1]-seen[0],1250)
 assert.equal(stats.elysium.rpc32017,1)
})
test('an exhausted 429 remains classified after transport wrapping',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:429,headers:{'Retry-After':'90'}}))
 const c=C.clients(AbortSignal.timeout(1000))
 await assert.rejects(c.direct('eth_chainId'),e=>reason(e)==='RPC_THROTTLED')
 assert.equal(c.stats.elysium.http429,1)
 assert(c.stats.elysium.retryAt>Date.now()+88000)
})

test('RPC grouping is capped before dispatch, with overlap deduplicated',async()=>{
 let active=0,max=0,calls=0
 const r=C.bounded(async(_,args)=>{
  calls++;active++;max=Math.max(max,active)
  await new Promise(resolve=>setImmediate(resolve));active--
  return {value:args[0]}
 },new AbortController().signal)
 const rows=await Promise.all([0,1,2,3,4,5,0,3,6,7].map(x=>r('eth_getCode',[x])))
 assert.equal(calls,8);assert.equal(max,3)
 assert.deepEqual(rows.map(x=>x.value),[0,1,2,3,4,5,0,3,6,7])
 assert.notEqual(rows[0],rows[6])
})
test('mixed rate errors have one delay per envelope and reset on a clean response',async()=>{
 let time=0
 const starts=[],signal=new AbortController().signal,t=create()
 const send=C.paced(measured(async()=>{
  starts.push(time)
  return starts.length<3?Array(3).fill({error:{code:-32017}}):[{result:'ok'}]
 },t,C.network,()=>time),signal,()=>time,async ms=>{time+=ms},t.elysium)
 for(let i=0;i<4;i++)await send(C.network.rpcURL,[{},{},{}],signal)
 assert.deepEqual(starts,[0,1250,3750,4800])
 assert.equal(t.elysium.rpc32017,6)
})
