'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const G=require('../v5/gas233a.cjs'),Fees=require('../v5/fees233a.cjs'),T=require('../v5/treasury23.cjs')
const R=require('../v5/recovery233a.cjs'),{explain}=require('../v5/diagnostics232a.cjs')
const p=require('../v5/manifest23.json'),a=p.actions[3],hex=E.toQuantity
const tx={from:a.from,to:a.to,chainId:hex(p.chain),nonce:hex(a.nonce),value:'0x0',data:a.data}
const q=(gas=52000,price=100000000,base=100000000)=>({gas,price,base,balance:'1000000000000000000'})
const live=[q(),q()],fees={feeWei:'0'}
function sample(views=live,opts={mode:'eip1559'},last){
 const gasPlan=G.quote(p,3,fees,views,opts,last)
 return {tx:{...tx,...gasPlan.fields},gasPlan}
}
const signed=E.Wallet.createRandom()
async function proof(type=2){
 const dynamic=type===2
 const req={type,chainId:p.chain,nonce:+a.nonce,gasLimit:70000n,to:a.to,data:a.data,value:0,
  ...(dynamic?{maxFeePerGas:120000000n,maxPriorityFeePerGas:10n}:{gasPrice:100000010n})}
 const raw=E.Transaction.from(await signed.signTransaction(req))
 const detail={type:hex(type),gas:hex(req.gasLimit),gasPrice:hex(100000010),r:raw.signature.r,
  s:raw.signature.s,v:type?raw.signature.yParity:raw.signature.networkV,accessList:raw.accessList,
  ...(dynamic?{maxFeePerGas:'120000000',maxPriorityFeePerGas:'0x0a'}:{})}
 const receipt={gasUsed:'52000',effectiveGasPrice:'100000010'}
 const read=(t=detail,r=receipt)=>({...Fees.evidence(3,r,t),base:100000000n})
 return {detail,receipt,read,pair:(x,y=read())=>Fees.paired(p,3,raw.hash,x,y)}
}
for(const type of [0,1,2])test('233a omitted gas, different RPC projections, signed transaction type '+type,async()=>{
 const {detail,read,pair}=await proof(type)
 const x=pair(read({...detail,gas:null,type:undefined,maxFeePerGas:null,maxPriorityFeePerGas:null}))
 assert.equal(x.type,type);assert.equal(x.gasLimit,'70000')
 assert.equal(x.effectiveWei,'100000010');assert.equal(x.maxWei,type===2?'120000000':'100000010')
 assert.equal(x.feeWei,'5200000520000')
})
test('233a type 2 gasPrice may project effective or maximum, never count the latter as paid',async()=>{
 const {detail,read,pair,receipt}=await proof()
 assert.equal(pair(read({...detail,gasPrice:detail.maxFeePerGas})).feeWei,'5200000520000')
 assert.equal(pair(read({...detail,gas:null,gasLimit:'70000',gasPrice:null},{...receipt,gasUsed:'0XCB20'})).gasLimit,'70000')
 assert.throws(()=>read({...detail,gasLimit:70001}),/GAS_EVIDENCE_CONFLICT/)
})
test('233a missing effective price requires corroborated receipt, signed fields and a base fee',async()=>{
 const {read,pair,receipt}=await proof()
 const x=read(undefined,{...receipt,effectiveGasPrice:null})
 assert.equal(pair(x).effectiveWei,'100000010')
 assert.throws(()=>pair(x,x),/UNPROVEN_GAS_FIELDS/)
 assert.throws(()=>pair({...x,base:null},{...read(),base:null}),/UNPROVEN/)
 assert.throws(()=>read(undefined,{...receipt,gasUsed:null}),/BAD_GAS/)
})
for(const [key,value] of Object.entries({gas:70001n,price:100000011n,tip:12n,max:120000001n,kind:1n,used:51999n,
 base:100000001n,gp:100000090n}))test('233a distinct '+key+' is a blocking fee conflict',async()=>{
 const {read,pair}=await proof()
 assert.throws(()=>pair({...read(),[key]:value}),e=>e.message==='GAS_EVIDENCE_CONFLICT'&&explain(e).includes('Step 4'))
})
test('233a missing envelope cannot launder a changed cap or unprovable signature',async()=>{
 const {read,pair}=await proof(),v=read()
 assert.throws(()=>pair({...v,max:null},{...v,max:v.max+1n}),/UNPROVEN/)
 assert.throws(()=>pair({...v,tip:null,sig:{}},{...v,sig:{}}),/UNPROVEN/)
 assert.throws(()=>pair({...v,price:v.price+1n},{...v,price:v.price+1n}),/GAS_EVIDENCE_CONFLICT/)
})
test('233a BigInt conversion accepts precise quantities only',()=>{
 for(const x of ['',true,'-1','2.3','1e9',{},'0x',' ',Number.MAX_SAFE_INTEGER+1,1n<<256n])assert.throws(()=>Fees.uint(x))
 assert.equal(Fees.uint('0000000000'),0n);assert.equal(Fees.uint('0xABC'),2748n)
})
test('233a EIP-1559 and legacy are mutually exclusive and only the live premium is offered',()=>{
 const typed=sample([q(),q(53000,100000003)]),legacy=sample(live,{mode:'legacy'})
 const hand=T.handoff(p,3,typed.tx,typed.gasPlan)
 assert.equal(hand.tip,'3');assert.equal(hand.estimate,53000);assert.equal(hand.price,p.priceCapWei)
 assert.equal(typed.tx.gasPrice,undefined)
 assert.equal(T.handoff(p,3,legacy.tx,legacy.gasPlan).price,'100000000')
 assert.equal(legacy.tx.maxFeePerGas,undefined)
 for(const patch of [{gasPrice:'0x1'},{maxPriorityFeePerGas:hex(130000000)},{maxFeePerGas:hex(120000001)},
  {nonce:'0x1'},{value:'0x1'},{data:'0xab'},{gas:hex(200001)},{type:'0x1'}])
  assert.throws(()=>T.handoff(p,3,{...typed.tx,...patch},typed.gasPlan))
})
test('233a EIP-1559 auto negotiates both base fees and an announced provider, with legacy fallback',()=>{
 assert.equal(sample(live,{mode:'auto',prefer1559:true}).gasPlan.model,'EIP-1559')
 const old=[q(52000,100000000,null),q(52000,100000000,null)]
 assert.equal(sample(old,{mode:'auto',prefer1559:true}).gasPlan.model,'Legacy')
 assert.throws(()=>sample(old),/EIP1559_UNAVAILABLE/)
 assert.throws(()=>sample([q(),q(52000,100000000,100000001)]),/BASE_FEE_CONFLICT/)
})
test('233a refreshed gas and fees may move both ways inside the reviewed scope',()=>{
 for(const mode of ['legacy','eip1559']){
  const initial=sample(live,{mode})
  const high=sample([q(53000,115000000),q(56000,114000000)],{mode},52000)
  const low=sample([q(49000,94000000,94000000),q(48000,94000000,94000000)],{mode},56000)
  assert(+G.refresh(initial,high).gas>+initial.tx.gas)
  assert(+G.refresh(high,low).gas<+high.tx.gas)
  assert.equal(high.gasPlan.price,115000000)
  assert.throws(()=>G.refresh(initial,{...high,tx:{...high.tx,data:'0x00'}}),/REVIEW_AGAIN/)
  assert.throws(()=>G.refresh(initial,sample(live,{mode,cap:119000000})),/REVIEW_AGAIN/)
 }
})
test('233a dynamic headroom reflects disagreement and last observed drift, bounded by the step',()=>{
 const quote=(a,b,last)=>+sample([q(a),q(b)],undefined,last).tx.gas
 assert(quote(60000,50000)>quote(60000,60000))
 assert(quote(60000,60000,45000)>quote(60000,50000))
 assert.equal(quote(199999,199999),a.gas)
 assert.throws(()=>quote(200001,199999),/GAS_LIMIT/)
})
test('233a accumulated paid fees bound worst case to the last wei',()=>{
 const needed=52000n*BigInt(p.priceCapWei),prior=G.budget(p)-needed
 const run=n=>G.quote(p,3,{feeWei:String(n)},live,{mode:'eip1559'})
 const exact=run(prior)
 assert.equal(+exact.fields.gas,52000)
 assert.equal(BigInt(exact.worstWei)+prior,G.budget(p))
 assert.throws(()=>run(prior+1n),/BUDGET/)
 assert.throws(()=>run(G.budget(p)),/BUDGET/)
 assert.throws(()=>T.handoff(p,3,{...tx,...exact.fields},{...exact,spentWei:String(prior+1n)}),/BUDGET/)
})
test('233a insufficient balance, unsafe price, increased limits and unsupported modes rejected',()=>{
 assert.throws(()=>sample([{...q(),balance:'0'},q()]),/INSUFFICIENT_BUDGET/)
 assert.throws(()=>sample([q(),q(52000,120000001)]),/GAS_LIMIT/)
 for(const choice of [{mode:'other'},{cap:120000001},{limit:200001},{limit:0},{cap:0},{cap:99999999}])
  assert.throws(()=>sample(live,choice),/GAS_LIMIT/)
})
test('233a the requested envelope and actual receipt remain distinct with type 2 wallet edits',async()=>{
 const {read,pair}=await proof(),s=sample()
 const req=T.handoff(p,3,s.tx,s.gasPlan),bill=pair(read())
 const list=require('../v5/testnet-history233.json').history.slice(0,3)
 const f=T.reconcileFees(p,[...list,{bill}],{3:req})
 assert.deepEqual(f.rows[3].changed,['GAS_LIMIT','PRIORITY_FEE'])
 assert.equal(f.rows[3].signedMaximumWei,'8400000000000')
 assert.equal(f.rows[3].requestedGas,req.gas);assert.equal(f.rows[3].estimate,52000)
})
const main={chain:99901,planHash:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',priceCapWei:'600000000',
 roles:{treasury:'0x228DD6CfE98D736B2EF5e21e3E9e520528549822'},limits:{nonce:'0'}}
