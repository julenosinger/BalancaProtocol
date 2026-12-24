'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const Q=require('../v5/public235.cjs'),O=require('../v5/operations232.cjs')
const {fixture}=require('./operation-fixture232.cjs'),{compare,current,duration}=require('../../vault/review235.cjs')
const {failure}=require('../v5/failure235.cjs')
const cp={height:77,hash:E.id('canonical deployment')}
const read=name=>require('node:fs').readFileSync(__dirname+'/../'+name+'.sql','utf8')
async function setup(key,buy,free){
 const trader=E.Wallet.createRandom().address
 const x=await fixture({network:key,buy,trader,free}),{p,s,people,clock,db,d1}=x
 db.exec(read('activation21/storage')+read('v5/public235'))
 db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,?)').run(p.chain)
 const desk=Q.desk(d1,p,cp,clock)
 const m=Q.draft(p,cp,await desk.status(),s,BigInt(p.limits.maxSize),2,900,clock())
 const document={value:m.value,signature:await people.treasury.signTypedData(m.domain,m.types,m.value)}
 const load=async()=>({...s,sequence:BigInt(s.sequence)})
 const open=()=>desk.manage('openPublic',document,load)
 return {...x,trader,document,m,open,load,desk}
}
async function prepare(x,buy,h){
 const {s,trader,desk,inputs,p,clock,wait}=x
 const context={purpose:'SWAP_ATOMIC',publicGrant:h.id,trader,buy,size:'500000000000000',sequence:'2',revision:String(s.revision),nonce:String(s.nonce)}
 const permit=(await desk.permit(context)).v
 const services=Object.fromEntries(Object.keys(x.services).map(k=>[k,O.roleService({...inputs[k],publicDesk:desk})]))
 return {plan:p,permit,services,clock,wait,readState:x.load}
}
for(const key of ['mainnet','testnet']){
 for(const buy of [true,false])test('235 '+key+' public '+(buy?'buy':'sell')+' with no Treasury session',async()=>{
  const x=await setup(key,buy),h=await x.open()
  const args=await prepare(x,buy,h)
  const b=await O.aggregate(args)
  assert.notEqual(x.trader,x.p.roles.treasury)
  assert.equal(b.order.trader,x.trader)
  assert.equal(new Set(b.signatures).size,4)
  assert.equal(b.method,'swapAtomic')
  assert.equal(b.writes,0)
  assert.equal(b.order.buy,buy)
  assert.equal(b.order.sequence,'2')
  assert(b.expires<=h.expires)
 })
 test('235 '+key+' rejects expiry and invalid policy signers',async()=>{
  const {p,m,document,clock,people}=await setup(key,true)
  for(const role of ['witness','reporter','guardian','reconciler']){
   const signature=await people[role].signTypedData(m.domain,m.types,m.value)
   assert.throws(()=>Q.authorize(p,cp,{...document,signature},1,clock()),/TREASURY/)
  }
  assert.throws(()=>Q.authorize(p,cp,document,1,document.value.end),/STOP/)
  assert.throws(()=>Q.authorize(p,cp,document,2,clock()),/STOP/)
  assert.throws(()=>Q.authorize({...p,chain:p.chain===99901?99801:99901},cp,document,1,clock()),/TREASURY/)
  assert.throws(()=>Q.authorize(p,{...cp,height:101},document,1,clock()),/WRONG/)
 })
 test('235 '+key+' public scope rejects excess size, sequence, changed roles and reconciliation',async()=>{
  const x=await setup(key,true),h=await x.open(),args=await prepare(x,true,h)
  const req=O.intent(args.permit)
  for(const edit of [{trader:E.ZeroAddress},{size:'0'},{size:String(BigInt(x.p.limits.maxSize)+1n)},
   {sequence:'4'},{purpose:'RECONCILE_ATOMIC'},{nonce:'-1'},{publicGrant:E.ZeroHash}]){
   await assert.rejects(x.desk.permit({...req,...edit}))
  }
  x.s.roleEpoch=x.s.epoch=3n
  await assert.rejects(O.aggregate(args),/SCOPE/)
 })
}
test('235 public grant cannot be replayed after revocation or a safety epoch change',async()=>{
 const x=await setup('mainnet',true)
 const h=await x.open(),args=await prepare(x,true,h)
 const m=Q.cancel(x.p,h)
 const signature=await x.people.treasury.signTypedData(m.domain,m.types,m.value)
 await x.desk.manage('closePublic',{signature})
 await assert.rejects(x.open(),/CONFLICT/)
 await assert.rejects(O.aggregate(args),/AUTHORIZATION/)
 x.db.exec('UPDATE release21 SET generation=generation+1')
 await assert.rejects(x.open(),/EXPIRED/)
})
test('235 emergency stop during evidence collection prevents any proof leases',async()=>{
 const x=await setup('mainnet',true),h=await x.open(),args=await prepare(x,true,h)
 await assert.rejects(O.aggregate({...args,save:async()=>x.db.exec('UPDATE release21 SET emergency_stop=1')}),/EMERGENCY_STOP/)
 assert.equal(x.db.prepare('SELECT count(*) n FROM v5_lease').get().n,0)
})
test('235 public trades are bounded in aggregate by sequence count and daily limit',async()=>{
 const x=await setup('mainnet',true)
 assert.throws(()=>Q.draft(x.p,cp,{epoch:1,serial:0},x.s,x.p.limits.maxSize,5,300,x.clock()),/SIZE_LIMIT/)
 assert.throws(()=>Q.draft(x.p,cp,{epoch:1,serial:0},x.s,100n,1,86401,x.clock()),/INVALID/)
})
test('235 dedicated margin below floor permits only a reducing trade',async()=>{
 for(const buy of [false,true]){
  const x=await setup('mainnet',buy,'0'),args=await prepare(x,buy,await x.open())
  if(buy)assert((await O.aggregate(args)).order.buy)
  else await assert.rejects(O.aggregate(args),/INSUFFICIENT_MARGIN/)
 }
})
test('235 diagnostics use fixed codes across the private boundary',()=>{
 const e=Object.assign(Error('arbitrary server error containing secret material'),{role:'reconciler',stage:'anchor'})
 assert.deepEqual(failure(e),{role:'reconciler',stage:'anchor',error:'ANCHOR_UNAVAILABLE'})
 assert.equal(failure(Error('RPC_PUBLICNODE_BLOCK_THROTTLED')).error,'RPC_PUBLICNODE_BLOCK_THROTTLED')
})
for(const kind of ['wrap','unwrap','approve','deposit','withdraw','resume','pause','setLimits','reconcileAtomic','swap']){
 test('235 '+kind+' visual session stays independent of freshness',()=>{
  assert.equal(duration(kind),kind==='swap'?60000:180000)
  const p={kind,nonce:'0x1',chain:99901,revision:'8',block:{time:10000},gas:42,price:1,tx:{from:'user',to:'target',value:'0',data:'0x00'}}
  assert(!current(p,25000))
  assert(current({...p,block:{time:48000}},52000))
  assert.equal(compare(p,{...p,block:{time:48000}}),'')
  for(const change of [{nonce:2},{chain:99801},{revision:'9'},{tx:{...p.tx,data:'0xdd'}},{price:2}])assert(compare(p,{...p,...change}))
 })
}
test('235 rotated evidence must preserve material swap terms',()=>{
 const p={kind:'swap',chain:99901,nonce:1,tx:{data:'old'},proof:{order:{maxIn:'400',minOut:'30',sequence:3},pair:{info:{size:1},read:{}},publicGrant:'a'},
  atomic:{input:'400',output:'30'},gas:121,price:1}
 const n=structuredClone(p)
 n.tx.data='new';n.proof.order.deadline=10000
 assert.equal(compare(p,n),'')
 n.proof.order.minOut='29'
 assert.match(compare(p,n),/minReceived/)
 n.proof.publicGrant='b'
 assert.match(compare(p,n),/publicGrant/)
})

