'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {setup,fixture}=require('./operation-fixture232.cjs'),Op=require('../v5/operator232.cjs')
const size='10000000000000000',qty=BigInt(size)
async function operator(key='mainnet'){
 const {p,people}=setup(key)
 const trader=p.roles.operator
 const x=await fixture({p,people,trader,policy:{purpose:'HEDGE_IOC',size,max_in:'30000000000000',min_out:'64900000000000000000',sequence:'1'}})
 const b=x.s.block
 Object.assign(x.s,{economicExposure:qty,operator:trader,expiry:Math.floor(x.clock()/1000)+80,maxOrder:size,
  nativeAligned:true,marginFresh:true,marginDeficit:false,positionAt:+b.timestamp})
 const {ownRead,readState,wallet,store}=x.inputs.operator
 const control={...store,get:async()=>x.controls.operator}
 const read=async(k,[tag])=>({
  eth_getTransactionCount:'0x0',eth_getBalance:'0x100000000000000',eth_chainId:E.toQuantity(p.chain),eth_call:'0x',
  eth_estimateGas:'0x20000',eth_gasPrice:'0x5f5e100',
  eth_getBlockByNumber:tag===x.g.finalized_number?{number:tag,hash:x.g.finalized_hash}:b
 })[k]
 const sends=[],orders=[]
 const exchange={ready:async()=>true,submitIOC:async msg=>orders.push(msg)}
 const args={plan:p,db:x.d1,read,ownRead,readState,control,wallet,clock:x.clock,mode:'authorized',gasCap:300000,
  send:async raw=>{sends.push(E.Transaction.from(raw).hash);throw Error('reply lost')},exchange}
 return {...x,args,sends,orders}
}
for(const key of ['testnet','mainnet']){
 test('232 '+key+' proposal recovery never equates pending to executed',async()=>{
  const x=await operator(key)
  const dry=await Op.execute({...x.args,mode:'dry'})
  assert.equal(dry.phase,'DRY_RUN')
  assert.equal(x.sends.length,0)
  const r=await Op.execute(x.args)
  assert.equal(r.phase,'UNCERTAIN')
  const repeat=await Op.execute(x.args)
  assert.equal(repeat.hash,x.sends[0]);assert.equal(x.sends.length,1)
  assert.equal(x.orders.length,0)
  assert.equal(x.s.position,0)
 })
 test('232 '+key+' confirmed proposal triggers one IOC, reconciles partial fill through independent observations',async()=>{
  const x=await operator(key)
  const z=Op.order(x.p,x.v,x.s,(await x.args.ownRead()).t,x.clock())
  const {hash}=await Op.execute(x.args)
  const h={...x.s.block,transactions:[hash]}
  const i=new E.Interface(['event Proposed(bytes32 indexed id,uint256 revision,int256 size)'])
  const log={...i.encodeEventLog('Proposed',[z.id,5,-qty]),address:x.p.mandate,blockHash:h.hash,transactionHash:hash}
  const receipt={from:x.p.roles.operator,to:x.p.mandate,logs:[log],transactionHash:hash,blockHash:h.hash,
   blockNumber:h.number,transactionIndex:'0x0',status:'0x1'}
  const obs={tx:hash,chainId:E.toQuantity(x.p.chain),latest:h,block:h,finalized:h,safe:h,receipt}
  const views=async()=>['providerA','providerB'].map(provider=>({...obs,provider}))
  Object.assign(x.s,{revision:6,active:z.id,pending:-qty})
  await assert.rejects(Op.afterProposal({...x.args,views:async()=>[{...obs,provider:'A'},{...obs,provider:'A'}]}),/FINALITY/)
  await Op.afterProposal({...x.args,views})
  await assert.rejects(Op.afterProposal({...x.args,views}),/RECOVER/)
  assert.equal(x.orders.length,1)
  const fill={account:x.p.roles.account,chain:x.p.source.chain,asset:x.p.source.asset,tradeId:'1',cloid:z.id.slice(0,34),size:String(-qty/2n)}
  const {t}=await x.args.ownRead()
  const fills=[fill]
  assert.throws(()=>Op.bookFills(x.p,z,fills,t.account,t.external),/POSITION/)
  assert.throws(()=>Op.bookFills(x.p,z,[fill,fill],t.account,t.external),/FILL/)
  t.external.position=t.account.position=fill.size
  t.external.time=t.account.time=x.clock()
  x.args.exchange.lookupIOC=async()=>({confirmed:true,id:z.id,fills,asOf:x.clock()})
  x.controls.operator.emergency_stop=1
  await x.wait(500000)
  t.external.time=t.account.time=x.clock()
  const recovered=await Op.recoverPending({...x.args,canonical:async()=>true,ownRead:async()=>({t})})
  assert.equal(recovered.phase,'PARTIAL')
  assert.equal(recovered.exposure,qty/2n)
  assert.equal(recovered.requiresSettlement,true)
 })
}
test('232 operator rejects revoked roles, missing executor, insufficient margin, excess gas and stale evidence',async()=>{
 for(const change of [
  x=>x.s.operator=E.ZeroAddress,x=>x.s.marginFresh=false,x=>x.args.exchange=null,x=>x.args.gasCap=1,
  x=>x.controls.operator.emergency_stop=1,x=>x.s.economicExposure=0n,x=>x.s.maxOrder=qty-1n,x=>x.wait(20000)
 ]){
  const x=await operator()
  await change(x)
  await assert.rejects(Op.execute(x.args))
  assert.equal(x.sends.length,0)
 }
})
test('232 actual pilot configuration cannot hedge inventory below a HYPE lot',async()=>{
 const x=await operator()
 const v={...x.v,size:'1000000000000000'}
 const {t}=await x.args.ownRead()
 assert.throws(()=>Op.order(x.p,v,x.s,t,x.clock()),/LOT/)
})
