'use strict'
// Read-only reconciliation of the Treasury journal. Never submits transactions.
// Uses a pinned release and compares full calldata, logs, code and canonical blocks.
const {post,config}=require('../../balances/common.js')
const E=require('../../vault/node_modules/ethers')
const {check,hash}=require('./finality.cjs')
const {assessReceipt}=require('./treasury23.cjs')
const {budget}=require('./batch23.cjs')
async function audit(p,hashes,read=budget(rows=>post(config[p.network].elysium,rows,undefined,24000))){
 check(hash(p.planHash)&&hashes.every(hash)&&new Set(hashes).size===hashes.length&&hashes.length<=8,'INVALID_HISTORY')
 const get=t=>['eth_getBlockByNumber',[t,false]]
 const [id,b,n,pending,gas,balance]=await read([['eth_chainId',[]],get('latest'),
  ...['latest','pending'].map(tag=>['eth_getTransactionCount',[p.roles.treasury,tag]]),
  ['eth_gasPrice',[]],['eth_getBalance',[p.roles.treasury,'latest']]])
 check(+id===p.chain,'WRONG_NETWORK')
 const [finalized]=await read([get('finalized')])
 const at=b.number,addresses=['amm','proofs','mandate']
 const code=await read(addresses.map(k=>['eth_getCode',[p[k],at]]))
 const runtime={}
 for(const [i,k] of addresses.entries()){
  const h=code[i]==='0x'?null:E.keccak256(code[i])
  check(!h||h===p.expectedRuntime[k],'CODE_MISMATCH')
  runtime[k]=h
 }
 const steps=[]
 for(const [i,h] of hashes.entries()){
  const [r,t]=await read([['eth_getTransactionReceipt',[h]],['eth_getTransactionByHash',[h]]])
  check(r&&t,'RECEIPT_UNAVAILABLE')
  const bill=assessReceipt(p,i,h,r,t)
  const [header]=await read([get(r.blockNumber)])
  check(header.hash===r.blockHash&&header.transactions[+r.transactionIndex]===h&&+header.number<=+at,'BLOCK_CHANGED')
  const name=p.actions[i].name
  steps.push({name,bill,nonce:+t.nonce,from:t.from,address:t.to||r.contractAddress,hash:h,value:t.value,
   inputHash:E.keccak256(t.input),status:r.status,gas:+r.gasUsed,gasPriceWei:String(BigInt(r.effectiveGasPrice)),
   feeWei:String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)),block:+r.blockNumber,blockHash:r.blockHash,
   timestamp:+header.timestamp,canonical:true,finalized:+finalized.number>=+header.number,logs:r.logs.map(l=>({address:l.address,topics:l.topics,data:l.data}))})
 }
 const state={}
 if(runtime.amm){
  const i=new E.Interface(['function reconcile(address) view returns(uint256,uint256)','function paused() view returns(bool)',
   'function revision() view returns(uint256)','function treasury() view returns(address)','function hedgeMandate() view returns(address)'])
  const methods=['paused','revision','treasury','hedgeMandate','reconcile','reconcile']
  const data=await read(methods.map((m,k)=>['eth_call',[{to:p.amm,data:i.encodeFunctionData(m,k<4?[]:[p.tokens[k-4]])},at]]))
  const values=data.map((r,k)=>i.decodeFunctionResult(methods[k],r))
  Object.assign(state,{paused:values[0][0],revision:String(values[1][0]),treasury:values[2][0],mandate:values[3][0],
   ledger:p.tokens.map((token,j)=>({token,actual:String(values[4+j][0]),tracked:String(values[4+j][1])}))})
 }
 const [latest,f]=await read([get(b.number),get(finalized.number)])
 check(latest.hash===b.hash&&f.hash===finalized.hash&&hash(b.hash)&&hash(f.hash),'REORG')
 const tag=x=>({number:+x.number,hash:x.hash,time:+x.timestamp})
 return {chain:p.chain,plan:p.planHash,source:config[p.network].elysium,observed:Date.now(),head:tag(b),finalized:tag(f),
  nonce:+n,pending:+pending,gasWei:String(BigInt(gas)),balanceWei:String(BigInt(balance)),runtime,steps,state,
  missingNonces:+n-(+p.limits.nonce+hashes.length),writes:0}
}
// Resolve a lost wallet response on an archive RPC. No scanning outside the
// Treasury's eight nonces. A different transaction at that nonce is a hard stop.
async function recover(p,known,lower,read=budget(rows=>post(config[p.network].elysium,rows,undefined,24000))){
 const [id,tip]=await read([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]]])
 const wallet=p.roles.treasury,base=+p.limits.nonce
 const query=k=>['eth_getTransactionCount',[wallet,E.toQuantity(k)]]
 check(+id===p.chain&&Number.isSafeInteger(lower)&&lower>0&&lower<+tip.number,'NETWORK_OR_RANGE')
 const [start,n]=await read([query(lower),query(+tip.number)])
 const hashes=known.slice()
 check(+start<=base+known.length&&+n>=base+known.length&&+n<=base+8,'UNEXPECTED_NONCE')
 while(base+hashes.length<+n){
  const wanted=base+hashes.length
  let lo=lower,hi=+tip.number
  while(hi-lo>1){
   const probes=[...new Set([1,2,3,4].map(j=>lo+Math.round((hi-lo)*j/5)))].filter(i=>i>lo&&i<hi)
   const counts=await read(probes.map(query))
   for(const [j,value] of counts.entries()){
    check(/^0x[0-9a-f]+$/.test(value)&&(!j||+value>=+counts[j-1]),'BAD_ARCHIVE')
    if(+value>wanted)hi=Math.min(hi,probes[j])
    else lo=Math.max(lo,probes[j])
   }
  }
  const [block]=await read([['eth_getBlockByNumber',[E.toQuantity(hi),true]]])
  const tx=block.transactions.find(t=>E.getAddress(t.from)===wallet&&+t.nonce===wanted)
  check(tx&&hash(tx.hash)&&E.keccak256(tx.input)===p.actions[hashes.length].dataHash,'NONCE_USED_BY_ANOTHER_TX')
  hashes.push(tx.hash)
  lower=lo
 }
 return audit(p,hashes,read)
}
if(require.main===module){
 const plan=process.argv[2]==='testnet'?require('./manifest23.json'):JSON.parse(require('node:fs').readFileSync(process.argv[2]))
 const args=process.argv.slice(3)
 const run=args[0]==='--recover'?recover(plan,args.slice(2),Number(args[1])):audit(plan,args)
 run.then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message.slice(0,100));process.exitCode=1})
}
module.exports={audit,recover}