const {recheck}=require('../v5/hyper235.cjs')
const observed={chain:999,index:159,account:'dedicated',height:'0x6',hash:E.id('first'),time:6000,position:0n,free:0n,mark:683560n,oracle:683550n}
const later={...observed,height:'0x7',hash:E.id('last'),time:7000,mark:683580n,oracle:683545n}
test('235 a moving head cannot overwrite a recorded L1Read price',()=>{
 const copy=structuredClone(observed)
 assert(recheck(observed,later,true))
 assert.deepEqual(observed,copy)
 assert.throws(()=>recheck(observed,{...observed,mark:observed.mark+1n},true),/L1_PRICE_CHANGED/)
})
test('235 isolated position verification has no mark dependency',()=>{
 const divergent={...later,oracle:1000000n}
 assert(recheck(observed,divergent,false))
 assert.throws(()=>recheck(observed,divergent,true),/PRICE_DIVERGENCE/)
 assert.throws(()=>recheck(observed,{...later,mark:800000n,oracle:800000n},true),/L1_PRICE_CHANGED/)
})
for(const [k,v,reason] of [['height','0x5','STALE_SOURCE'],['chain',998,'SOURCE_IDENTITY'],['index',135,'SOURCE_IDENTITY'],
 ['account','other','SOURCE_IDENTITY'],['position',1n,'ACCOUNT_CHANGED'],['free',1n,'ACCOUNT_CHANGED'],['hash',later.hash,'REORG']])
 test('235 veto '+k+' mismatch even on reconciliation',()=>{
  for(const swap of [true,false])assert.throws(()=>recheck(observed,{...observed,[k]:v},swap),new RegExp(reason))
 })
