// Use only public transaction hashes. Reconstruct both flows without
// consulting an off-chain assertion of success or a browser wallet.
const E=require('../../vault/node_modules/ethers')
const {erc,predict,iface,encode}=require('../../vault/intent239.cjs')
const {verifyEvents}=require('../settlement239/relay.cjs')
const {paired}=require('./network.cjs')
const c=require('./release.json'),p=require('./acceptance.json')
const {strict:assert}=require('node:assert')
const api=new E.Interface(require('../v5/out/IntentSettlement239.sol/IntentSettlement239.json').abi)
const rpcs=['https://elysium.drpc.org',c.rpc[1]].map(url=>new E.JsonRpcProvider(url,99901,{cacheTimeout:-1,batchMaxCount:1,staticNetwork:true}))
const emit=(tag,x)=>console.log('RESULT '+tag,JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
async function txHash(r,from,nonce,latest){
 let l=32124142,h=latest
 assert(await r.getTransactionCount(from,l)===0)
 assert(await r.getTransactionCount(from,h)>nonce)
 while(l+1<h){
  const m=Math.floor((l+h)/2)
  if(await r.getTransactionCount(from,m)>nonce)h=m
  else l=m
 }
 const b=await r.send('eth_getBlockByNumber',[E.toQuantity(h),true])
 const txs=b.transactions.filter(t=>E.getAddress(t.from)===from&&+t.nonce===nonce)
 assert.equal(txs.length,1)
 return txs[0].hash
}
async function inspect(r,from,nonce,hash){
 const [t,rc,f]=await Promise.all([r.getTransaction(hash),r.getTransactionReceipt(hash),r.getBlock('finalized')])
 const b=await r.getBlock(rc.blockNumber),trading=from===c.executor
 assert(t.hash===hash&&rc.hash===hash&&rc.status===1&&rc.from===from&&t.from===from&&t.nonce===nonce&&
  t.chainId===99901n&&t.type===2&&t.maxFeePerGas<=600000000n&&t.gasLimit<=(trading?1200000n:100000n))
 assert(b.hash===t.blockHash&&b.hash===rc.blockHash&&b.transactions[rc.index]===hash)
 const summary={hash,owner:from,nonce,block:b.number,blockHash:b.hash,gas:rc.gasUsed,cost:rc.fee,final:f.number>=b.number}
 const snap=async(w,h)=>{
  const trader=predict(c.router,c.implementation,w)
  const token=k=>new E.Contract(c.tokens[k],erc,r),opts={blockTag:h}
  const get=t=>Promise.all([t.balanceOf(w,opts),t.allowance(w,trader,opts)])
  const [base,usd,gas]=await Promise.all([get(token(0)),get(token(1)),r.getBalance(w,h)])
  return {base,usd,gas}
 }
 if(!trading){
  const seller=from===p.addresses[1],k=seller?0:1
  assert.equal(t.to,c.tokens[k])
  const [before,after]=await Promise.all([snap(from,b.number-1),snap(from,b.number)])
  assert.equal(before.gas-after.gas,t.value+rc.fee)
  if(seller&&nonce===0){
   assert.equal(t.data,'0xd0e30db0')
   assert.equal(t.value,BigInt(p.wrap))
   assert.equal(after.base[0]-before.base[0],BigInt(p.wrap))
  }else{
   const quantity=BigInt(k?p.buyMax:p.wrap)
   const spender=predict(c.router,c.implementation,from)
   assert.equal(t.value,0n)
   assert.equal(t.data,erc.encodeFunctionData('approve',[spender,quantity]))
   assert.equal((k?after.usd:after.base)[1],quantity)
   assert.equal(rc.logs.filter(l=>l.address===t.to&&!l.removed).map(l=>erc.parseLog(l)).filter(e=>e?.name==='Approval'&&
    e.args.spender===spender&&e.args.owner===from&&e.args.value===quantity).length,1)
  }
  return {...summary,before,after}
 }
 assert.equal(t.to,c.router)
 assert.equal(t.value,0n)
 const [decoded]=api.decodeFunctionData('execute',t.data)
 const i=Object.fromEntries(Object.entries(decoded.toObject()).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))
 const id=encode(c,i).digest
 assert.equal(i.buy,nonce===1)
 assert.equal(i.owner,p.addresses[nonce+1])
 assert.equal(i.nonce,'0');assert.equal(i.marketNonce,'0')
 assert(i.size===p.trade&&BigInt(i.executorFee)<=BigInt(c.executorFeeCaps[nonce])&&BigInt(i.executorFee)>0n)
 assert(BigInt(i.maxIn)<=BigInt(nonce?p.buyMax:p.wrap)&&BigInt(i.minOut)>=BigInt(nonce?p.trade:p.sellMin))
 const event=verifyEvents(c,i,id,rc)
 const [before,after,x,y]=await Promise.all([snap(i.owner,b.number-1),snap(i.owner,b.number),snap(from,b.number-1),snap(from,b.number)])
 const a=i.buy?'usd':'base',z=i.buy?'base':'usd'
 assert.equal(before[a][0]-after[a][0],BigInt(event.paid))
 assert.equal(after[z][0]-before[z][0],BigInt(event.received))
 assert.equal(before[a][1]-after[a][1],BigInt(i.maxIn))
 assert.equal(after.gas,before.gas)
 assert.equal(y[a][0]-x[a][0],BigInt(event.executorFee))
 assert.equal(x.gas-y.gas,rc.fee)
 const router=new E.Contract(c.router,iface,r)
 assert.equal(await router.nonces(i.owner,{blockTag:b.number}),1n)
 assert.equal((await r.getBlock(b.number)).hash,b.hash)
 return {...summary,...event,holder:i.owner,buy:i.buy,before,after,executorBefore:x,executorAfter:y}
}
async function main(){
 const heads=await Promise.all(rpcs.map(x=>x.getBlockNumber())),h=Math.min(...heads)
 const chain=await paired(rpcs,r=>r.send('eth_chainId',[]))
 assert.equal(+chain,99901)
 const finals=await Promise.all(rpcs.map(r=>r.getBlock('finalized')))
 const lowest=Math.min(...finals.map(b=>b.number))
 const final=await paired(rpcs,async r=>{
  const b=await r.getBlock(lowest)
  return {height:b.number,hash:b.hash,timestamp:b.timestamp}
 })
 emit('FINALITY',final)
 const hashes=new Set()
 for(const [j,addr] of p.addresses.entries()){
  const n=await paired(rpcs,r=>r.getTransactionCount(addr,h))
  const auth=await paired(rpcs,r=>new E.Contract(c.router,iface,r).nonces(addr,{blockTag:h}))
  const pending=await paired(rpcs,r=>r.getTransactionCount(addr,'pending'))
  emit('NONCE',{addr,n,pending,h,auth});assert(n<=[2,2,1][j])
  for(let i=0;i<n;i++){
   const hash=await txHash(rpcs[1],addr,i,h)
   assert(!hashes.has(hash));hashes.add(hash)
   const row=await paired(rpcs,r=>inspect(r,addr,i,hash))
   emit(j?'SETUP':'SETTLED',row)
  }
 }
 emit('COUNT',{transactions:hashes.size})
}
main().catch(e=>{console.error('RESULT ERROR',e.shortMessage||e.message.slice(0,150),e.stack?.split('\n').filter(l=>l.includes('confirm.cjs')).map(l=>l.slice(-100)));process.exitCode=1}).finally(()=>rpcs.forEach(p=>p.destroy()))
