'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const M=require('../v5/portable232.cjs'),I=require('../activation21/identities.cjs')
const F=require('../v5/fees233a.cjs'),H=require('../v5/fee-proof.cjs'),T=require('../v5/treasury23.cjs')
const {feeReceipt}=require('../../worker/guardian-receipt.cjs')
const Recovery=require('../v5/recovery233a.cjs')
const hex=E.toQuantity,clock=()=>1700000000000
function sample(chain){
 const signer=E.Wallet.createRandom(),network=chain===99901?'mainnet':'testnet'
 const roles=Object.fromEntries(I.roles.map(k=>[k,E.getAddress(E.id(network+k).slice(0,42))]))
 const input={...require('../v5/manifest23.json').limits,...roles,chain,nonce:chain===99901?'0':'17',treasury:signer.address}
 return {signer,p:M.generate(network,input,require('../v5/compiler232.json'),chain===99901?'600000000':'120000000')}
}
const block=n=>({number:hex(n),hash:E.id('block'+n),parentHash:E.id('block'+(n-1)),
 timestamp:hex(clock()/1000-300+n),transactions:[]})
async function record({p,signer},i,type=2){
 const a=p.actions[i],base=p.chain===99901?500000000n:100000000n
 const gasLimit=i<2?BigInt(a.gas+1):77915n
 const tip=10000n,max=i===6?base+10n:base+215100000n
 const price=type!==2||base+tip<max?base+tip:max
 const request={chainId:p.chain,type,to:a.to,nonce:+a.nonce,gasLimit,data:a.data,value:0,
  ...(type===2?{maxFeePerGas:max,maxPriorityFeePerGas:tip}:{gasPrice:price})}
 const signed=E.Transaction.from(await signer.signTransaction(request))
 const h=signed.hash,b={...block(110+i),transactions:[h],baseFeePerGas:hex(base)}
 const common={blockNumber:b.number,blockHash:b.hash,transactionIndex:'0x0',type:hex(type)}
 const tx={...common,hash:h,chainId:hex(p.chain),from:signed.from,to:a.to,input:a.data,value:hex(0),
  nonce:hex(a.nonce),gas:hex(gasLimit),gasPrice:hex(price),accessList:signed.accessList,
  r:signed.signature.r,s:signed.signature.s,v:type?signed.signature.yParity:signed.signature.networkV,
  ...(type===2?{maxFeePerGas:hex(max),maxPriorityFeePerGas:hex(tip)}:{})}
 const address=a.to||(i?p.mandate:p.amm)
 const r={...common,transactionHash:h,status:'0x1',gasUsed:hex(51550),effectiveGasPrice:hex(price),
  contractAddress:a.to?null:address,logs:a.logs.map(x=>({...x,...common,address,transactionHash:h}))}
 const f={...F.evidence(i,r,tx),base}
 return {h,b,tx,r,f,base,price}
}
for(const chain of [99801,99901]){
 const env=sample(chain),{p}=env
 for(const [i,step] of p.actions.entries())test(chain+' '+(i+1)+' '+step.name+' signed fee recovery on either EIP-1193 path',async()=>{
  const {r,b,h,f,price,base}=await record(env,i)
  const run=(a,c,proof=r)=>H.settle(p,i,h,a,c,b,[0,'0x0'],{feeProof:async k=>{
   assert.equal(k.hash,h);assert.equal(k.chain,chain);assert.equal(k.block,b.hash)
   return proof
  }})
  const bad={...f,price:base,gp:base}
  for(const paths of [[bad,f],[f,bad],[{...bad,price:f.max},f],[{...bad,price:0n},f]]){
   const result=await run(...paths)
   assert.equal(result.feeWei,String(price*51550n))
   assert.equal(result.projection.source,paths[0]===f?'Public RPC':'Wallet RPC')
   assert.equal(result.maxWei,String(f.max))
   assert.equal(result.deviations.includes('SIGNED_PRICE_CAP'),i!==6)
   assert.equal(result.deviations.includes('SIGNED_GAS_LIMIT'),i<2)
  }
  assert.equal((await run({...f,price:null},f)).effectiveWei,String(price))
  await assert.rejects(run(bad,f,{...r,gasUsed:'0x1'}),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run(bad,f,{...r,effectiveGasPrice:base}),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run(bad,f,{...r,blockHash:E.id('reorg')}),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run(bad,bad),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,tip:1n},f),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,max:f.max+1n},f),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,base:base+1n},f),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,gas:100000n},f),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,sig:{}},{...f,sig:{}}),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...bad,used:1n},f),/GAS_EVIDENCE_CONFLICT/)
 })
 for(const type of [0,1])test(chain+' signed gasPrice type '+type+' is immutable',async()=>{
  const {r,b,h,f,price,base}=await record(env,3,type)
  const run=a=>H.settle(p,3,h,a,f,b,[0,0],{feeProof:async()=>r})
  assert.equal((await run({...f,price:base})).effectiveWei,String(price))
  await assert.rejects(run({...f,gp:base}),/GAS_EVIDENCE_CONFLICT/)
  await assert.rejects(run({...f,price:base,gp:base}),/GAS_EVIDENCE_CONFLICT/)
 })
 test(chain+' complete pair verification, simultaneous projections, cache, reorg and failure isolation',async()=>{
  const all=await Promise.all(p.actions.map((_,i)=>record(env,i)))
  const hashes=all.map(x=>x.h)
  let services=0,changed=false,finality=260,conflict=false
  const provider=w=>async queries=>queries.map(([method,[arg]])=>{
   if(method==='eth_chainId')return hex(p.chain)
   if(method==='eth_getBlockByNumber'){
    const n=arg==='latest'?300:arg==='finalized'?finality:arg==='safe'?285:+arg
    if(n>=110&&n<118){
     const b=all[n-110].b
     return changed&&n===113?{...b,hash:E.id('changed')}:b
    }
    return block(n)
   }
   const {r,tx,base}=all[hashes.indexOf(arg)]
   if(method==='eth_getTransactionByHash')return tx
   assert.equal(method,'eth_getTransactionReceipt')
   return w?{...r,effectiveGasPrice:String(base)}:r
  })
  const paths=[provider(true),provider(false)],msgs=[]
  const inspect=()=>T.verifyHistory(p,hashes,paths,clock,{onFeeRead:(s,i)=>{msgs[i]=s},feeProof:async k=>{
   services++
   const i=hashes.indexOf(k.hash)
   return conflict&&i===3?{...all[i].r,status:0}:all[i].r
  }})
  finality=116
  await assert.rejects(inspect(),/FINALITY_NOT_VERIFIED/)
  assert.equal(services,0)
  finality=260;conflict=true
  await assert.rejects(inspect(),/GAS_EVIDENCE_CONFLICT/)
  assert.equal(services,4)
  conflict=false
  const bills=await inspect()
  assert.equal(services,12)
  const total=all.reduce((n,x)=>n+x.price*51550n,0n)
  assert.equal(T.reconcileFees(p,bills).feeWei,String(total))
  for(let i=0;i<8;i++)assert(msgs[i].includes('Step '+(i+1)+' · '+p.actions[i].name))
  bills[3].bill.feeWei='1'
  assert.equal(T.reconcileFees(p,await inspect()).feeWei,String(total))
  assert.equal(services,12)
  changed=true
  await assert.rejects(inspect(),/REORG/)
  T.invalidate(paths);changed=false
  await inspect()
  assert.equal(services,20)
 })
}
test('bounded fee lookup isolates networks, methods and query parameters',async t=>{
 const count=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const u=new URL(url),tx=u.searchParams.get('txhash')
  assert.equal(u.protocol,'https:');assert.equal(u.searchParams.get('action'),'eth_getTransactionReceipt')
  assert.deepEqual(opts.headers,{accept:'application/json'});count.push(u.host)
  return Response.json({result:{transactionHash:tx,blockHash:E.id('block'),transactionIndex:'0x1',
   status:'0x1',blockNumber:'0x2',gasUsed:'0x1',effectiveGasPrice:'0x3',extra:'private'}})
 })
 const root='https://preview.invalid/api/v5/fee-receipt?',h=E.id('test')
 const url='network=mainnet&hash='+h
 for(const q of [url+'&url=x',url+'&hash='+h,'network=other&hash='+h,'network=mainnet&hash=0x1','network=__proto__&hash='+h])
  assert.equal((await feeReceipt(new Request(root+q))).status,400)
 assert.equal((await feeReceipt(new Request(root+url,{method:'POST'}))).status,400)
 for(const net of ['mainnet','mainnet','testnet']){
  const res=await feeReceipt(new Request(root+'network='+net+'&hash='+h))
  assert.equal(res.status,200)
  assert(!(await res.text()).includes('private'))
 }
 assert.deepEqual(count,['elysium.kinetiq.xyz','testnet.elysium.kinetiq.xyz'])
})
test('Mainnet: signed historical limits stay outside policy even after acknowledgment',()=>{
 const m=require('../evidence/phase233a.json').mainnet,archive=require('../evidence/deployment-acknowledgments.json')
 const p={chain:m.chain,planHash:m.plan,roles:{treasury:m.treasury},limits:{nonce:'0'},priceCapWei:m.priceCeilingWei,
  actions:[null,null,null,{dataHash:m.step4.dataHash}]}
 const row={...archive.receipts.at(-1),type:2,step:4}
 assert(Recovery.acknowledged(p,row))
 assert(!Recovery.acknowledged(p,{...row,maxWei:'600000000'}))
 assert.deepEqual(Recovery.recover(p,{hashes:[]},false).hashes,archive.receipts.map(x=>x.hash))
 assert.equal(Recovery.recover(p,{hashes:[],uncertain:true},false).hashes.length,0)
 assert.equal(Recovery.recover(p,{hashes:[]},true).hashes.length,0)
 const bill=F.bill({...p,actions:[null,null,null,{gas:200000}]},3,row.hash,{kind:2n,gas:77915n,used:51550n,
  price:500010000n,max:715100000n,tip:10000n})
 assert.deepEqual(bill.deviations,['SIGNED_PRICE_CAP'])
 assert.equal(bill.feeWei,'25775515500000')
})

