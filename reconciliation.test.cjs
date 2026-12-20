const test=require('node:test'),assert=require('node:assert/strict')
const E=require('./vault/node_modules/ethers'),C=require('./multi/registry')
const R=require('./vault/reconciliation.cjs'),P=require('./vault/positions.cjs')
const address=i=>E.getAddress(E.toBeHex(i,20)),user=address(9),w=address(10),r=address(11)
const c=C.get('testnet'),marketId=E.id('test'),firstHash=E.id('witness')
const h={address:address(3),values:{marketId,account:user,maxAge:300n}}
const info=()=>({source:'Hyperliquid Info',id:998,index:135,coin:'HYPE',user,position:0n,time:Date.now()-1200,free:0n})
const sample=()=>({c,h,info:info(),guard:{maxAge:300n,first:{evidence:E.ZeroHash},sequence:5n,roleEpoch:1n,active:E.ZeroHash,pending:0n,lastObservation:0n}})
function second(){
 const x=sample(),observedAt=BigInt(Math.floor(Date.now()/1000))-10n
 x.first=x.guard.first={user,market:marketId,next:6n,evidence:firstHash,size:0n,freeMargin:0n,observedAt}
 x.guard.lastObservation=observedAt
 x.l1={...info(),source:'HyperEVM L1Read',height:'0x1',hash:E.id('head')}
 return x
}
test('witness and reconciler must control the right address and chain',async()=>{
 const rpc=(a,id)=>async m=>m==='eth_accounts'?a:id
 await R.signer(rpc([w],99801),w,c.chain)
 for(const [accounts,id] of [[[w],99801],[[],99801],[[r],99901],[[address(1)],99801]])
  await assert.rejects(R.signer(rpc(accounts,id),r,c.chain),/Required signer/)
})
test('pending sequence recovered, no overwriting while current, 300s boundary does not slide',()=>{
 const {guard:g}=second(),start=Number(g.first.observedAt)*1000
 assert.equal(R.pending(g,start+150000).seconds,150)
 assert.throws(()=>R.ready(g,true,start+299000))
 R.ready(g,false,start+300000)
 assert.throws(()=>R.ready(g,false,start+301000))
 R.ready(g,true,start+301000)
 assert.throws(()=>R.ready({...g,sequence:6n},false))
})
test('15s expires on the earliest source or block before wallet handoff',()=>{
 const x=second(),proof=P.observation(x).proof,s={guard:x.guard,block:{time:Date.now()}}
 R.fresh(s,proof)
 for(const which of [proof.source,proof.info,s.block]){
  const t=which.time;which.time=Date.now()-15000
  assert.throws(()=>R.fresh(s,proof),/expired/)
  which.time=t
 }
})
test('flat with zero margin and unequal observations keeps lower amount',()=>{
 const x=second()
 assert.equal(P.observation(x).args[1][4],0n)
 x.info.free=12000000n;x.l1.free=15000000n
 assert.equal(P.observation(x).args[1][4],12000000n)
 x.l1.free=9000000n
 assert.equal(P.observation(x).args[1][4],9000000n)
})
for(const [label,modify] of [
 ['wrong market',x=>x.first.market=E.id('other')],['changed position',x=>x.info.position=1n],
 ['same time',x=>x.first.observedAt=BigInt(Math.floor(x.l1.time/1000))],
 ['wrong account',x=>x.l1.user=w],['old observation',x=>x.first.observedAt-=301n],
 ['first reused as L1',x=>x.l1=x.info],['pending proposal',x=>x.guard.active=firstHash]
])test('reject '+label,()=>{const x=second();modify(x);assert.throws(()=>P.observation(x))})
test('unfilled order blocks witness even without an active ID',()=>assert.throws(()=>R.ready({...sample().guard,pending:1n},true)))
test('canonicality and missing blocks have separate failures',async()=>{
 const block={tag:'0x01',hash:E.id('a')}
 await assert.rejects(R.canonical(async()=>null,block),/unavailable/)
 await assert.rejects(R.canonical(async()=>({number:'0x01',hash:E.id('b')}),block),e=>e.security===true)
})
test('simulated transport error retries only Info reads and respects cancellation',async()=>{
 for(const message of ['Network or CORS error','Request timed out']){
  let n=0
  const reader=R.infoReader(c,async()=>{if(!n++)throw Error(message);return []})
  assert.deepEqual(await reader(c.infoURL,{type:'openOrders'},new AbortController().signal),[])
  assert.equal(n,2)
  await assert.rejects(reader(c.infoURL,{type:'order'},{}))
  await assert.rejects(reader(c.infoURL,{type:'openOrders'},AbortSignal.abort()))
  assert.equal(n,2)
 }
})
test('partial observation retains Info without crediting unavailable external L1Read',async()=>{
 const post=async(_,body)=>body.type==='openOrders'?[]:{assetPositions:[],time:Date.now(),marginSummary:{accountValue:'0',totalMarginUsed:'0'}}
 const result=await R.compare(c,post,user,new AbortController().signal,async()=>{throw Error('offline')})
 assert.equal(result.info.value.position,0n)
 assert.equal(result.native.error,'offline');assert.equal(result.native.value,undefined)
 const none=await R.compare(c,async()=>({}),user,new AbortController().signal,async()=>null)
 assert.ok(none.info.error&&none.native.error)
})
test('role or epoch rotation invalidates an already prepared review',async()=>{
 const {guard,info:i}=sample(),proof=P.observation({...sample(),info:i}).proof
 Object.assign(guard,{witness:w,reconciler:r,minMargin:1n})
 const block={tag:'0x10',hash:firstHash,time:Date.now()}
 const iface={encodeFunctionData:n=>n,decodeFunctionResult:(name,v)=>name==='first'?v:[v]}
 const s={block,guard,c,contracts:{BalancaAMM:{iface},HedgeMandate:{iface}}}
 for(const change of [{roleEpoch:2n},{witness:r},{sequence:7n},{first:{evidence:firstHash}},{reconciler:w}]){
  s.call=async(m,p)=>m==='eth_chainId'?c.chain:m==='eth_getBlockByNumber'?{number:block.tag,hash:block.hash}:{...guard,...change}[p[0].data]
  await assert.rejects(R.recheck(s,{},proof),/changed/)
 }
})