test('235 manual authorization after a higher public serial still waits for both clocks',async()=>{
 const {inputs,clock,wait,g,db}=await fixture({network:'mainnet'})
 const a=inputs.witness.store
 const scope='different-authority',deadline=clock()+5000
 const row={deadline,evidence:E.id('source'),generation:1,blockTime:clock()}
 assert(await a.reserve(scope,g.grant_id,E.id('a'),row))
 const other=E.id('public')
 db.prepare('UPDATE v5_lease SET generation=34,grant_id=? WHERE scope=?').run(other,scope)
 assert.equal((await a.lookup(scope)).generation,34)
 await wait(6000)
 assert(!await a.reserve(scope,g.grant_id,E.id('b'),{...row,deadline:clock()+7000,blockTime:deadline}))
 assert(await a.reserve(scope,g.grant_id,E.id('b'),{...row,deadline:clock()+7000,blockTime:clock()}))
})

const {nextRound,requestProof}=require('../../vault/review235.cjs')
test('235 expired evidence, still usable on-chain, waits for the previous signed slot',async()=>{
 const proof={expires:115000,order:{deadline:121}}
 const pending=[],signal=new AbortController().signal
 for(const now of [100000,111000,115500,124000]){
  await nextRound(proof,undefined,signal,()=>{},()=>true,()=>now,async ms=>pending.push(ms))
 }
 assert.deepEqual(pending,[11000,6500])
 assert.equal(proof.expires,115000)
 assert.equal(proof.order.deadline,121)
 await assert.rejects(nextRound(proof,110000,signal,()=>{},()=>false,()=>109000,async()=>{}),/Selection changed/)
 await assert.rejects(nextRound(proof,110000,signal,()=>{},()=>true,()=>80000,async()=>{}),/Invalid proof deadline/)
})
for(const position of [true,false]){
 test('235 same '+(position?'reconcile':'swap')+' request only after transient lease expiry',async()=>{
  const calls=[],delays=[],signal=new AbortController().signal
  const read=async (url,init)=>{
   calls.push([url,init.body])
   return calls.length===3?Response.json({status:'NEW'}):Response.json({error:'STALE_READING'},{status:409})
  }
  const next=await requestProof(position,'body',signal,read,async n=>delays.push(n))
  assert.equal(next.status,'NEW')
  assert.deepEqual(delays,[2500,5000])
  assert.deepEqual(calls,Array(3).fill([position?'/api/v5/reconcile':'/api/v5/quote','body']))
 })
}
test('235 do not retry a policy or solvency refusal, abort on wallet change, cap attempts',async()=>{
 for(const error of ['EMERGENCY_STOP','OWNER_AUTHORIZATION_REQUIRED','INSUFFICIENT_MARGIN','PRICE_DIVERGENCE','SCOPE_CHANGED','BUSY']){
  let calls=0
  const read=async()=>{calls++;return Response.json({error},{status:409})}
  const cancel=new AbortController()
  await assert.rejects(requestProof(false,'body',cancel.signal,read,async()=>{}))
  assert.equal(calls,error==='BUSY'?3:1)
  calls=0
  await assert.rejects(requestProof(false,'body',cancel.signal,read,async()=>cancel.abort()))
  assert.equal(calls,1)
 }
})
