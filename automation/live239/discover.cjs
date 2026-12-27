// Read only. Recover exact funding hashes, including after a lost wallet response.
// Search confirmed nonce transitions from the agreed zero-funding checkpoint.
const E=require('../../vault/node_modules/ethers')
const {paired,confirmFunding,head,balances}=require('./network.cjs')
const c=require('./release.json'),p=require('./acceptance.json')
const providers=c.rpc.map(url=>new E.JsonRpcProvider(url,99901,{cacheTimeout:-1,batchMaxCount:1,staticNetwork:true}))
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const out=(event,x)=>console.log('RESULT',event,JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
const first=32121704
const quantity=E.toQuantity
const token=new E.Interface(['function transfer(address,uint256)','event Transfer(address indexed from,address indexed to,uint256 value)'])
async function recover(r,h){
 const memo=new Map()
 const count=async n=>{
  if(!memo.has(n)){
   try{memo.set(n,await r.getTransactionCount(p.from,n))}
   catch(e){out('HISTORICAL_NONCE',{rpc:r._getConnection().url,n,why:e.shortMessage});throw e}
  }
  return memo.get(n)
 }
 const nonce=await count(h),rows=[]
 check(await count(first)===p.firstNonce&&nonce>=p.firstNonce,'ANCHOR')
 for(let k=0;k<Math.min(4,nonce-p.firstNonce);k++){
  const target=p.firstNonce+k
  let lo=first,hi=h
  while(lo+1<hi){
   const middle=Math.floor((lo+hi)/2)
   if(await count(middle)>target)hi=middle
   else lo=middle
  }
  const block=await r.send('eth_getBlockByNumber',[quantity(hi),true])
  const t=block.transactions.filter(t=>+t.nonce===target&&t.from.toLowerCase()===p.from.toLowerCase())
  check(t.length===1,'CANONICAL')
  const tx=t[0],hash=tx.hash
  const receipt=await r.getTransactionReceipt(hash)
  check(receipt&&receipt.blockHash===block.hash&&tx.blockHash===block.hash&&block.transactions[receipt.index].hash===hash,'REORG')
  const data=k===3?token.encodeFunctionData('transfer',[p.addresses[2],p.funded[3]]):'0x'
  const to=k===3?c.tokens[1]:p.addresses[k]
  const valid=tx.to?.toLowerCase()===to.toLowerCase()&&+tx.chainId===99901&&tx.input.toLowerCase()===data&&
   BigInt(tx.value)===(k===3?0n:BigInt(p.funded[k]))&&+tx.gas<=(k===3?100000:35000)&&+tx.type===2&&
   +tx.maxFeePerGas<=1000000000&&+tx.maxPriorityFeePerGas<=1000000&&receipt.status===1
  rows.push({nonce:target,hash,block:hi,blockHash:block.hash,valid,cost:receipt.fee,
   gasLimit:+tx.gas,maxFee:+tx.maxFeePerGas,tip:+tx.maxPriorityFeePerGas,status:receipt.status,to:tx.to})
 }
 return {nonce,rows}
}
async function main(){
 const current=await head(providers)
 const nonce=await paired(providers,r=>r.getTransactionCount(p.from,current.number))
 const finals=await Promise.all(providers.map(r=>r.getBlock('finalized')))
 const final=Math.min(...finals.map(b=>b.number))
 out('FINALITY',finals.map((b,j)=>({rpc:c.rpc[j],height:b.number,time:b.timestamp,lag:current.time-b.timestamp})))
 const accounts=await Promise.all(p.addresses.map(owner=>balances(providers,owner,current)))
 out('STATUS',{at:current.number,nonce,final,creditFinal:final>=32117323,gas:accounts.map(x=>x.gas),usdc:accounts[2].amounts[1][0]})
 if(nonce===p.firstNonce)return
 // Historical nonce is for discovery only. Both RPCs must agree on
 // transaction, status, amounts, gas, block inclusion and finality.
 const {rows}=await recover(providers[1],current.number)
 for(const x of rows){
  const tx=await paired(providers,async r=>{
   const [b,rc,t]=await Promise.all([r.getBlock(x.block),r.getTransactionReceipt(x.hash),r.getTransaction(x.hash)])
   check(b.hash===x.blockHash&&rc.blockHash===x.blockHash&&t.blockHash===x.blockHash&&b.transactions[rc.index]===x.hash&&
    t.nonce===x.nonce&&t.chainId===99901n&&t.from===p.from&&rc.status===x.status&&t.hash===x.hash,'RECEIPT')
   return {to:t.to,nonce:t.nonce,fee:rc.fee,value:t.value,gas:t.gasLimit,price:t.maxFeePerGas,tip:t.maxPriorityFeePerGas,data:t.data,
    logs:rc.logs.map(l=>[l.address,l.data,l.topics])}
  })
  check(tx.fee===x.cost&&tx.gas===BigInt(x.gasLimit),'COST')
 }
 for(const x of rows)out('FUNDING',{...x,final:final>=x.block})
 check(rows.every(x=>x.valid),'STOP_FUNDING_MISMATCH')
 if(rows.length===4&&rows[3].block<=final)out('VERIFIED',await confirmFunding(providers,rows.map(x=>x.hash)))
}
main().catch(e=>{console.error('RESULT ERROR',e.shortMessage||e.message.slice(0,150),e.info?.responseBody?.slice?.(0,210),e.request?.url,e.stack.split('\n').filter(l=>l.includes('discover.cjs')).map(l=>l.slice(-110)));process.exitCode=1}).finally(()=>providers.forEach(p=>p.destroy()))
