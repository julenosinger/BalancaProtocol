'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const E=require('../../vault/node_modules/ethers'),{fixture}=require('./operation-fixture232.cjs')
const C=require('../v5/continuous235a.cjs'),Q=require('../v5/public235.cjs')
const O=require('../v5/operations232.cjs'),{messages}=require('../v5/typed.cjs')
const {journal}=require('../v5/challenge232.cjs')
const cp={height:10,hash:E.id('checkpoint')}
const schema=k=>fs.readFileSync(__dirname+'/../'+k+'.sql','utf8')
async function prepare(network,buy,options={}){
 const trader=E.Wallet.createRandom().address
 const x=await fixture({trader,network,buy,publicTrading:true,...options})
 const {p,s,db,d1,inputs,clock,wait}=x
 db.exec(schema('activation21/storage')+schema('v5/public235')+schema('v5/continuous235a'))
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM v5_grant').get().n,0)
 db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,?)').run(p.chain)
 const service=()=>C.desk(d1,p,cp,clock)
 const desk=service()
 await assert.rejects(desk.status(),/WRONG_RELEASE/)
 db.prepare('INSERT INTO v5_public_service VALUES(?,?,?,1,1,1)').run(p.planHash,p.chain,cp.hash)
 const h=await desk.status()
 const req={purpose:'SWAP_ATOMIC',trader,buy,size:'500000000000000',nonce:String(s.nonce),
  sequence:String(BigInt(s.sequence)+1n),revision:String(s.revision),publicGrant:h.id}
 const services=()=>Object.fromEntries(Object.keys(x.services).map(k=>[k,O.roleService({...inputs[k],publicDesk:service(),
  control:async()=>{throw Error('NO_ADMIN_PATH')}})]))
 const permit=(await desk.permit(req)).v
 const j=journal(d1,p,permit,clock)
 const args={plan:p,permit,readState:async()=>s,services:services(),save:j.save,clock,wait}
 return {...x,h,desk,trader,req,args,services,j}
}
for(const network of ['testnet','mainnet']){
 for(const buy of [true,false])test('235A '+network+' independent '+(buy?'buy':'sell')+' signs four live scopes without Treasury or Operator',async()=>{
  const x=await prepare(network,buy,{state:{sequence:777n,revision:4100n,nonce:38n,operator:E.ZeroAddress}})
  const {s,p,db,h,args,trader,desk,wait}=x
  assert.equal(h.continuous,true)
  assert.equal(h.expires,undefined)
  assert.equal(args.permit.end,undefined)
  assert.equal(db.prepare('SELECT count(*) AS n FROM v5_market_policy').get().n,0)
  const b=await O.aggregate(args)
  assert.equal(b.order.trader,trader)
  assert.equal(b.order.sequence,'778')
  assert.equal(b.method,'swapAtomic')
  assert.equal(b.writes,0)
  const typed=messages(p,b.order,b.pair,b.prices,s)
  for(const [i,k] of ['witness','reconciler','reporter','verifier'].entries()){
   const m=typed[k]
   assert.equal(E.verifyTypedData(m.domain,m.types,m.value,b.signatures[i]),p.roles[k])
  }
  await wait(400*86400000)
  assert.deepEqual(await desk.status(),h)
  assert(b.expires<x.clock())
  assert.equal((await desk.permit({...x.req,sequence:'300001',nonce:'42',trader:E.Wallet.createRandom().address,buy:!buy})).v.sequence,'300001')
  await assert.rejects(O.aggregate(args),/STALE/)
 })
 test('235A '+network+' only market swaps, immutable release and role domains',async()=>{
  const {desk,req,p,s,d1,clock,args}=await prepare(network,true)
  for(const edit of [{purpose:'RECONCILE_ATOMIC'},{purpose:'HEDGE_IOC'},{trader:E.ZeroAddress},{size:'0'},
   {size:String(BigInt(p.limits.maxSize)+1n)},{sequence:'0'},{nonce:'-1'},{buy:'true'},{publicGrant:E.ZeroHash}]){
   await assert.rejects(desk.permit({...req,...edit}),/SCOPE/)
  }
  for(const changes of [{planHash:E.id('other')},{chain:p.chain===99901?99801:99901}])
   await assert.rejects(C.desk(d1,{...p,...changes},cp,clock).status(),/WRONG_RELEASE/)
  await assert.rejects(C.desk(d1,p,{...cp,hash:E.id('fork')},clock).status(),/WRONG_RELEASE/)
  await assert.rejects(desk.manage('openPublic',{signature:'0x'}),/INVALID/)
  s.roleEpoch=s.epoch=2n
  await assert.rejects(O.aggregate(args),/SCOPE_CHANGED/)
 })
 test('235A '+network+' emergency stop and restart survive cold start and reject replay',async()=>{
  const x=await prepare(network,true),{db,p,desk,h,people,req,d1,clock,s}=x
  const sign=async(m,key=people.treasury)=>({signature:await key.signTypedData(m.domain,m.types,m.value)})
  const stop=Q.cancel(p,h),cmd=await sign(stop)
  await assert.rejects(desk.manage('closePublic',await sign(stop,people.witness)),/TREASURY/)
  const off=await desk.manage('closePublic',cmd)
  assert.equal(off.enabled,false)
  const cold=C.desk(d1,p,cp,clock)
  await assert.rejects(cold.permit(req),/STOPPED/)
  const restart=await sign(Q.restart(p,off))
  await assert.rejects(cold.manage('resumePublic',restart,async()=>({...s,verified:false})),/STATE_CHANGED/)
  const ready=await cold.manage('resumePublic',restart,async()=>s)
  assert(ready.enabled&&ready.id!==h.id)
  await assert.rejects(cold.permit(req),/SCOPE/)
  await assert.rejects(cold.manage('closePublic',cmd),/TREASURY/)
  db.exec('UPDATE release21 SET emergency_stop=1')
  await assert.rejects(desk.current(),/EMERGENCY_STOP/)
  db.exec('UPDATE release21 SET emergency_stop=0,generation=generation+1')
  assert.equal((await cold.status()).enabled,false)
 })
 test('235A '+network+' partial quorum recovery only for identical evidence',async()=>{
  const {args,j,s,services,db}=await prepare(network,true)
  const seal=args.services.verifier.seal
  args.services.verifier={...args.services.verifier,seal:async r=>{await seal(r);throw Error('LOST_REPLY')}}
  await assert.rejects(O.aggregate(args),/LOST_REPLY/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM v5_lease').get().n,4)
  const resume=await j.resume(s)
  const b=await O.aggregate({...args,resume,services:services()})
  assert.equal(b.signatures.length,4)
  const again=await O.aggregate({...args,resume,services:services()})
  assert.deepEqual(again.signatures,b.signatures)
  assert(!db.prepare('SELECT challenge FROM v5_round').get().challenge.includes(b.signatures[0]))
 })
 test('235A '+network+' atomic contention and dual-clock expiry',async()=>{
  const {desk,h,clock,wait}=await prepare(network,true)
  const start=clock(),reserve=(value,t=clock())=>desk.reserve('slot',h.id,E.id(value),{generation:h.serial,
   evidence:E.id('same'),deadline:clock()+10000,blockTime:t})
  const both=await Promise.all([reserve('one'),reserve('two')])
  assert.equal(both.filter(Boolean).length,1)
  await wait(10001)
  assert(!await reserve('three',start+10000))
  assert(await reserve('three'))
 })
}
test('235A safety interlock after observation blocks all signatures',async()=>{
 const {args,db}=await prepare('mainnet',true)
 args.save=async()=>db.exec('UPDATE release21 SET emergency_stop=1')
 await assert.rejects(O.aggregate(args),/EMERGENCY_STOP/)
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM v5_lease').get().n,0)
})
test('235A zero margin reduces risk only and pause is respected',async()=>{
 const x=await prepare('mainnet',false,{free:'0'})
 await assert.rejects(O.aggregate(x.args),/INSUFFICIENT_MARGIN/)
 const y=await prepare('mainnet',true,{free:'0'})
 assert.equal((await O.aggregate(y.args)).signatures.length,4)
 const z=await prepare('testnet',true,{state:{paused:true}})
 await assert.rejects(O.aggregate(z.args),/STATE_CHANGED/)
})
test('235A recover read failures without retrying a financial rejection',async()=>{
 const {requestProof}=require('../../vault/review235.cjs')
 const sig=new AbortController().signal
 for(const problem of ['network','RPC_KINETIQ_CALL_THROTTLED','HYPER_RPC_UNAVAILABLE','BUSY']){
  const calls=[]
  const result=await requestProof(false,'payload',sig,async(url,opts)=>{
   assert.equal(url,'/api/v5/quote')
   calls.push(opts.body)
   if(calls.length===1){
    if(problem==='network')throw new TypeError('unavailable')
    return Response.json({error:problem},{status:problem==='BUSY'?429:409})
   }
   return Response.json({fresh:true})
  },async()=>{})
  assert(result.fresh)
  assert.deepEqual(calls,['payload','payload'])
 }
})
test('235A standalone permit cannot enable a stopped continuous service',async()=>{
 const {quote}=await import('../../worker/v5quote232.mjs')
 const {p,h,trader,req}=await prepare('mainnet',true)
 const origin='https://preview.invalid'
 const data={chain:p.chain,planHash:p.planHash,trader,buy:true,size:req.size}
 const lease={...data,mode:'CONTINUOUS_PUBLIC',active:true,ready:true,grant:E.id('other'),marketPolicy:{...h,enabled:false}}
 const r=await quote(new Request(origin+'/api/v5/quote',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)}),
  {V5_MAINNET:{health:async()=>lease,quote:()=>assert.fail('No fallback permitted')}})
 assert.equal((await r.json()).error,'STOPPED')
})
test('235A authorized getters use one tagged multicall, other senders and simulations stay direct',async()=>{
 const {grouped,address}=require('../group.cjs')
 const p=require('../v5/runtime234.cjs').plans().testnet
 const trader=E.Wallet.createRandom().address
 const f=new E.Interface(['function nonces(address) view returns(uint256)','function available(address) view returns(uint128)'])
 const envelope=new E.Interface(['function aggregate((address target,bytes callData)[]) returns (uint256,bytes[])'])
 const jobs=[]
 const call=grouped(async(method,params)=>{
  jobs.push([method,...params])
  throw Error('STOP_HERE')
 },f,f,p,{trader,fields:f})
 const nonce=who=>({to:p.amm,data:f.encodeFunctionData('nonces',[who])})
 const reserve={to:p.amm,data:f.encodeFunctionData('available',[p.tokens[0]])}
 await Promise.all([nonce(trader),reserve,nonce(p.roles.treasury),{...reserve,from:trader}].map(q=>
  assert.rejects(call('eth_call',[q,'0x4']))))
 const batch=jobs.filter(([m,arg])=>m==='eth_call'&&arg.to===address)
 assert.equal(batch.length,1)
 const [list]=envelope.decodeFunctionData('aggregate',batch[0][1].data)
 assert.equal(list.length,4)
 assert.deepEqual(list.slice(0,2).map(x=>x.callData),[nonce(trader).data,reserve.data])
 assert.equal(jobs.filter(([m,x])=>m==='eth_call'&&x.to===p.amm).length,2)
})

