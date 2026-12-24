'use strict'
// Run from repository root with vault dependencies installed. No wallet, API key, policy or signing request.
const report=require('../phase235.json')
const E=require('../../../vault/node_modules/ethers')
const p=require('../../v5/runtime234.cjs').plans().mainnet
const abi=new E.Interface(require('../../v5/compiler232.json').AtomicAMM.abi)
const assert=require('node:assert/strict')
const hashes=report.publicReceipts.receipts.map(r=>r.hash)
assert.equal(new Set(hashes).size,3)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function evidence(url){
let serial=0; const rpc=async(method,...params)=>{
 for(let i=1;i<=4;i++)try{
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method,params,id:++serial}),signal:AbortSignal.timeout(13000)})
 const row=await r.json()
 if(!row.result)throw Error('Missing '+method+' '+row.error?.code)
 return row.result
 }catch(e){if(i===4)throw e;await wait(i*1000)}
}
const f=await rpc('eth_getBlockByNumber','finalized',false);assert.equal(+(await rpc('eth_chainId')),99901)
const receipts=[]
for(const hash of hashes){
 const r=await rpc('eth_getTransactionReceipt',hash),t=await rpc('eth_getTransactionByHash',hash),b=await rpc('eth_getBlockByNumber',r.blockNumber,false)
 assert(r.transactionHash===t.hash&&t.hash===hash&&r.status==='0x1'&&r.from===p.roles.treasury.toLowerCase()&&t.from===r.from&&t.to===p.amm.toLowerCase()&&r.to===t.to&&b.hash===r.blockHash&&t.blockHash===b.hash&&b.transactions[+r.transactionIndex]===hash&&+b.number<+f.number)
 const op=abi.parseTransaction({data:t.input});const events=r.logs.filter(l=>l.address===t.to).map(l=>abi.parseLog(l)).filter(Boolean).map(l=>[l.name,...l.args.map(String)])
 receipts.push({hash,block:+b.number,blockHash:b.hash,gasUsed:+r.gasUsed,effectiveGasPriceWei:+r.effectiveGasPrice,operation:op.name,args:op.args.map(String),events})
}
return {url,finalized:{height:+f.number,hash:f.hash},receipts}
}
async function run(){
 const data=await Promise.all(['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz'].map(evidence))
 assert.deepEqual(data[0].receipts,data[1].receipts)

 const {mainnetProofs:proof}=report
 assert.equal(data[0].receipts.length,3)
 for(const [i,r] of data[0].receipts.entries()){
  const {costWei,...record}=report.publicReceipts.receipts[i]
  assert.deepEqual(r,record)
  assert.equal(String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPriceWei)),costWei)
 }
 assert.deepEqual(data[0].receipts.map(x=>x.operation),['resume','deposit','deposit'])
 assert.deepEqual(data[0].receipts.slice(1).map(x=>x.args),[[p.tokens[0],'10000000000000000'],[p.tokens[1],'700000']])
 const roles=['reconciler','reporter','verifier','witness']
 assert.deepEqual(proof.publicBuy.roles.map(x=>x.role).sort(),roles)
 for(const {role,digest} of proof.publicBuy.roles){
  assert(proof.journal.leases.some(r=>r.lane===role&&r.digest===digest))
 }
 console.log('Validated all three canonical receipts at two finalized heads and checked the four recorded digest references.')
 // The references are metadata, not reusable signatures or settlement evidence.
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