test('233a three public hashes fill a missing prefix but never overwrite an uncertain or longer journal',()=>{
 const empty={hashes:[]},three=R.recover(main,empty,false),more={hashes:[...three.hashes,E.id('next')]}
 assert.deepEqual(three.hashes,["0x46c8a9749f7f297ceb31e31726ddd6e6ab3edb1f8430fb6e5834d87e6df75cc7","0xddfd85edf821f4a6fc33ee6afb93ed3d38ca0abc635cdc6db472ee61aa83d17c","0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55"])
 assert.equal(empty.hashes.length,0)
 assert.equal(R.recover(main,empty,true),empty)
 for(const j of [more,{...empty,uncertain:true},{hashes:[E.id('conflict')]}])assert.equal(R.recover(main,j,false),j)
 assert.deepEqual(R.recover(main,{hashes:three.hashes.slice(0,1)},false),three)
 assert.equal(R.recover(p,empty,false),empty)
 assert.equal(R.recover({...main,planHash:E.id('other')},empty,false),empty)
 assert.throws(()=>R.recover({...main,priceCapWei:'600000001'},empty,false),/SCOPE/)
})
test('233a historical acknowledgment covers only the exact price, gas, chain and hash',()=>{
 const bill={step:3,hash:R.recover(main,{hashes:[]},false).hashes[2],type:2,gasLimit:'161790',
  used:'106853',maxWei:'715100000',priorityWei:'10000',effectiveWei:'500010000'}
 assert(R.acknowledged(main,bill));assert(!R.acknowledged(p,bill))
 for(const field of ['hash','used','priorityWei','maxWei','gasLimit','effectiveWei'])
  assert(!R.acknowledged(main,{...bill,[field]:'0'}))
})

