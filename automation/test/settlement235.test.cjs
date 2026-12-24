'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {observer,match}=require('../v5/settlement235.cjs')
const {configuration,prepare,revoke}=require('../v5/operator234a.cjs')
const {bookFills}=require('../v5/operator232.cjs')
const {id,ZeroAddress,ZeroHash,Interface}=require('../../vault/node_modules/ethers')
const plans=require('../v5/runtime234.cjs').plans()
const h=id('scoped order'),cloid=h.slice(0,34),stamp=1000,amount=10n**16n
const open={status:'canceled',statusTimestamp:3200,order:{coin:'HYPE',oid:11,side:'A',cloid,timestamp:2000,
 tif:'Ioc',sz:'0.01',origSz:'0.02',limitPx:'68.1'}}
const fill={coin:'HYPE',oid:11,side:'A',time:3000,tid:7,sz:'0.01',px:'68.11'}
for(const [key,p] of Object.entries(plans)){
 const account=p.roles.account
 test('235 '+key+' terminal order id and two independent position reads required',async()=>{
  const seen=[]
  const recovered=observer(p,async (url,req)=>{
   const payload=JSON.parse(req.body)
   assert.equal(payload.user,account)
   assert.equal(url,require('../networks.cjs').profiles[key].network.infoURL)
   seen.push(payload.type)
   return Response.json(payload.type==='orderStatus'?{status:'order',order:open}:[fill])
  },()=>3300)
  const b=await recovered.lookupIOC(p.source.chain,account,cloid,{id:h,stamp})
  assert.deepEqual(seen,['orderStatus','userFillsByTime'])
  const r={id:h,delta:-2n*amount,position:0n,exposure:2n*amount}
  const a={user:account,position:-amount},l={account,chain:p.source.chain,index:p.source.asset,hash:id('block'),position:-amount}
  assert.equal(bookFills(p,r,b.fills,a,l).phase,'PARTIAL')
  assert.throws(()=>bookFills(p,r,b.fills,a,{...l,position:0}),/POSITION_UNCONFIRMED/)
  await assert.rejects(recovered.lookupIOC(p.source.chain,p.roles.treasury,cloid,{id:h,stamp}),/WRONG_IOC/)
  await assert.rejects(recovered.lookupIOC(p.source.chain+1,account,cloid,{id:h,stamp}),/WRONG_IOC/)
  assert.equal(seen.length,2)
 })
 test('235 '+key+' Operator grants and revocations remain separate wallet actions',()=>{
  const cfg=configuration(p)
  const s={verified:true,...p,...p.roles,...p.limits,block:{hash:id('b'),number:'0x1',timestamp:'0x64'},active:ZeroHash,
   pending:0,operator:ZeroAddress,epoch:1,roleEpoch:1}
  const terms={orderCapWei:String(amount),expiresAtSeconds:900,szDecimals:2}
  assert(!cfg.granted&&!cfg.maySign&&!cfg.maySend)
  const abi=new Interface(['function configure(address,uint64,uint128)'])
  if(key==='mainnet'){
   const x=prepare(p,s,terms,100000)
   assert(x.reviewOnly&&!cfg.granted&&!cfg.maySign&&!cfg.maySend)
   assert.deepEqual([...abi.decodeFunctionData('configure',x.tx.data)],[p.roles.operator,900n,amount])
  }else{
   assert(BigInt(p.limits.dailyLimit)<amount)
   assert.throws(()=>prepare(p,s,terms,100000),/OPERATOR_BOUNDS/)
  }
  assert.throws(()=>prepare(p,s,{...terms,szDecimals:18,orderCapWei:'1'},100000),/OPERATOR_BOUNDS/)
  assert.throws(()=>revoke(p,s,100000),/CHANGED_MANDATE/)
  const u=revoke(p,{...s,operator:p.roles.operator,pending:1n},100000)
  assert(u.reviewOnly&&u.pendingRecovery)
  assert.deepEqual([...abi.decodeFunctionData('configure',u.tx.data)],[ZeroAddress,0n,0n])
  assert.throws(()=>prepare(p,s,{...terms,expiresAtSeconds:100},100000),/OPERATOR_BOUNDS/)
 })
}
test('235 exchange status alone cannot prove a fill or unlock a pending hedge',()=>{
 const p=plans.mainnet
 for(const bad of [[],[fill,fill],[{...fill,px:'68'}],[{...fill,side:'B'}],[{...fill,time:3201}],[{...fill,tid:null}],
  [{...fill,sz:'0.011'}],[{...fill,oid:12}],Array(500).fill(fill)])assert.throws(()=>match(p,bad,h,open,stamp))
 for(const status of ['open','unknownOid','filled','iocCancelRejected'])
  assert.throws(()=>match(p,[fill],h,{...open,status},stamp))
 assert.throws(()=>match(p,[fill],id('replacement'),open,stamp))
})
test('235 full buy fills retain exact units and journal id',()=>{
 const a={...open,status:'filled',order:{...open.order,side:'B',limitPx:'69',sz:'0'}}
 const x=match(plans.testnet,[{...fill,side:'B',sz:'0.02'}],h,a,stamp)
 assert.equal(x.fills[0].size,String(amount*2n))
 assert.equal(x.id,h)
})
