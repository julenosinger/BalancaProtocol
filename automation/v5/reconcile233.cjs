'use strict'
// Read-only release verification. Input adapters use the Elysium JSON-RPC endpoint
// and the explorer's proxy API. Neither adapter accepts requests from a browser.
const E=require('../../vault/node_modules/ethers')
const {assessReceipt,reconcileFees}=require('./treasury23.cjs')
const {check,hash}=require('./finality.cjs')
const {budget}=require('./batch23.cjs')
const art=require('./compiler232.json')
const block=k=>['eth_getBlockByNumber',[k,false]]
function inspect(p,hashes,path){
 const {rows,headers,final,runtime}=path
 check(hash(final.hash)&&+final.number>0&&hashes.length===8&&hashes.every(hash)&&new Set(hashes).size===8,'BAD_HISTORY')
 const history=hashes.map((h,i)=>{
  const t=rows[2*i],r=rows[2*i+1],b=headers[i],bill=assessReceipt(p,i,h,r,t)
  check(hash(b.hash)&&b.hash===r.blockHash&&b.number===r.blockNumber&&b.transactions[+r.transactionIndex]===h&&
   +final.number>=+b.number&&(i===0||+headers[i-1].number<+b.number||
    headers[i-1].hash===b.hash&&+rows[2*i-1].transactionIndex<+r.transactionIndex),'NON_CANONICAL_RECEIPT')
  const signed=E.Transaction.from({type:+t.type,nonce:+t.nonce,chainId:+t.chainId,gasLimit:t.gas,
   gasPrice:+t.type<2?t.gasPrice:null,maxFeePerGas:t.maxFeePerGas,maxPriorityFeePerGas:t.maxPriorityFeePerGas,
   to:t.to,value:t.value,data:t.input,accessList:t.accessList,signature:E.Signature.from({r:t.r,s:t.s,v:t.v})})
  check(signed.hash===h&&signed.from===p.roles.treasury,'SIGNED_ENVELOPE_MISMATCH')
  const price=+t.type<2?BigInt(t.gasPrice):[BigInt(t.maxFeePerGas),BigInt(b.baseFeePerGas)+BigInt(t.maxPriorityFeePerGas)].reduce((a,b)=>a<b?a:b)
  check(price===BigInt(r.effectiveGasPrice),'EFFECTIVE_GAS_MISMATCH')
  const iface=new E.Interface(art[i===1||t.to?.toLowerCase()===p.mandate.toLowerCase()?'AtomicMandate':'AtomicAMM'].abi)
  return {name:p.actions[i].name,tx:h,nonce:+t.nonce,to:E.getAddress(t.to||r.contractAddress),inputHash:E.keccak256(t.input),
   height:+b.number,hash:b.hash,idx:+r.transactionIndex,utc:new Date(+b.timestamp*1000).toISOString(),
   events:r.logs.map(x=>iface.parseLog(x).name),bill}
 })
 for(const k of ['amm','proofs','mandate'])check(runtime[k]===p.expectedRuntime[k],'RUNTIME_CHANGED')
 return history
}
function compare(p,hashes,a,b){
 const history=inspect(p,hashes,a)
 check(JSON.stringify(history)===JSON.stringify(inspect(p,hashes,b)),'PROVIDER_CONFLICT')
 check(a.final.number===b.final.number&&a.final.hash===b.final.hash,'FINALITY_CONFLICT')
 const {rows,...gas}=reconcileFees(p,history)
 return {input:{chain:p.chain,...p.roles,...p.limits},price:p.priceCapWei,planHash:p.planHash,hashes,
  finalized:{height:+a.final.number,hash:a.final.hash},gas,history}
}
async function capture(p,hashes){
 const rpc=budget(async queries=>{
  const r=await fetch(p.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(queries),signal:AbortSignal.timeout(25000)})
  if(!r.ok)throw {status:r.status}
  return r.json()
 },undefined,{size:4,spacing:600})
 const explorer='https://'+(p.chain===99801?'testnet.':'')+'elysium.kinetiq.xyz/api'
 const proxy=async(m,args)=>{
  const url=explorer+'?'+new URLSearchParams({module:'proxy',action:m,...args})
  await new Promise(r=>setTimeout(r,400))
  const x=await (await fetch(url,{signal:AbortSignal.timeout(20000)})).json()
  check(x.result&&x.id===1,'PROXY_UNAVAILABLE')
  return x.result
 }
 const get=tag=>proxy('eth_getBlockByNumber',{tag,boolean:false})
 const [id,f]=await rpc([['eth_chainId',[]],block('finalized')])
 check(+id===p.chain,'WRONG_CHAIN')
 const g=await get('finalized')
 const older=+g.number<+f.number?g:f
 const [canonical,anchor]=await rpc([block(older.number),block(f.number)])
 check(canonical.hash===older.hash&&f.hash===anchor.hash&&(await get(g.number)).hash===g.hash&&
  (await get(older.number)).hash===older.hash,'FINALITY_CONFLICT')
 const keys=['amm','proofs','mandate']
 const capture=async direct=>{
  const rows=[],headers=[],runtime={}
  for(const txhash of hashes){
   const methods=['eth_getTransactionByHash','eth_getTransactionReceipt']
   for(const m of methods)rows.push(direct?(await rpc([[m,[txhash]]]))[0]:await proxy(m,{txhash}))
   const tag=rows.at(-1).blockNumber
   headers.push(direct?(await rpc([block(tag)]))[0]:await get(tag))
  }
  for(const k of keys){
   const address=p[k],tag=older.number
   runtime[k]=E.keccak256(direct?(await rpc([['eth_getCode',[address,tag]]]))[0]:await proxy('eth_getCode',{address,tag}))
  }
  return {rows,headers,runtime,final:older}
 }
 const [a,b]=await Promise.all([capture(true),capture(false)])
 check((await rpc([block(older.number)]))[0].hash===older.hash&&(await get(older.number)).hash===older.hash,'REORG')
 return compare(p,hashes,a,b)
}
if(require.main===module){
 const fs=require('node:fs')
 const p=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):require('./manifest23.json')
 const hashes=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):require('./testnet-history233.json').hashes
 check([99801,99901].includes(p.chain)&&p.rpc===require('../../balances/common').config[p.chain===99801?'testnet':'mainnet'].elysium,'WRONG_RPC')
 capture(p,hashes).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1})
}
module.exports={inspect,compare,capture}