test('233a repeated finality lag polls only the slow cursor, then re-proves both receipts and canonical inclusion',async()=>{
 const h=E.id('fee lag'),now=1700000000000
 const b=i=>({number:hex(i),timestamp:hex(now/1000-200+i),hash:E.id(String(i)),transactions:i===120?[h]:[]})
 const blockHash=b(120).hash,blockNumber=hex(120),j={blockHash,blockNumber}
 const t={...j,from:p.roles.treasury,hash:h,nonce:17,chainId:p.chain,to:null,input:p.actions[0].data,value:'0x0',
  type:'0x0',gas:hex(11000000),gasPrice:hex(125000000)}
 const r={...j,status:'0x1',transactionHash:h,transactionIndex:'0x0',gasUsed:hex(8000000),effectiveGasPrice:t.gasPrice,
  contractAddress:p.amm,logs:p.actions[0].logs.map(x=>({...x,...j,address:p.amm,transactionHash:h}))}
 let cursor=100,reads=0,checks=0
 const rpc=[0,1].map(index=>async(queries,stage)=>{
  if(stage==='Finality progress')checks++
  return queries.map(([m,[tag]])=>{
   if(m==='eth_chainId')return hex(p.chain)
   if(m==='eth_getTransactionReceipt'){reads++;return r}
   if(m==='eth_getTransactionByHash')return t
   assert.equal(m,'eth_getBlockByNumber')
   return b(tag==='latest'?200:tag==='safe'?160:tag==='finalized'?(index?cursor:130):+tag)
  })
 })
 const inspect=()=>T.verifyHistory(p,[h],rpc,()=>now)
 await assert.rejects(inspect(),/FINALITY_NOT_VERIFIED/)
 assert.equal(reads,2)
 await assert.rejects(inspect(),/FINALITY_NOT_VERIFIED/)
 assert.equal(checks,1);assert.equal(reads,2)
 cursor=130
 const [entry]=await inspect()
 assert.equal(checks,2);assert.equal(reads,4)
 assert.equal(entry.bill.compliance,'DEVIATION')
 assert.equal(entry.bill.feeWei,'1000000000000000')
 assert.deepEqual(entry.bill.deviations,['SIGNED_GAS_LIMIT','SIGNED_PRICE_CAP','EFFECTIVE_PRICE'])
})
