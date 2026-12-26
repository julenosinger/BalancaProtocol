'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const codec=require('../../vault/intent239.cjs')
const ui=require('../../vault/intent239-ui.cjs')
const routes=require('../../vault/intent-route239.cjs')
const {handler}=require('../settlement239/service.cjs')
const owner=E.Wallet.createRandom(),other=E.Wallet.createRandom()
const addr=()=>E.Wallet.createRandom().address
const router=addr(),implementation=E.getCreateAddress({from:router,nonce:1})
const c={router,implementation,chain:99801,amm:addr(),tokens:[addr(),addr()],maxSize:'5000000000000000',slippageBps:50,executorFees:['7','9']}
const state={timestamp:1000,nonce:5,marketNonce:9,paused:false}
const q={buy:false,size:100000000000000n,budget:100000000000007n,minOut:6000n,maxPoolFee:12n}
const intent=codec.terms(c,owner.address,q,state)
const {digest,domain}=codec.encode(c,intent)
const signature=owner.signingKey.sign(digest).serialized
test('239 explicit signatures bind both nonces and the complete EIP-712 domain',()=>{
 assert.equal(codec.verify(c,{intent,signature},1120),digest)
 assert.equal(E.verifyTypedData(domain,codec.types,intent,signature),owner.address)
 assert.notEqual(E.verifyTypedData({...domain,version:'2'},codec.types,intent,signature),owner.address)
 assert.throws(()=>codec.verify({...c,chain:99901},{intent,signature},1120))
 assert.throws(()=>codec.verify({...c,router:addr()},{intent,signature},1120))
 assert.throws(()=>codec.verify(c,{intent,signature},999))
 assert.throws(()=>codec.verify(c,{intent,signature},1300))
 assert.throws(()=>codec.verify(c,{intent,signature:other.signingKey.sign(digest).serialized},1120))
})
for(const [k,v] of Object.entries(intent)){
 test('239 deny unsigned mutation of '+k,()=>{
  const changed=typeof v==='boolean'?!v:v.startsWith('0x')?addr():String(BigInt(v)+1n)
  assert.throws(()=>codec.verify(c,{intent:{...intent,[k]:changed},signature},1120))
 })
}
test('239 integer exactness, addresses, chain, fields, age and fee floor',()=>{
 for(const fields of [{expires:'1601'},{nonce:5},{nonce:'05'},{nonce:'1e10'},{minOut:'-3'},{maxPoolFee:String(2n**128n)},
  {arbitraryCall:'0x'},{nonce:' 5'},{receiver:E.ZeroAddress},{tokenOut:c.tokens[0]},{minOut:'0'},{size:'0'},{buy:1}])
  assert.throws(()=>codec.encode(c,{...intent,...fields}))
 assert.throws(()=>codec.terms(c,owner.address,q,{...state,paused:true}))
 assert.throws(()=>codec.terms(c,owner.address,{...q,budget:7n},state))
 assert.throws(()=>codec.encode({...c,chain:1},intent))
})
for(const buy of [false,true])test('239 indicative data becomes a bounded '+(buy?'buy':'sell')+' without proofs',()=>{
 const price=65n*10n**18n,now=Date.now(),s=[{price,size:10n**18n}]
 const v={chain:99801,atomic:true,market:{address:c.amm,fee:10n,paused:false},mark:price,oracle:price,
  started:now,stamp:now,freshInfo:true,book:{time:now,asks:s,bids:s}}
 const order={buy,budget:buy?7007n:q.budget}
 const terms=ui.estimate(c,order,v)
 assert(terms.budget<=order.budget)
 const i=codec.terms(c,owner.address,terms,state)
 assert(BigInt(i.minOut)>0n&&BigInt(i.maxPoolFee)>0n)
 assert.equal(i.tokenIn,c.tokens[+buy])
 assert.equal(i.executorFee,buy?'9':'7')
 assert.throws(()=>codec.feeFor({...c,executorFees:['7']},buy))
 if(buy)assert.equal(i.minOut,i.size)
 else assert.equal(BigInt(i.size)+7n,q.budget)
 assert.throws(()=>ui.estimate(c,order,{...v,stamp:now-20000}))
 assert.throws(()=>ui.estimate(c,order,{...v,chain:99901}))
 assert.throws(()=>ui.estimate(c,order,{...v,book:{...v.book,bids:[],asks:[]}}))
})
test('239 preview has no active financial release or URL override',()=>{
 for(const chain of [99801,99901,1])assert.equal(routes.available(chain),undefined)
 assert.notEqual(ui.key(c,owner.address),ui.key({...c,chain:99901},owner.address))
 assert.notEqual(ui.key(c,owner.address),ui.key(c,other.address))
})
test('239 refusing execution is not a cancellation or an expired signature',()=>{
 for(const stage of ['AUTHORIZED','ATTEMPT_REVERTED','APPROVAL_REQUESTED','DELIVERY_UNCERTAIN','PENDING'])assert(ui.pending({stage}))
 for(const stage of ['APPROVED','EXPIRED','CANCELLED','FINALIZED','REJECTED'])assert(!ui.pending({stage}))
})
test('239 changing account, disconnecting or switching networks blocks handoff',async()=>{
 for(const [chain,accounts] of [[99901,[owner.address]],[99801,[]],[99801,[other.address]]]){
  const provider={request:async({method})=>method==='eth_chainId'?chain:accounts}
  await assert.rejects(ui.perform({provider,owner:owner.address,c,records:()=>[],valid:()=>true},q,{}),/ACCOUNT/)
 }
})
test('239 repeated foreground requests cannot enter the same wallet',async()=>{
 let finish
 const latch=new Promise(r=>{finish=r})
 const ctx={c,owner:owner.address,k:'test',valid:()=>true,provider:{request:async()=>latch},records:()=>[]}
 const first=ui.perform(ctx,q,{})
 await assert.rejects(ui.perform(ctx,q,{}),/BUSY/)
 finish(0)
 await assert.rejects(first,/ACCOUNT/)
})
test('239 relay rejects extra calldata, oversized and foreign requests before admission',async()=>{
 const origin='https://test.invalid'
 const server=require('node:http').createServer(handler({add:async()=>assert.fail('no intake')},origin))
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 try{
  const req=(body,who=origin)=>fetch('http://127.0.0.1:'+server.address().port+'/intent',{method:'POST',
   headers:{Origin:who,'Content-Type':'application/json'},body})
  assert.equal((await req('{}','https://other.invalid')).status,403)
  assert.equal((await req('a'.repeat(4097))).status,413)
  assert.equal((await req(JSON.stringify({intent,signature,data:'0x'}))).status,409)
  for(let j=0;j<58;j++)assert.equal((await req('{}')).status,409)
  assert.equal((await req('{}')).status,429)
 }finally{server.close()}
})
test('239 gas coverage rounds up, refuses stale prices and cannot debit a higher fee',async()=>{
 const {costPolicy}=require('../settlement239/service.cjs')
 const head={hash:E.id('ref')}
 const q={verified:true,token:intent.tokenIn,anchor:head.hash,time:20000,perHype:10n**18n}
 const price=patch=>costPolicy(async()=>({...q,...patch}),()=>21000)
 assert(await price({})(intent,7n,head))
 assert(!await price({})(intent,8n,head))
 assert(!await price({perHype:10n**18n+1n})(intent,7n,head))
 for(const patch of [{time:4000},{time:21500},{token:addr()},{verified:false},{anchor:E.ZeroHash},{perHype:0n}])
  assert(!await price(patch)(intent,1n,head))
 assert.equal(intent.executorFee,'7')
})
