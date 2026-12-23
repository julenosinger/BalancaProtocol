'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {setup,sqlite,fixture}=require('./operation-fixture232.cjs')
const O=require('../v5/operations232.cjs'),A=require('../v5/admin232.cjs')
const E=require('../../vault/node_modules/ethers')
const P=require('../v5/private23.cjs'),F=require('../v5/finality.cjs')
const {quote}=require('../../worker/v5quote232.mjs')
for(const k of ['testnet','mainnet'])test('232 '+k+' admin signed scope, activation, stop and stale generation',async()=>{
 const {p,people}=setup(k),{db,d1}=sqlite(),now=Date.now(),n='0x9',h=E.id('configuration block')
 const scope={id:E.id('short grant'),at:now,ms:95000,height:n,finalizedHash:h}
 const permit=A.prepare(p,[],scope,{purpose:'RECONCILE_ATOMIC',trader:p.roles.account,buy:0,
  size:'0',max_in:'0',min_out:'0',nonce:'0',sequence:'2',revision:'5'})
 const provider={request:async({method,params})=>{
  if(method==='eth_accounts')return [p.roles.treasury]
  if(method==='eth_chainId')return E.toQuantity(p.chain)
  assert.equal(method,'eth_signTypedData_v4')
  const {domain,types,message}=JSON.parse(params[1])
  delete types.EIP712Domain
  return people.treasury.signTypedData(domain,types,message)
 }}
 const ok=await A.review(provider,p,permit)
 const views=['rpc','wallet'].map(source=>({chain:p.chain,source,tx:E.id('deployment'),status:'0x1',state:'FINALIZED',
  inclusion:{number:n,hash:h},canonical:true,settled:true}))
 const batch={prepare:sql=>({bind:(...args)=>()=>({meta:db.prepare(sql).run(...args)})}),batch:q=>q.map(f=>f())}
 await assert.rejects(A.install(batch,p,'reporter',ok,views),/ROLE/)
 await A.install(batch,p,'witness',ok,views)
 const store=P.store(d1,p,'witness')
 const r=await store.policy(scope.id)
 assert.equal(O.validate(p,await store.get(),r,now).size,'0')
 await A.stop(d1,p)
 assert.throws(()=>A.prepare(p,[{...ok.g,emergency_stop:1}],scope,ok.request),/STOP/)
 await assert.rejects(A.install(batch,p,'witness',ok,views),/CONFLICT/)
 const latest=await store.get()
 assert.equal(latest.emergency_stop,1)
 assert.throws(()=>O.validate(p,latest,r,now),/STOP/)
})
test('232 private signing enforces matching ArbSys height and parent before reading prices',async()=>{
 const p=require('../v5/manifest23.json'),b={number:'0x19',hash:E.id('b'),parentHash:E.id('p')}
 const direct=async(method,[tag])=>method==='eth_chainId'?E.toQuantity(p.chain):
  method==='eth_getBlockByNumber'?{number:'0x1',hash:E.id('h')}:E.toBeHex(p.chain,32)
 await assert.rejects(P.anchors({direct,l1:async()=>E.toQuantity(p.source.chain)},p,b,{},
  {finalized_number:'0x1',finalized_hash:E.id('h')}),/ARBSYS_FORK/)
})
test('232 narrow public request, chain isolation, no arbitrary calldata and sanitized response',async()=>{
 const x=await fixture({network:'mainnet'}),q=await O.aggregate(x.args),p=x.p
 const valid={planHash:p.planHash,chain:p.chain,trader:q.order.trader,size:q.order.size,buy:q.order.buy}
 const request=data=>new Request('https://app.invalid/api/v5/quote',{method:'POST',headers:{
  'Content-Type':'application/json','Origin':'https://app.invalid'},body:JSON.stringify(data)})
 const env={V5_MAINNET:{quote:async()=>({...q,secret:'CANARY',order:{...q.order,internal:'CANARY'}})}}
 assert.equal((await quote(request({...valid,to:p.amm,data:'0x1234'}),env)).status,400)
 assert.equal((await quote(request({...valid,chain:99801}),env)).status,409)
 const result=await quote(request(valid),env)
 assert.equal(result.status,200)
 const data=await result.json()
 assert.equal(JSON.stringify(data).includes('CANARY'),false)
 assert.equal(data.signatures.length,4)
 assert.equal(data.order.trader,q.order.trader)
 const {art}=require('./operation-fixture232.cjs')
 const abi=new E.Interface(art.AtomicAMM.abi)
 const dataOf=r=>abi.encodeFunctionData('swapAtomic',[r.order,r.pair,r.prices,r.signatures])
 assert.equal(dataOf(data),dataOf(q))
})
test('232 durable lease cannot be replaced early or used for a different digest',async()=>{
 const x=await fixture(),store=x.inputs.witness.store,n=x.clock()
 const lease={blockTime:n,deadline:n+12000,generation:1,evidence:E.id('feed')}
 const reserve=i=>store.reserve('slot',x.g.grant_id,E.id('proof'+i),lease)
 assert.deepEqual(await Promise.all([reserve(1),reserve(2)]),[true,false])
 assert.equal(await reserve(1),true)
 x.db.exec('UPDATE v5_grant SET stopped=1')
 assert.equal(await reserve(1),false)
})
