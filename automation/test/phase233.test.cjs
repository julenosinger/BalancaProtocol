'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {toQuantity:hex}=E
const p=require('../v5/manifest23.json'),archive=require('../v5/testnet-history233.json')
const T=require('../v5/treasury23.cjs'),{anchor,address}=require('../v5/anchor233.cjs')
const {constraints,stress}=require('../v5/readiness233.cjs')
const A=require('../../vault/atomic232.cjs')
const {fixture}=require('./operation-fixture232.cjs'),O=require('../v5/operations232.cjs')
// Recreate RPC shapes from the published evidence. These tests never submit a transaction.
function step(i){
 const {bill:b,hash:blockHash,height,tx:hash}=archive.history[i],a=p.actions[i]
 const blockNumber=hex(height),at={blockNumber,blockHash},contractAddress=a.to?null:i?p.mandate:p.amm
 const tx={...at,from:a.from,to:a.to,hash,value:'0x0',chainId:hex(p.chain),type:'0x2',nonce:hex(a.nonce),
  input:a.data,gas:hex(b.gasLimit),maxFeePerGas:hex(b.maxWei),maxPriorityFeePerGas:hex(b.priorityWei)}
 const receipt={...at,transactionHash:hash,status:'0x1',contractAddress,gasUsed:hex(b.used),effectiveGasPrice:hex(b.effectiveWei),
  logs:a.logs.map(l=>({...at,...l,address:a.to||contractAddress,transactionHash:hash}))}
 return [p,i,hash,receipt,tx]
}
for(let i=0;i<8;i++)test('233 finalized transaction '+(i+1)+' preserves compliance separately',()=>{
 const args=step(i),b=T.assessReceipt(...args)
 assert.deepEqual(b,archive.history[i].bill)
 if([0,1,7].includes(i))assert.throws(()=>T.inspectReceipt(...args),/GAS_OUT_OF_SCOPE/)
 else assert.equal(T.inspectReceipt(...args).compliance,'WITHIN_SCOPE')
})
test('233 fees do not silently net an incident against unused budget',()=>{
 const {rows,...fees}=T.reconcileFees(p,archive.history)
 assert.deepEqual(fees,archive.gas);assert.deepEqual(fees.incidents,[1,2,8])
 assert.equal(fees.feeWei,'1252993080000000')
 assert.equal(fees.excessPriceWei,'691060000000')
 assert.equal(rows[7].handoff,'UNKNOWN')
 assert.equal(rows[7].feeWei,'8983780000000')
 assert.deepEqual(rows[7].deviations,['SIGNED_PRICE_CAP','EFFECTIVE_PRICE'])
})
const a=p.actions[7],intent={from:a.from,to:a.to,data:a.data,chainId:hex(p.chain),value:'0x0',
 nonce:hex(a.nonce),gas:hex(90000),gasPrice:hex(p.priceCapWei)}
