'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers'),C=require('../chain.cjs')
const {postRotation:p}=require('../config.cjs')
const {history,propose}=require('../../market/oracle.cjs'),{explain}=require('../../market/revert.cjs')
const {profiles}=require('../networks.cjs'),desk=require('../desk20.cjs'),open=require('../open20.cjs')
const {series}=require('../../vault/dashboard.cjs'),{capture,stage}=require('../marks20.cjs')
const {rejection,pricing}=require('../../vault/swap20.cjs')
const Q=10n**18n,unit=500000000000000n
function fixture(key='testnet'){
 const now=Date.now(),spec=profiles[key],end=now-now%60000
 const tape={key,started:now-1000,index:spec.index,coin:'HYPE',chain:spec.network.chain,
  context:{received:now,index:spec.index,szDecimals:2,mark:64n*Q,oracle:64n*Q,funding:-1000000000000n},
  external:{time:now-2000,hash:E.id('block'),chain:spec.hyper.chain,height:'0x10',index:spec.index,mark:64n*Q,oracle:64n*Q},
  book:{bids:[{price:64n*Q-Q/100n,size:Q}],asks:[{price:64n*Q+Q/100n,size:2n*Q}],time:now-1000}}
 const candles=Array.from({length:6},(_,i)=>({t:end-(6-i)*60000,T:end-(5-i)*60000-1,c:'64',s:'HYPE',i:'1m'}))
 const vol=history(candles,key,end)
 return {spec,tape,candles,vol,now,read:(n=unit,prior)=>propose(tape,vol,spec,n,prior,now)}
}
for(const key of ['testnet','mainnet']){
 test(key+' encodes micro-USDC, signed funding, WHYPE depth and both exact selectors',()=>{
  const f=fixture(key),o=f.read()
  assert(o.ready)
  const [m]=C.a.decodeFunctionData('observe',o.calls.reporter)
  assert.deepEqual([m.oracle,m.mark,m.depth,m.funding,m.time],[64000000n,64000000n,Q,-1n,BigInt(Math.floor((f.now-1000)/1000))])
  assert.equal(C.a.decodeFunctionData('attest',o.calls.verifier)[0],64000000n)
  assert.equal(o.expiresAt,o.reference.time+30)
 })
 test(key+' rejects other environment, index or precision',()=>{
  for(const [k,v] of [['chain',1],['index',9999],['szDecimals',8]]){
   const f=fixture(key)
   if(k==='chain')f.tape.external[k]=v
   else f.tape.context[k]=v
   assert(!f.read().ready)
  }
 })
 test(key+' 1% inclusive boundary and sub-micro input',()=>{
  const f=fixture(key)
  f.tape.context.mark=f.tape.external.mark=6464n*Q/100n
  assert(f.read().ready)
  f.tape.context.mark+=10n**12n
  assert(f.read().issues.includes('PRICE_DIVERGENCE'))
  f.tape.context.mark++
  assert(!f.read().ready)
 })
 test(key+' old timestamps are not refreshed by completion',()=>{
  for(const k of ['external','book']){
   const f=fixture(key);f.tape[k].time-=16000;f.tape.completed=f.now
   assert(!f.read().calls)
  }
 })
}
test('independent prices agreeing on a large divergence still block both calls',()=>{
 const f=fixture();f.tape.context.oracle=f.tape.external.oracle=110n*Q
 const o=f.read()
 assert(o.issues.includes('PRICE_DIVERGENCE'));assert(!o.calls);assert.equal(o.market.oracle,110000000n)
})
test('depth is bounded on both sides and consumed depth tracked separately',()=>{
 const f=fixture()
 const o=f.read(unit,{market:{depth:Q,time:1},referenceTime:1,consumed:Q-1n,maxSize:Q,revision:10})
 assert.equal(o.remaining,1n);assert.equal(o.expectedRevision,12n)
 assert(!f.read(Q+1n).ready)
 f.tape.book.asks=[]
 assert(f.read().issues.includes('INCOMPLETE_BOOK'))
})
test('timestamps must advance and missing candles cannot become zero volatility',()=>{
 const f=fixture(),o=f.read()
 assert(!f.read(unit,{market:o.market,referenceTime:o.reference.time,consumed:0,maxSize:Q,revision:1}).ready)
 assert.throws(()=>history(f.candles.slice(1),'testnet',f.vol.end))
 f.vol.end-=60000
 assert(!f.read().ready)
})
test('code 3 cannot decide a contract failure by itself',()=>{
 assert.equal(explain({code:3}).kind,'RPC_REJECTED')
 const rpc={code:3,data:C.a.encodeErrorResult('Error',['stale'])}
 const error=explain(rpc)
 assert.equal(error.reason,'stale')
 const msg=rejection({quote:{error},market:{time:0},block:{number:'0x10'}},{issues:['PRICE_DIVERGENCE'],divergenceBps:4153})
 assert.match(msg,/16.*30 seconds.*41.53%.*reconciliation/)
})
test('Panic and custom ABI errors are identified without reflecting RPC text',()=>{
 assert.equal(explain({revertData:C.a.encodeErrorResult('Panic',[17])}).reason,'Panic 0x11')
 const custom=C.a.fragments.find(x=>x.type==='error'&&!x.inputs.length)
 assert.equal(explain({data:C.a.encodeErrorResult(custom,[])}).reason,custom.name)
 assert(!JSON.stringify(explain({data:C.a.encodeErrorResult('Error',['untrusted RPC text'])})).includes('untrusted'))
})
for(const [e,kind] of [[{status:429},'RATE_LIMIT'],[{code:-32017},'RATE_LIMIT'],[{status:408},'TIMEOUT'],
 [{code:-32602},'ARGUMENTS'],[{code:'BAD_DATA'},'ABI'],[{message:'Block expired'},'STALE_STATE'],[{},'TRANSPORT']]){
 test('RPC category '+kind+String(e.status||''),()=>assert.equal(explain(e).kind,kind))
}
test('fixed-size service method rejects calldata and cross-domain routing',()=>{
 const q={key:'testnet',buy:false,size:String(unit)}
 assert.equal(desk.validate(q),q)
 for(const patch of [{to:p.amm},{data:'0x'},{key:'other'},{size:'-1'},{size:'0'},{size:String(1n<<128n)},{buy:1}])
  assert.throws(()=>desk.validate({...q,...patch}))
})
test('an exhausted read reservation consumes no fallback provider',async()=>{
 const slot={get:()=>({day:0,used:desk.daily})}
 assert.equal((await desk.prepare(slot,{}, {key:'testnet',buy:false,size:String(unit)},()=>0)).error,'RPC_BUDGET')
})
test('direction operates on actual inventory, independent of the 1 WHYPE target',()=>{
 const held=unit*8n
 assert.deepEqual(open.direction(held,0n,0n,unit,true),{before:held,after:7n*unit,projected:7n*unit,reduces:true})
 assert(!open.direction(held,0n,0n,unit,false).reduces)
 assert(!open.direction(held,0n,-held,unit,true).reduces)
})
function state(){
 const stamp=Math.floor(Date.now()/1000)*1000
 const rows=[p.base,p.usd].map((token,i)=>({token,reserves:i?5000000n:unit*8n,available:i?5000000n:unit*8n,committed:0n,hedge:0n}))
 return {block:{number:'0x100',timestamp:E.toQuantity(stamp/1000),hash:E.id('canonical')},protocol:{market:p.market,rows,
  inventoryDeviation:unit*8n-Q,target:Q,paused:false},live:{state:{revision:10n}},stamp}
}
test('open workflow checks exchange, ledger and role epoch without inheriting a paused grant',()=>{
 const {protocol:l,block}=state()
 const g={marketId:p.market,roleEpoch:1n,epoch:1n,sequence:2n,revision:10n,block,paused:false,active:E.ZeroHash,pending:0n,first:{observedAt:0n},minMargin:p.minMargin}
 const info={user:p.account,coin:'HYPE',id:998,index:135,time:Date.now(),position:0n,free:0n,source:'Hyperliquid Info',responseHash:E.id('a')}
 const ext={...info,source:'HyperEVM L1Read',height:'0x1',hash:E.id('b')}
 const x=open.evaluate(g,l,info,ext,p)
 assert.equal(x.exposure,unit*8n);assert(x.marginDeficit&&x.needsReconciliation&&!x.maySign)
 assert.throws(()=>open.evaluate({...g,paused:true},l,info,ext,p))
 assert.throws(()=>open.evaluate(g,l,info,{...ext,position:-Q},p),/DIVERGENT_POSITION/)
 assert.throws(()=>open.evaluate(g,{...l,inventoryDeviation:0n},info,ext,p))
 assert(open.evaluate({...g,pending:1n},l,info,ext,p).order)
})
test('wallet proposals are role specific, exact and revision bound',()=>{
 const o=fixture().read(),v={chain:p.chain,oracle:o,state:{...p,revision:10}}
 const s={...p,a:{address:p.amm},h:{address:p.mandate},revision:10n,c:{chain:p.chain}}
 for(const [role,mode] of [['reporter','sendObservation'],['verifier','sendReference']]){
  const x=pricing(s,p[role],mode,v);assert.equal(x.tx.data,o.calls[role])
  assert.throws(()=>pricing(s,p.treasury,mode,v))
  assert.throws(()=>pricing({...s,revision:11n},p[role],mode,v))
 }
})
test('capital changes marked pool value, never settled P&L, across all three periods',()=>{
 const f=state(),ctx={index:135,szDecimals:2,received:f.stamp,started:f.stamp-1,mark:64n*Q}
 const {row}=capture(p,f,ctx),s={unit:Q,summary:{base:f.protocol.rows[0],quote:f.protocol.rows[1]}}
 for(const period of [1,6,24]){
  const points=series(s,{history:[row,row]},period)
  assert.deepEqual(points.pool,[{t:f.stamp,value:5256000n}]);assert.deepEqual(points.hedge,[])
 }
 assert.throws(()=>capture(p,f,{...ctx,received:ctx.received+20000}))
})
test('no D1 marked point before finality, lost canonicality discards the sample',async()=>{
 const s=new Map(),r=state(),ctx={...fixture().tape.context,started:r.stamp}
 s.put=s.set.bind(s);r.finalized={number:'0xff'}
 assert.equal(await stage(s,'hist',p,null,r,ctx),undefined)
 r.finalized.number='0x100'
 await assert.rejects(stage(s,'hist',p,async()=>({...r.block,hash:E.ZeroHash}),r,null),/REORG/)
 assert.equal(s.get('hist').length,0)
 const points=await stage(s,'hist',p,async()=>r.block,r,ctx)
 assert.equal(points.length,1)
})
test('direct RPC fallback attaches the pinned block only for a decoded contract revert',()=>{
 const {quoteError}=require('../../vault/swap20.cjs')
 const revertData=C.a.encodeErrorResult('Error',['stale'])
 assert.match(quoteError({revertData,rpcCode:3},37557788),/^V4 · block 37557788 · On-chain market/)
 assert.match(quoteError({rpcCode:3},37557788),/^Quote unavailable · RPC rejected/)
 assert.match(quoteError({revertData}),/^Quote unavailable/)
})
