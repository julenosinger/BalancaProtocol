'use strict'
const assert=require('node:assert/strict'),test=require('node:test')
const E=require('../../vault/node_modules/ethers'),{fixture}=require('./operation-fixture232.cjs')
const {request}=require('../../vault/permit-ui234a.cjs'),{verify}=require('../../vault/reconcile234a.cjs')
const {aggregate}=require('../v5/operations232.cjs')
const {quote}=require('../../worker/v5quote232.mjs')
const {event,receipt}=require('../../vault/operation-log.cjs')
const {copy}=require('../v5/quorum23.cjs')
const {draft}=require('../v5/mandate234a.cjs')
const {review}=require('../v5/admin232.cjs')
const pair={purpose:'RECONCILE_ATOMIC',buy:0,size:'0',min_out:'0',max_in:'0'}
function browser(x){
 const {s,p}=x
 return {...s,plan:p,c:{chain:p.chain},a:{address:p.amm},lastHyperHeight:0n,firstAt:0n,base:s.baseLedger,
  sequence:BigInt(s.sequence),b:{time:+s.block.timestamp*1000,tag:s.block.number,hash:s.block.hash}}
}
for(const [op,quantity,price,bound] of [['sell','0.0005','0.03','30000'],['buy','0,0005','0,04','40000'],['pair','','','0']]){
 test('234A wallet '+op+' exact scope and explicit wallet review',async()=>{
  const x=await fixture({network:'mainnet'}),{p,people}=x
  const r=request(browser(x),p.roles.treasury,op,quantity,price,0n)
  assert.equal(op==='buy'?r.max_in:r.min_out,bound)
  const cp={height:1,hash:E.id('pin')},st={epoch:1,generation:0}
  const d=draft(p,cp,st,r,Date.now(),120)
  const wallet={request:async({method,params})=>{
   if(method==='eth_accounts')return [p.roles.treasury]
   if(method==='eth_chainId')return E.toQuantity(p.chain)
   assert.equal(method,'eth_signTypedData_v4')
   const {domain,types,message}=JSON.parse(params[1])
   delete types.EIP712Domain
   return people.treasury.signTypedData(domain,types,message)
  }}
  assert.equal((await review(wallet,p,d)).request.signature.length,132)
  await assert.rejects(review(wallet,p,{...d,request:{...r,trader:p.roles.account}}),/REVIEW_AGAIN/)
  assert.throws(()=>draft(p,cp,st,r,Date.now(),301),/EXPIRY/)
  await assert.rejects(review({request:async()=>{throw Object.assign(Error('rejected'),{code:4001})}},p,d),/rejected/)
 })
}
test('234A wallet refuses unsupported precision, paused state, insufficient available liquidity',async()=>{
 const x=await fixture({network:'mainnet'}),s=browser(x),fn=(q,n='0.04')=>request(s,x.p.roles.treasury,'buy',q,n,0n)
 assert.throws(()=>fn('0.0005','0.0000001'),/decimals/)
 assert.throws(()=>fn('0.0000000000000000001'),/decimals/)
 s.base.available=0n
 assert.throws(()=>fn('0.0005'),/LIQUIDITY/)
 s.paused=true
 assert.throws(()=>fn('0.0005'),/MARKET_PAUSED/)
})
test('234A two-party reconcile · scoped response · checkpoint, nonce and finality',async()=>{
 const x=await fixture({network:'mainnet',policy:pair}),{p}=x,s=browser(x)
 const result=await aggregate(x.args),url='https://preview.example'
 const req=new Request(url+'/api/v5/reconcile',{method:'POST',headers:{origin:url,'Content-Type':'application/json'},
  body:JSON.stringify({chain:p.chain,planHash:p.planHash,trader:s.trader,buy:false,size:'0'})})
 const service={health:async()=>({active:true,grant:x.g.grant_id,chain:p.chain,planHash:p.planHash,expires:Date.now()+10000}),
  quote:async({intent})=>{assert.equal(intent.purpose,pair.purpose);return {...result,extra:'private'}}}
 const body=await (await quote(req,{V5_MAINNET:service},{plans:{mainnet:p}})).json()
 assert(!body.extra&&body.signatures.length===2)
 const v=verify(s,s.trader,body,0n,x.clock())
 assert.throws(()=>verify(s,s.trader,body,1n,x.clock()),/changed/)
 assert.throws(()=>verify(s,s.trader,body,0n,v.until),/Expired/)
 const wrong=copy(body)
 wrong.signatures.reverse()
 assert.throws(()=>verify(s,s.trader,wrong,0n,x.clock()),/mismatch/)
 const info=body.pair.info.evidence,read=body.pair.read.evidence
 const row={kind:'reconcileAtomic',amm:p.amm,chain:p.chain,hash:E.id('tx'),revision:'5',nonce:0,tx:{from:s.trader,to:p.amm,value:'0x0',data:'0x1234'},
  atomic:{id:'0x',scope:v.scope,sequence:'2',info,read,nonce:'0',mandate:p.mandate}}
 const a=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
 const emitted=a.encodeEventLog(a.getEvent('Checkpoint'),[v.scope,2,info,read])
 const r={to:p.amm,from:s.trader,blockHash:E.id('block'),blockNumber:'0x20',status:'0x1',transactionHash:row.hash,logs:[]}
 const tx={...r,input:row.tx.data,chainId:p.chain,nonce:'0x0',hash:row.hash,value:'0x0'}
 r.logs=[{...emitted,address:p.amm,transactionHash:row.hash,blockHash:r.blockHash}]
 assert(event(row,r))
 assert(!event(row,{...r,logs:[{...r.logs[0],removed:true}]}))
 const raw=async(m,[arg]=[])=>{
  if(m==='eth_chainId')return E.toQuantity(p.chain)
  if(m==='eth_getTransactionReceipt')return r
  if(m==='eth_getTransactionByHash')return tx
  if(m==='eth_getBlockByNumber')return {number:r.blockNumber,hash:r.blockHash,timestamp:'0x10'}
  if(m==='eth_call'){
   if(arg.to===p.mandate)return E.toBeHex(2,32)
   const name=a.parseTransaction({data:arg.data}).name
   return a.encodeFunctionResult(name,[{revision:7,hedgeMandate:p.mandate,nonces:1}[name]])
  }
  assert.fail(m)
 }
 const final=await receipt(raw,row)
 assert(final.finalized&&final.included)
 assert.deepEqual(final.settlement,{revision:'7',nonce:'1',sequence:'2'})
})
test('234A Operator template has no rights, no sub-lot cap and no cross-network activation',()=>{
 const {configuration,prepare}=require('../v5/operator234a.cjs')
 const {mainnet:p,testnet:t}=require('../v5/runtime234.cjs').plans()
 const config=configuration(p)
 assert(!config.granted&&!config.maySign&&!config.maySend)
 assert.notEqual(config.operator,configuration(t).operator)
 const now=Date.now(),s={...p.roles,...p.limits,epoch:1,roleEpoch:1,pending:0,active:E.ZeroHash,operator:E.ZeroAddress,
  planHash:p.planHash,amm:p.amm,mandate:p.mandate,verified:true,chain:p.chain,
  block:{timestamp:E.toQuantity(Math.floor(now/1000)),number:'0x1234',hash:E.id('local')}}
 const terms={orderCapWei:'10000000000000000',szDecimals:2,expiresAtSeconds:Math.floor(now/1000)+120}
 const a=prepare(p,s,terms,now)
 assert(a.reviewOnly&&a.tx.from===p.roles.treasury&&a.tx.to===p.mandate&&a.tx.value==='0x0')
 assert.throws(()=>prepare(t,s,terms,now),/CHANGED/)
 for(const cap of ['1','1000000000000000000','0'])assert.throws(()=>prepare(p,s,{...terms,orderCapWei:cap},now),/BOUNDS/)
})
