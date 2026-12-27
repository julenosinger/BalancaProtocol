'use strict'
const E=require('../../vault/node_modules/ethers')
const {erc,check,iface,predict}=require('../../vault/intent239.cjs')
const pin=require('../v5/tokens23.cjs').resolve(99901)
const c=require('./release.json'),p=require('./acceptance.json')
const policy=require('./policy.cjs')
const paired=async(providers,fn)=>{
 check(providers.length===2&&providers[0]!==providers[1],'RPC')
 const [a,b]=await Promise.all(providers.map(fn))
 const toText=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x)
 check(toText(a)===toText(b),'STATE_CHANGED')
 return a
}
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
async function head(rpcs){
 const heads=await Promise.all(rpcs.map(r=>r.getBlockNumber()))
 const h=Math.min(...heads)
 return paired(rpcs,async r=>{
  const [chain,b]=await Promise.all([r.send('eth_chainId',[]),r.getBlock(h)])
  check(+chain===99901&&b?.number===h&&Math.abs(Date.now()-b.timestamp*1000)<15000,'STALE_BLOCK')
  return {number:h,hash:b.hash,time:b.timestamp,base:b.baseFeePerGas}
 })
}
async function pinCode(rpcs,b){
 return paired(rpcs,async r=>{
  const h=b.number
  const tokens=[...c.tokens,pin.wrapper,pin.beacon,pin.usdc]
  const hashes=[...c.tokensHash,...tokens.slice(2).map(k=>pin.code[k])]
  const all=[...tokens,c.amm,c.mandate,c.proofs,c.router,c.implementation]
  const expect=[...hashes,c.expected.amm,c.expected.mandate,c.expected.proofs,c.codeHash,c.implementationHash]
  const [wrapper,beacon,impl,code]=await Promise.all([r.getStorage(c.tokens[0],pin.wrapSlot,h),
   r.getStorage(c.tokens[1],pin.beaconSlot,h),r.call({to:pin.beacon,data:'0x5c60da1b',blockTag:h}),
   Promise.all(all.map(async a=>E.keccak256(await r.getCode(a,h))))])
  check(BigInt(wrapper)===BigInt(pin.wrapper)&&BigInt(beacon)===BigInt(pin.beacon)&&BigInt(impl)===BigInt(pin.usdc)&&
    code.every((x,i)=>x===expect[i])&&(await r.getBlock(h)).hash===b.hash,'RELEASE')
  return b.hash
 })
}
async function balances(rpcs,owner,b){
 return paired(rpcs,async r=>{
  const t=predict(c.router,c.implementation,owner),opts={blockTag:b.number}
  const amounts=await Promise.all(c.tokens.map(async a=>{
   const token=new E.Contract(a,erc,r)
   return Promise.all([token.balanceOf(owner,opts),token.allowance(owner,t,opts)])
  }))
  const [gas,nonce,auth,pending,height]=await Promise.all([r.getBalance(owner,b.number),r.getTransactionCount(owner,b.number),
    new E.Contract(c.router,iface,r).nonces(owner,opts),r.getTransactionCount(owner,'pending'),r.getBlock(b.number)])
  check(height.hash===b.hash,'STATE_CHANGED')
  return {gas,nonce,pending,auth,amounts,trader:t}
 })
}
async function confirmFunding(rpcs,hashes){
 check(hashes.length===4&&new Set(hashes).size===4&&hashes.every(x=>E.isHexString(x,32)),'FUNDING_HASHES')
 const verified=await paired(rpcs,async r=>{
  const f=await r.getBlock('finalized')
  return Promise.all(hashes.map(async(hash,k)=>{
   const [tx,receipt]=await Promise.all([r.getTransaction(hash),r.getTransactionReceipt(hash)])
   check(tx?.hash===hash&&tx.chainId===99901n&&tx.from===p.from&&tx.nonce===p.firstNonce+k&&tx.type===2&&
    tx.to===(k===3?c.tokens[1]:p.addresses[k])&&tx.value===(k===3?0n:BigInt(p.funded[k]))&&
    tx.gasLimit<=(k===3?100000n:35000n)&&tx.maxFeePerGas<=1000000000n&&tx.maxPriorityFeePerGas<=1000000n&&
    tx.data===(k===3?new E.Interface(['function transfer(address,uint256)']).encodeFunctionData('transfer',[p.addresses[2],p.funded[3]]):'0x'),'FUNDING_TX')
   check(receipt?.hash===hash&&receipt.status===1&&receipt.blockHash===tx.blockHash,'FUNDING_RECEIPT')
   if(k===3)check(receipt.logs.filter(l=>{
    if(l.address!==tx.to||l.removed)return false
    const ev=erc.parseLog(l)
    return ev?.name==='Transfer'&&ev.args.to===p.addresses[2]&&ev.args.from===p.from&&ev.args.value===240000n
   }).length===1,'TRANSFER')
   const block=await r.getBlock(receipt.blockNumber)
   check(block.hash===receipt.blockHash&&block.transactions[receipt.index]===hash,'REORG')
   return {hash,blockHash:block.hash,block:block.number,cost:String(receipt.fee),final:f.number>=block.number}
  }))
 })
 check(verified.every(r=>r.final),'FUNDING_NOT_FINAL')
 return verified
}
async function proof(source,q){
 const response=await source.fetch(new Request(c.source+'/api/v5/quote',{method:'POST',redirect:'error',
  headers:{Origin:c.source,'Content-Type':'application/json'},signal:AbortSignal.timeout(17000),body:JSON.stringify(q)}))
 const b=await response.json()
 if(!response.ok)return {error:response.status===429?'RPC_THROTTLED':b.error||'NO_PROOF',retryAfterMs:b.retryAfterMs}
 return b
}
async function book(source){
 const read=async k=>{
  const r=await source.fetch(new Request(c.source+'/api/v5/'+k+'?network=mainnet',{redirect:'error',signal:AbortSignal.timeout(14000)}))
  check(r.ok,'SOURCE_UNAVAILABLE')
  return r.json()
 }
 const [l,q]=await Promise.all(['live','quorum'].map(read))
 check(l.chain===99901&&l.planHash===c.planHash&&!l.controls?.emergency&&q.ready===true&&q.marketPolicy?.enabled===true&&
  q.marketPolicy.id==='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0','STATUS')
 policy.market(l.tape,Date.now())
 check(BigInt(l.tape.external.free)>=10000000n,'MARGIN')
 return l.tape
}
module.exports={book,head,paired,pinCode,balances,confirmFunding,proof}