test('235A Testnet primary serializes header reads on the single Kinetiq origin',async t=>{
 const M=require('../v5/manual234a.cjs'),C=require('../chain.cjs')
 const p=require('../v5/runtime234.cjs').plans().testnet
 const hits=[]
 t.mock.method(global,'fetch',async(url,{body})=>{
  assert.equal(url,p.rpc)
  hits.push(Date.now())
  const q=JSON.parse(body)
  return Response.json({id:q.id,jsonrpc:'2.0',result:'0x1'})
 })
 const a=M.direct(p,true,AbortSignal.timeout(6000))
 await a('eth_getBlockByNumber',['latest',false])
 await a('eth_getBlockByNumber',['finalized',false])
 assert.equal(hits.length,2)
 assert.ok(hits[1]-hits[0]>=C.rpcGap-5)
})

test('235A a verified pause can reject a public request early but never short-circuit an open market positively',async t=>{
 const M=require('../v5/manual234a.cjs'),S=require('../v5/state23.cjs')
 const p=require('../v5/runtime234.cjs').plans().testnet
 let paused=true
 t.mock.method(S,'state',async()=>({paused,verified:true,block:{number:'0xb',hash:E.id('current'),parentHash:E.id('previous')}}))
 t.mock.method(global,'fetch',async(_,{body})=>{
  const rows=JSON.parse(body)
  const respond=q=>({id:q.id,jsonrpc:'2.0',result:q.method==='eth_chainId'?E.toQuantity(p.chain):
   q.method==='eth_getBlockByNumber'?{number:'0xa',hash:E.id('fork')}:E.ZeroHash})
  return Response.json(Array.isArray(rows)?rows.map(respond):respond(rows))
 })
 await assert.rejects(M.state(p,cp,p.roles.treasury,true),/MARKET_PAUSED/)
 paused=false
 await assert.rejects(M.state(p,cp,p.roles.treasury,true),/GENESIS_REORG/)
})
