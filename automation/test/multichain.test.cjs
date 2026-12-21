'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {context,head,monitor,inventory}=require('../fleet.cjs')
const {profiles,profile}=require('../networks.cjs')
const {pins,nominated}=require('../config.cjs')
const {watcher}=require('../watch.cjs')
const {alchemy,audit}=require('../audit/rpc.cjs')
const {id,ZeroHash,ZeroAddress}=require('../../vault/node_modules/ethers')
const C=require('../chain.cjs'),W=require('../policy.cjs')
const keys={testnet:99801,mainnet:99901,'hyperevm-testnet':998,'hyperevm-mainnet':999,'arc-testnet':5042002,'arc-mainnet':5042}
const block=()=>({number:'0x2',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash:id('head')})
const sample=key=>({key,namespace:context(key).namespace,network:{block:block()},writes:0,signing:false})
for(const [key,n] of Object.entries(keys)){
 test('network selector and endpoint identity '+key,async()=>{
  const {c,deployment,scope}=context(key)
  assert.equal(c.chain,n)
  assert.equal(c.env,scope.network.env)
  assert.equal(deployment!==null,key==='testnet')
  assert.equal(c.domain,c.family==='Arc'?26:c.family==='HyperEVM'?19:null)
  const rpc=chain=>async m=>m==='eth_chainId'?'0x'+chain.toString(16):block()
  await head(rpc(n),c)
  await assert.rejects(head(rpc(n===99801?99901:99801),c),/WRONG_CHAIN/)
 })
}
test('isolated namespaces and no implicit deployment from a selector or URL',()=>{
 assert.equal(new Set(Object.keys(keys).map(k=>context(k).namespace)).size,6)
 for(const key of ['simulation','https://localhost','__proto__','Testnet'])assert.throws(()=>context(key))
 assert.equal(profiles.mainnet.deployment,null)
 assert.throws(()=>profile({...pins,chain:99901,hyper:999}),/CROSS_ENVIRONMENT/)
 assert.throws(()=>profile({...pins,hyper:999}),/WRONG_CHAIN/)
})
function mainProfile(){
 const p={chain:99901,hyper:999,market:id('local-market'),operator:ZeroAddress}
 for(const k of ['amm','mandate','base','usd','account','witness','reconciler','guardian','treasury','reporter','verifier','recoveryAdmin'])p[k]='0x'+id(k).slice(-40)
 return p
}
test('mainnet rejects reuse of testnet signer identities and market',()=>{
 const p=mainProfile()
 assert.equal(profile(p),profiles.mainnet)
 for(const k of ['treasury','witness','market','account','reconciler','guardian','operator','amm','mandate'])
  assert.throws(()=>profile({...p,[k]:pins[k]}),/CROSS_ENVIRONMENT/)
 assert.throws(()=>profile({...p,witness:nominated}),/CROSS_ENVIRONMENT/)
})
for(const p of [pins,mainProfile()]){
 test('independent HYPE observation domain '+p.chain,()=>{
  const x={user:p.account,id:p.hyper,index:p.hyper===998?135:159,coin:'HYPE',time:Date.now(),position:0n,free:0n}
  const info={...x,source:'Hyperliquid Info',responseHash:id('info')}
  const l1={...x,source:'HyperEVM L1Read',height:'0xa',hash:id('native')}
  assert.equal(W.compare(info,l1,p),0n)
  for(const change of [{index:x.index===135?159:135},{id:x.id===998?999:998},{position:10n**16n},{free:1n},{time:x.time-15001}])
   assert.throws(()=>W.compare(info,{...l1,...change},p))
 })
 test('isolated Alchemy origin and API key '+p.chain,async()=>{
  const env=p.chain===99801?'testnet':'mainnet'
  let called
  const call=alchemy('synthetic',AbortSignal.timeout(3000),async(url,o)=>{
   called=url
   return Response.json({jsonrpc:'2.0',id:JSON.parse(o.body).id,result:'0x'+p.chain.toString(16)})
  },env)
  await call('eth_chainId')
  assert.equal(called,profiles[env].alchemy+'/v2/synthetic')
  assert.notEqual(profiles.testnet.alchemy,profiles.mainnet.alchemy)
 })
}
test('mainnet admission compares token code without inventing a V4',async()=>{
 const b=block()
 const provider=(code='0x6000')=>async(m,[x]=[])=>{
  switch(m){
   case 'eth_chainId':return '0x'+(99901).toString(16)
   case 'eth_getBlockByNumber':return b
   case 'eth_getCode':return code
   case 'eth_call':return '0x'+(x.to===context('mainnet').c.usdc?'06':'12').padStart(64,'0')
   default:assert.fail(m)
  }
 }
 const a=await audit(provider(),provider(),'mainnet')
 assert.equal(a.scope,'TOKENS_ONLY')
 assert.equal(a.paused,null)
 await assert.rejects(audit(provider(),provider('0x6020'),'mainnet'),/STATE_MISMATCH/)
})
test('discard late result across A B A and after stop',async()=>{
 let done
 const m=monitor(key=>new Promise(resolve=>{done=()=>resolve(sample(key))}))
 const old=m.select('testnet'),first=done
 const middle=m.select('mainnet'),second=done
 const last=m.select('testnet')
 first();second();done()
 await Promise.all([assert.rejects(old,/OBSOLETE/),assert.rejects(middle,/OBSOLETE/),last])
 const stopped=m.select('mainnet')
 m.stop();done()
 await assert.rejects(stopped,/OBSOLETE/)
})
const kv=()=>{const m=new Map();return {get:k=>m.get(k),put:(k,v)=>m.set(k,v)}}
test('independent emergency stops, cooldowns, half-open retry after restart and duplicate alarms',async()=>{
 const db=kv()
 let now=Date.now(),calls=0
 const make=key=>watcher(db,key,async name=>{
  if(name==='testnet'&&!calls++)throw Object.assign(Error(),{status:429})
  return sample(name)
 },()=>now)
 const t=make('testnet'),m=make('mainnet')
 await assert.rejects(t.tick(),/EMERGENCY_STOP/)
 t.start();m.start()
 const [bad,again,good]=await Promise.all([t.tick(),t.tick(),m.tick()])
 assert.equal(bad.breaker,'OPEN')
 assert.equal(again.status,'DEFERRED')
 assert.equal(good.breaker,'CLOSED')
 m.stop()
 const restarted=make('testnet')
 assert.equal((await restarted.tick()).status,'DEFERRED')
 now=bad.next+1
 assert.equal((await restarted.tick()).breaker,'CLOSED')
 await assert.rejects(make('mainnet').tick(),/EMERGENCY_STOP/)
 assert.equal(JSON.parse(restarted.last().details).maySign,false)
})
test('inflight stop discards an old generation and prevents publication',async()=>{
 let finish
 const watch=watcher(kv(),'mainnet',key=>new Promise(resolve=>{finish=()=>resolve(sample(key))}))
 watch.start()
 const task=watch.tick()
 watch.stop();watch.start();finish()
 await assert.rejects(task,/EMERGENCY_STOP/)
 assert.equal(watch.last(),undefined)
})
test('inventory excludes donations, fees, hedge allocations and stale credit',async()=>{
 const g={block:block(),first:{evidence:ZeroHash},active:ZeroHash,pending:0n,paused:true,marginFresh:false,positionFresh:false,positionAt:0n,marginDeficit:true}
 const rpc=balance=>async(m,[arg])=>{
  if(m==='eth_getBlockByNumber')return g.block
  if(arg.to!==pins.amm)return '0x'+balance.toString(16).padStart(64,'0')
  const fn=C.a.getFunction(arg.data.slice(0,10)).name
  return C.a.encodeFunctionResult(fn,fn==='ledger'?[10n,2n,arg.data.endsWith(pins.usd.slice(2).toLowerCase())?3n:0n,1n]:[fn==='target'?11n:-1n])
 }
 const state=await inventory(rpc(20n),g,pins)
 assert.equal(state.rows[1].available,5n)
 assert.equal(state.inventoryDeviation,-1n)
 assert.equal(state.attestedPosition,null)
 assert.equal(state.tradeAuthorized,false)
 await assert.rejects(inventory(rpc(10n),g,pins),/RESERVE_MISMATCH/)
})
const {simulate}=require('../allocation.cjs')
function scenario(env){
 const Q=10n**18n,mode='simulation',lot={env,mode,owner:'protocol',locked:0n}
 return {env,mode,lots:[{...lot,id:'a',chain:'Elysium',asset:'WHYPE',amount:Q},
  {...lot,id:'b',chain:'Arc',asset:'USDC',amount:20000000n,locked:2000000n}],
  position:0n,margin:0n,equity:500n*Q,target:0n,minimumFree:10n*Q,paused:false,
  market:{env,mode,price:100n*Q,oracle:100n*Q,lot:Q/100n,vol:5n,spread:2n,impactBps:2n,
   funding:0n,depth:30n*Q,index:profiles[env].index},
  policy:{ratio:5000n,style:'Full',frequency:0n,elapsed:1n,maxBps:30n,marginLimit:8500n,
   volLimit:100n,maxBasis:50n,budget:15n,maxSize:Q,orders:[]}}
}
for(const key of Object.keys(keys)){
 test('hedge proposal, locked liquidity, collateral routing and isolation '+key,()=>{
  const {c}=context(key),s=scenario(c.env)
  const r=simulate(key,s)
  assert.equal(r.proposal.order,-(10n**18n))
  const {quantities:q}=r
  assert.deepEqual([q.observed,q.desired,q.proposed,q.executable,q.sent,q.filled,q.residual],
   [0n,-(10n**18n),-(10n**18n),-(10n**18n),0n,0n,10n**18n])
  const over=simulate(key,{...s,position:-2n*10n**18n}).quantities
  assert.equal(over.overhedged,true)
  assert.equal(over.residual,-(10n**18n))
  assert.equal(over.filled,0n)
  assert(over.proposed>0n)
  assert.equal(r.writes,0)
  assert.equal(r.account.capital.Arc,18000000n)
  const gap=simulate(key,{...s,equity:0n})
  assert.equal(gap.topUpUSDC,10000000n)
  assert.equal(gap.routes.find(x=>x.eligible).source,'Arc')
  assert.equal(gap.proposal,null)
  assert.equal(simulate(key,{...s,paused:true}).proposal,null)
  for(const change of [{owner:'personal'},{mode:'live'},{inTransit:true},{env:'foreign'}])
   assert.throws(()=>simulate(key,{...s,lots:[{...s.lots[0],...change}]}))
  assert.throws(()=>simulate(key,{...s,market:{...s.market,oracle:1n}}))
 })
}
test('direct transport rejects cross-environment URLs, writes and unconfigured dedicated account',async()=>{
 const signal=AbortSignal.timeout(100)
 await assert.rejects(C.send(C.network.rpcURL,{method:'eth_chainId'},signal,25,'mainnet'),/ENDPOINT_DENIED/)
 await assert.rejects(C.send(profiles.mainnet.network.infoURL,{type:'openOrders',user:pins.account},signal,25,'mainnet'),/INFO_DENIED/)
 for(const scope of Object.values(profiles)){
  await assert.rejects(C.send(scope.network.rpcURL,[{method:'eth_chainId'},{method:'eth_sendRawTransaction'}],signal,25,scope.network.env),/RPC_DENIED/)
 }
})
for(const key of ['testnet','mainnet']){
 test('hypothetical fills, depth and risk decisions '+key,()=>{
  const Q=10n**18n,s=scenario(key),{stress}=require('../allocation.cjs')
  const run=n=>stress(key,s,n)
  assert.equal(run(Q).residual,0n)
  assert.equal(run(Q/2n).residual,Q/2n)
  assert(run(Q/2n).needsReconciliation)
  assert.throws(()=>run(1n),/INVALID_FILL_SCENARIO/)
  assert.throws(()=>run(Q+Q/10n),/INVALID_FILL_SCENARIO/)
  s.policy.style='Partial'
  assert.equal(run(Q/2n).signed,-Q/2n)
  s.policy.style='Full';s.position=-2n*Q
  assert.equal(run(Q).signed,Q)
  s.position=0n;s.market.depth=Q/10n
  assert.equal(run(Q/10n).residual,9n*Q/10n)
  s.market.funding=-50n;s.policy.style='Cost-Optimized'
  assert(simulate(key,s).explanation.reasons.includes('Cost ceiling'))
  s.market.oracle=80n*Q
  assert.throws(()=>run(0n))
  s.market.oracle=s.market.price;s.lots[0].amount=0n
  assert.equal(run(0n).residual,0n)
  s.equity=1n
  assert.equal(simulate(key,s).proposal,null)
 })
}
