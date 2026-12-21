// Prefetch only pinned ABI reads. manifest.verify still consumes and checks the evidence.
const {Interface,getAddress}=require('ethers')
const {validate}=require('./manifest.cjs')
const stable=new Map()
const tag=n=>'0x'+n.toString(16)
const temporary=message=>Object.assign(Error(message),{temporary:true})
async function snapshot(registry,c,signal,data,pin,progress,prefill){
 await validate(data,c,pin)
 progress('Structure validated · verification pending')
 const rpc=registry.rpc(c,signal,undefined,'verify')
 const [chain,final]=await Promise.all([rpc('eth_chainId'),rpc('eth_getBlockByNumber',['finalized',false])])
 if(BigInt(chain)!==BigInt(c.chain))throw Error('Wrong RPC network')
 if(!/^0x[0-9a-f]{64}$/i.test(final?.hash)||!/^0x[0-9a-f]+$/i.test(final.number)||
  data.contracts.some(r=>BigInt(r.deploymentBlock)>BigInt(final.number)))throw temporary('Deployment finality unavailable')
 const cache=new Map(),promote=[]
 let open=true
 function call(method,params=[]){
  const key=JSON.stringify([method,params])
  if(!open)return rpc(method,params)
  if(!cache.has(key)){
   const value=rpc(method,params)
   value.catch(()=>{}) // eagerly queued reads may be abandoned if another proof fails
   cache.set(key,value)
  }
  return cache.get(key)
 }
 const close=()=>{open=false;cache.clear()}
 const proof=async r=>{
  const key=[c.chain,c.rpcURL,r.transactionHash,r.blockHash,r.deploymentBlock].join('|')
  const hit=stable.get(key)
  const pair=['eth_getTransactionByHash','eth_getTransactionReceipt'].map((m,i)=>{
   const args=[r.transactionHash]
   if(hit&&hit.until>Date.now())cache.set(JSON.stringify([m,args]),Promise.resolve(hit.values[i]))
   return call(m,args)
  })
  const [header,tx,receipt]=await Promise.all([rpc('eth_getBlockByNumber',[tag(r.deploymentBlock),false]),...pair])
  if(!header||!tx||!receipt||receipt.status==null||!receipt.blockHash||!receipt.transactionHash||!receipt.blockNumber||!tx.hash||!tx.from||!tx.blockNumber||!tx.blockHash||!Object.hasOwn(tx,'to')||tx.value==null||!tx.input||tx.nonce==null)throw temporary('Incomplete creation evidence')
  if(header.number!==tag(r.deploymentBlock)||header.hash!==r.blockHash)throw Error('Deployment block changed')
  cache.set(JSON.stringify(['eth_getBlockByNumber',[header.number,false]]),Promise.resolve(header))
  promote.push([key,{until:hit?.until>Date.now()?hit.until:Date.now()+60000,values:[tx,receipt]}])
 }
 progress('Verifying canonical deployment receipts…')
 const [anchor]=await Promise.all([rpc('eth_getBlockByNumber',[final.number,false]),...data.contracts.map(proof)])
 if(anchor?.hash!==final.hash||anchor.number!==final.number)throw Error('Finality block changed')
 const block=await registry.block(c,rpc)
 if(BigInt(block.tag)<BigInt(final.number))throw temporary('Provider head behind finality')
 cache.set(JSON.stringify(['eth_chainId',[]]),Promise.resolve(chain))
 progress('Verifying runtime, roles, limits and reserves…')
 // Optional protocol-specific batching of pinned, caller-independent public getters.
 // Receipt proofs, identity checks, simulations and reorg checks still use the verifier.
 if(prefill){
  for(const [to,encoded,result] of await prefill(rpc,block,c,data.contracts,pin)){
   cache.set(JSON.stringify(['eth_call',[{to,data:encoded},block.tag]]),Promise.resolve(result))
  }
 }
 // Read fixed-block values once. Canonicality checks deliberately bypass this map.
 for(const r of data.contracts){
  const iface=new Interface(pin.contracts[r.contract].abi),to=r.address
  const read=(k,args=[])=>{
   if(iface.hasFunction(k))call('eth_call',[{to,data:iface.encodeFunctionData(k,args)},block.tag])
  }
  call('eth_getCode',[to,block.tag])
  const amm=r.contractName==='BalancaAMM'
  if(prefill)continue
  const names=amm?
   'base usd treasury guardian reporter verifier target maxSize unit hedgeMandate paused exposure referencePrice referenceTime revision market consumed minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit dailyVolume roleEpoch':
   'vault account reconciler marketId MAX_AGE operator expiry maxOrder first positionAt marginAt lastObservation marginFresh nativeAligned proposedAt proposalRevision marginDeficit residual active pending epoch riskBreach maxPosition maxResidual minMargin dailyLimit dailyUsed day sequence witness position funding costs margin'
  for(const k of names.split(' '))read(k)
  if(amm)for(const token of r.constructorArguments.slice(0,2).map(x=>getAddress(x))){
   call('eth_call',[{to:token,data:'0x313ce567'},block.tag])
   call('eth_getCode',[token,block.tag])
   for(const k of ['reconcile','ledger','available'])read(k,[token])
  }
 }
 return {block,call:(m,p)=>m==='eth_getBlockByNumber'&&p[0]===block.tag?rpc(m,p):call(m,p),close,
  accept(){
   if(signal.aborted)throw Error('Cancelled')
   for(const [key,value] of promote){
    if(stable.size>=16)stable.delete(stable.keys().next().value)
    stable.set(key,value)
   }
  }}
}
module.exports={snapshot}