test('233 compare signed envelope with recorded request, no attribution without evidence',()=>{
 const f=T.reconcileFees(p,archive.history,{7:T.handoff(p,7,intent)})
 assert.deepEqual(f.rows[7].changed,['GAS_LIMIT','FEE_CAP','FEE_MODEL'])
 assert.equal(f.rows[7].compliance,'DEVIATION')
 assert.throws(()=>T.reconcileFees(p,archive.history,{7:{...T.handoff(p,7,intent),planHash:E.ZeroHash}}))
})
for(const [key,v] of Object.entries({nonce:'0x19',gasPrice:hex(130000000),gas:hex(a.gas+1),data:'0x',value:'0x1',
 chainId:hex(99901),maxFeePerGas:'0x0'}))test('233 modified handoff rejected · '+key,()=>{
 assert.throws(()=>T.handoff(p,7,{...intent,[key]:v}),/BAD_HANDOFF|GAS_LIMIT/)
})
for(const [key,v] of Object.entries({chainId:hex(99901),nonce:'0x21',input:'0x',from:p.roles.verifier,blockHash:E.ZeroHash,
 gas:'0x10',maxFeePerGas:hex(120000000)}))test('233 invalid proof cannot be treated as a historical fee exception · '+key,()=>{
 const x=step(7);x[4][key]=v;assert.throws(()=>T.assessReceipt(...x),/TRANSACTION_MISMATCH|BAD_GAS_EVIDENCE/)
})
test('233 removed log or reverted transaction never reconciles',()=>{
 const x=step(0);x[3].logs[0].removed=true
 assert.throws(()=>T.assessReceipt(...x),/EVENT_MISMATCH/)
 x[3].status='0x0';assert.throws(()=>T.assessReceipt(...x),/TRANSACTION_MISMATCH/)
})
test('233 V5 Activity binds every hash to the right deployment step',()=>{
 const h=A.deploymentEvents(p,archive.hashes,archive.history)
 assert.equal(h.length,8);assert.equal(h[0].tx,archive.hashes[7])
 assert.equal(JSON.parse(h[0].body).fields.gasPolicy,'DEVIATION')
 assert.throws(()=>A.deploymentEvents(p,[...archive.hashes].reverse(),archive.history),/archive mismatch/)
})
const header={number:'0x91',hash:E.id('head'),parentHash:E.id('parent')}
function arb(id,parent=header.parentHash){
 const word=n=>E.toBeHex(n,32)
 const codes=Object.fromEntries(Object.entries({'arbBlockNumber()':word(145),'arbChainID()':word(id),
  'arbOSVersion()':word(116),'arbBlockHash(uint256)':parent}).map(([k,v])=>[E.id(k).slice(0,10),v]))
 return async(m,[q,b])=>{
  if(m==='eth_getBlockByNumber')return {number:q,hash:header.parentHash}
  assert.equal(m,'eth_call');assert.equal(q.to,address);assert.equal(b,header.number)
  return codes[q.data.slice(0,10)]
 }
}
for(const chain of [99801,99901]){
 test('233 ArbSys state bound to its parent on '+chain,async()=>{
  assert.equal((await anchor(arb(chain),chain,header)).parent,header.parentHash)
  await assert.rejects(anchor(arb(chain,E.id('fork')),chain,header),/ARBSYS_FORK/)
  await assert.rejects(anchor(arb(chain===99801?99901:99801),chain,header),/ARBSYS_IDENTITY/)
 })
 test('233 risk specific to side, chain and release '+chain,()=>{
  const s={c:{chain},a:{address:'A'},arb:{id:String(chain),height:'145'},b:{height:145},base:{available:5n},quote:{available:1n},
   paused:false,maxSize:3n,economicExposure:5n,minInventory:0n,maxInventory:10n,maxSkew:10n,target:4n,pending:0n,active:0n,minMargin:10n}
  const x={chain,market:{address:'A'},matched:true,position:0n,free:0n,freshInfo:true,mark:99n,oracle:100n}
  assert.deepEqual(constraints(s,true,1n,x),[])
  assert.deepEqual(constraints(s,false,1n,x),['Insufficient margin for increased exposure'])
  assert.deepEqual(constraints(s,true,1n,{...x,mark:98n}),['Mark / oracle gap above 1%'])
  assert.deepEqual(constraints(s,true,1n,{...x,mark:98n,chain:1}),[])
  assert.deepEqual(constraints({...s,paused:true,base:{available:0n}},true,1n,x),['Market paused','Insufficient WHYPE reserve'])
 })
}
test('233 market benchmark is time-bound, Mainnet-only and never substitutes a trading price',async()=>{
 const {benchmark}=await import('../../worker/stress233.mjs')
 const x=await benchmark(async()=>Response.json({hyperliquid:{usd:50,usd_24h_change:-7.5,last_updated_at:100}}),100001)
 assert.equal(stress(99801,x,0n,1n,101000),null)
 assert.equal(stress(99901,x,0n,1n,220000),null)
 assert.deepEqual(stress(99901,x,48n*10n**18n,-(10n**18n),101000),{px:50n*10n**18n,diff:true,shock:1000,loss:5000000n})
 assert.equal(await benchmark(async()=>Response.json({hyperliquid:{usd:2,usd_24h_change:0,last_updated_at:100}}),230000),null)
})
test('233 signer failure waits for peers and resumes only the original authorization',async()=>{
 const x=await fixture(),initial=x.services.reporter.seal,peer=x.services.verifier.seal
 x.services.reporter={...x.services.reporter}
 x.services.verifier={...x.services.verifier}
 let settled=false
 x.services.reporter.seal=async()=>{throw Error('lost reply')}
 x.services.verifier.seal=async v=>{await new Promise(r=>setTimeout(r,15));const s=await peer(v);settled=true;return s}
 await assert.rejects(O.aggregate(x.args),/lost reply/);assert(settled)
 x.services.reporter.seal=initial
 const resume=await x.j.resume(x.s)
 assert.equal((await O.aggregate({...x.args,resume})).signatures.length,4)
 x.controls.witness.emergency_stop=1
 await assert.rejects(O.aggregate({...x.args,resume}),/STOP/)
})
test('233 public route can never redirect a grant to a different plan or network',async()=>{
 const {quote}=await import('../../worker/v5quote232.mjs')
 const u='https://preview.example',request=(chain,planHash)=>new Request(u+'/api/v5/quote',{method:'POST',
  headers:{Origin:u,'Content-Type':'application/json'},body:JSON.stringify({chain,planHash,trader:a.from,buy:true,size:'1'})})
 const env={V5_TESTNET:{quote:()=>assert.fail('wrong delegation')}}
 assert.equal((await (await quote(request(99801,E.ZeroHash),env)).json()).error,'WRONG_RELEASE')
 assert.equal((await (await quote(request(99901,p.planHash),env)).json()).error,'NO_AUTHORIZED_QUORUM')
})
const {packageFor,pilotAmount}=require('../v5/activation233.cjs')
test('233 public preflight regenerates only the exact authorized package in memory',()=>{
 const {plan}=packageFor('testnet',archive)
 assert.deepEqual(plan.expectedRuntime,p.expectedRuntime)
 assert.equal(plan.amm,p.amm)
 assert.equal(plan.proofs,p.proofs)
 assert.equal(plan.mandate,p.mandate)
 assert.equal(plan.priceCapWei,p.priceCapWei)
})
test('233 Testnet receipts cannot seed a Mainnet activation',()=>{
 assert.throws(()=>packageFor('mainnet',archive),/WRONG_CHAIN/)
})
test('233 a substituted receipt cannot change the Treasury record',()=>{
 const altered=structuredClone(archive)
 altered.hashes[4]=E.id('wrong hash')
 altered.history[4].tx=altered.hashes[4]
 assert.throws(()=>packageFor('testnet',altered),/WRONG_TESTNET_RECORD/)
})
test('233 dust protection considers the full edge and uses WHYPE wei and micro USDC',()=>{
 const {proposed,floor}=pilotAmount(p.limits.maxSize,50000000n)
 assert.equal(proposed,10n**12n)
 assert.ok(floor*47500000n/10n**18n>=2n)
 assert.ok((floor-1n)*47500000n/10n**18n<2n)
 assert.throws(()=>pilotAmount(1n,50000000n),/SIZE_LIMIT/)
 assert.throws(()=>pilotAmount(10n**18n,0n),/NO_PRICE/)
})