const {explain}=require('../v5/diagnostics232a.cjs')
for(const chain of [99801,99901]){
 const env=sample(chain),{p}=env
 test(chain+' exact 1559 accounting for any priority, including clamping and values outside Number precision',()=>{
  for(const base of [0n,100000000n,500100000n,2n**91n])for(const tip of [0n,1n,2n,9999n,10000n,9007199254740993n]){
   const max=base+tip+100n
   assert.equal(F.effective1559(String(base),hex(max),tip),base+tip)
   if(base>=tip)assert.equal(F.effective1559(base,base+tip/2n,tip),base+tip/2n)
  }
  for(const x of [[3n,2n,1n],[1n,2n,3n],[1n,2n,-1n],[1.5,2n,1n]])assert.throws(()=>F.effective1559(...x),/BAD_GAS_EVIDENCE/)
 })
 for(const tip of [1n,7n,10000n,123456789n])test(chain+' all steps, base-only wallet receipt, exact priority '+tip,async()=>{
  const base=chain===99901?500100000n:100000000n,max=base+215100000n,used=118207n,price=base+tip
  for(const [i,a] of p.actions.entries()){
   const gas=BigInt(a.gas)
   const signed=E.Transaction.from(await env.signer.signTransaction({type:2,chainId:chain,nonce:+a.nonce,to:a.to,
    value:0,data:a.data,gasLimit:gas,maxFeePerGas:max,maxPriorityFeePerGas:tip}))
   const h=signed.hash,b={...block(110+i),baseFeePerGas:hex(base),transactions:[h]}
   const f={gas,base,tip,gp:price,price,max,used,kind:2n,sig:{...signed.signature.toJSON(),accessList:[]}}
   const wrong={...f,price:base}
   const x={transactionHash:h,transactionIndex:0,blockNumber:b.number,blockHash:b.hash,status:1,
    effectiveGasPrice:hex(price),gasUsed:String(used)}
   const check=opts=>H.settle(p,i,h,wrong,f,b,[0,0],opts)
   const bill=await check({feeProof:async()=>x})
   assert.equal(bill.feeWei,String(used*price))
   assert.equal(bill.projection.walletWei,String(base))
   assert.equal(bill.projection.publicWei,String(price))
   assert.equal(bill.projection.source,'Wallet RPC')
   assert.deepEqual(bill.deviations,price>BigInt(p.priceCapWei)?['SIGNED_PRICE_CAP','EFFECTIVE_PRICE']:['SIGNED_PRICE_CAP'])
   assert.equal(bill.priorityWei,String(tip))
   await assert.rejects(check({feeProof:async()=>({...x,effectiveGasPrice:price-1n}),
    debitRead:async()=>assert.fail('contradictory explorer evidence must not be bypassed')}),/GAS_EVIDENCE_CONFLICT/)
   if(i!==6)continue
   const prev=block(115),head=block(128),debit=used*price,nonce=BigInt(a.nonce)
   let difference=0n
   const checkpoint=async()=>({chain,source:'Alchemy',scope:'HISTORICAL_ONLY',maySign:false,writes:0,finalized:head})
   const debitRead=async q=>q.length===2?[prev,b]:[chain,prev,b,head,debit+3n+difference,nonce,3n,nonce+1n]
   const fallback={feeProof:async()=>null,debitRead,checkpoint}
   await assert.rejects(check({...fallback,checkpoint:async()=>({...await checkpoint(),finalized:prev})}),e=>{
    assert.match(explain(e),/Step 7.*Alchemy finalized block 115 is behind inclusion 116/)
    assert.doesNotMatch(explain(e),/records disagree/);return true
   })
   await assert.rejects(check({...fallback,checkpoint:async()=>null}),e=>/checkpoint unavailable/.test(explain(e)))
   const recovered=await check(fallback)
   assert.equal(recovered.feeWei,bill.feeWei)
   difference=-1n
   await assert.rejects(check(fallback),/GAS_EVIDENCE_CONFLICT/)
   await assert.rejects(check({...fallback,debitRead:async()=>{throw Error('RPC_THROTTLED')}}),/RPC_THROTTLED/)
  }
 })
}
test('recovery hints for seven receipts preserve a divergent, uncertain or longer journal and never change compliance',()=>{
 const archive=require('../evidence/deployment-acknowledgments.json')
 const rows=archive.receipts.concat(archive.additionalReceipts)
 const p={chain:archive.chain,planHash:archive.planHash,roles:{treasury:'0x228DD6CfE98D736B2EF5e21e3E9e520528549822'},
  limits:{nonce:'0'},priceCapWei:'600000000',actions:rows.map(r=>({dataHash:r.dataHash,gas:200000}))}
 const hashes=rows.map(x=>x.hash),empty={hashes:[]}
 assert.equal(hashes.length,7)
 assert.deepEqual(Recovery.recover(p,empty,false).hashes,hashes)
 for(const j of [{hashes:[...hashes,E.id('extra')]},{hashes:[E.id('other')]},{...empty,uncertain:true},{hashes}]){
  assert.equal(Recovery.recover(p,j,false),j)
 }
 assert.equal(Recovery.recover(p,empty,true),empty)
 for(const [i,x] of rows.entries()){
  if(i<4)continue
  const bill=F.bill(p,i,x.hash,{kind:2n,gas:BigInt(x.gasLimit),used:BigInt(x.used),price:BigInt(x.effectiveWei),
   max:BigInt(x.maxWei),tip:BigInt(x.priorityWei)})
  assert(Recovery.acknowledged(p,bill))
  assert.deepEqual(bill.deviations,['SIGNED_PRICE_CAP'])
  assert.equal(bill.compliance,'DEVIATION')
  assert(!Recovery.acknowledged(p,{...bill,effectiveWei:String(BigInt(bill.effectiveWei)-1n)}))
  const other=structuredClone(p)
  other.actions[i].dataHash=E.id('changed')
  assert(!Recovery.acknowledged(other,bill))
  assert.deepEqual(Recovery.recover(other,empty,false).hashes,hashes.slice(0,i))
 }
})
