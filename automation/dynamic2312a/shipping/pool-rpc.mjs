// Request-local transport for the sealed public V5 projection only. No wallet,
// signing, oracle or proof path can select this RPC. The caller supplies one
// rank-2 pipeline for the whole observation, including the deployment receipt.
import {Interface,keccak256,toUtf8Bytes} from '../../readonly-ethers.mjs'
import tokens from '../../v5/tokens23.cjs'
import group from '../../group.cjs'
const sig=name=>keccak256(toUtf8Bytes(name)).slice(0,10)
const arb='0x0000000000000000000000000000000000000064'
const arbFields=['arbBlockNumber()','arbChainID()','arbOSVersion()'].map(sig)
const arbParent=sig('arbBlockHash(uint256)'),vault=sig('vault()')
const multi=new Interface([
 'function aggregate((address target,bytes callData)[])',
 'function tryAggregate(bool,(address target,bytes callData)[])'
])
const address=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/i.test(x)&&BigInt(x)>0n
const hash=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x)&&BigInt(x)>0n
const height=x=>typeof x==='string'&&/^0x[1-9a-f][0-9a-f]{0,13}$/i.test(x)&&Number.isSafeInteger(Number(x))
const check=(v,msg='BAD_BATCH')=>{if(!v)throw Error(msg)}
const fields=s=>s.split(' ').map(k=>sig(k+'()'))
const amm=fields('base usd unit target maxSize treasury guardian recoveryAdmin reporter verifier proofs hedgeMandate roleEpoch paused proposedTreasury revision minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit dailyVolume volumeDay FEE economicExposure referenceTime referencePrice lastHyperHeight')
const mandate=fields('vault account marketId MAX_AGE reconciler witness operator position positionAt dailyLimit dailyUsed marginAt margin positionFresh riskBreach marginFresh riskConfigured nativeAligned marginDeficit minMargin maxPosition maxResidual epoch lastObservation first sequence pending active expiry maxOrder')
const meta=[sig('getCurrentBlockTimestamp()'),sig('getChainId()')]
const pair=(to,data)=>to.toLowerCase()+data
function scope(p){
 const T=tokens.resolve(p.chain)
 const code=new Set([p.amm,p.mandate,p.proofs,...p.tokens,...Object.keys(T.code),group.address])
 check(p.tokens.length===2&&[...code,p.roles.account,p.roles.treasury].every(address)&&hash(p.hashes[7]),'READ_SCOPE')
 const getters=new Set([...amm.map(s=>pair(p.amm,s)),...mandate.map(s=>pair(p.mandate,s))])
 const portfolio=new Set()
 const call=(to,name,a)=>portfolio.add(pair(to,sig(name+'(address)')+a.slice(2).toLowerCase().padStart(64,'0')))
 for(const owner of [p.roles.account,p.roles.treasury]){
  call(group.address,'getEthBalance',owner)
  for(const token of p.tokens)call(token,'balanceOf',owner)
 }
 for(const token of p.tokens)for(const name of ['ledger','available','reconcile'])call(p.amm,name,token)
 function aggregate(data){
  const balances=data.startsWith(multi.getFunction('tryAggregate').selector)
  const method=balances?'tryAggregate':'aggregate'
  const args=multi.decodeFunctionData(method,data)
  if(multi.encodeFunctionData(method,args)!==data||balances&&args[0]!==false)return false
  const rows=args.at(-1),allowed=balances?portfolio:getters
  if(rows.length<3||rows.length>allowed.size+2)return false
  const seen=new Set()
  for(const [i,[to,input]] of rows.entries()){
   const k=pair(to,input)
   if(i<rows.length-2){
    if(!allowed.has(k)||seen.has(k))return false
    seen.add(k)
   }else if(k!==pair(group.address,meta[balances?rows.length-1-i:i-rows.length+2]))return false
  }
  return true
 }
 return (method,args,head,anchors)=>{
  const [x,y,z]=args
  if(method==='eth_chainId')return !head&&!args.length
  if(method==='eth_getBlockByNumber')return args.length===2&&y===false&&(!head?x==='latest':
   x==='finalized'||x===head.number||anchors.has(x)||x==='0x'+(BigInt(head.number)-1n).toString(16))
  if(!head)return false
  if(method==='eth_getTransactionReceipt'||method==='eth_getTransactionByHash')return args.length===1&&x===p.hashes[7]
  if(method==='eth_getStorageAt')return args.length===3&&z===head.number&&
   (x===p.tokens[0]&&y===T.wrapSlot||x===p.tokens[1]&&y===T.beaconSlot)
  if(args.length!==2||y!==head.number)return false
  if(method==='eth_getCode')return code.has(x)
  if(method!=='eth_call'||!x||Object.keys(x).length!==2||typeof x.data!=='string'||
     x.data.length>32768||!/^0x[0-9a-f]+$/.test(x.data))return false
  if(x.to===p.proofs)return x.data===vault
  if(x.to===T.beacon)return x.data==='0x5c60da1b'
  if(x.to===arb)return arbFields.includes(x.data)||x.data===arbParent+(BigInt(head.number)-1n).toString(16).padStart(64,'0')
  return x.to===group.address&&aggregate(x.data)
 }
}
function pause(ms,signal){
 return new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(signal.reason)}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
  signal.addEventListener('abort',abort,{once:true})
 })
}
export function poolRpc(p,pipe,signal){
 const test=p.network==='testnet'
 check((test&&p.chain===99801||p.network==='mainnet'&&p.chain===99901)&&typeof pipe?.read==='function'&&signal,'READ_SCOPE')
 const url=test?'https://testnet-rpc.elysium.kinetiq.xyz':'https://elysium-rpc.publicnode.com'
 const allowed=scope(p),queue=[],anchors=new Map()
 const stop=AbortSignal.any([signal,AbortSignal.timeout(9800)])
 let head=null,next=0,active=false,id=0,failure=null,packets=0
 const bind=(n,h)=>{
  check(height(n)&&hash(h)&&(!anchors.has(n)||anchors.get(n)===h),'REORG')
  anchors.set(n,h)
 }
 function validate({method,params},value){
  if(method==='eth_chainId')check(typeof value==='string'&&/^0x[0-9a-f]+$/i.test(value)&&BigInt(value)===BigInt(p.chain),'Wrong RPC network')
  else if(method==='eth_getBlockByNumber'){
   const tag=params[0]
   check(height(value?.number)&&height(value.timestamp)&&hash(value.hash)&&hash(value.parentHash))
   if(tag==='latest'){check(!head);head=value}
   else if(tag==='finalized')check(+value.number<=+head.number,'Unfinalized deployment.')
   else check(tag===value.number,'REORG')
   if(head&&+value.number===+head.number-1)check(value.hash===head.parentHash,'REORG')
   bind(value.number,value.hash)
  }else if(method==='eth_getTransactionReceipt'||method==='eth_getTransactionByHash'){
   check((method==='eth_getTransactionReceipt'?value?.transactionHash:value?.hash)===p.hashes[7]&&
    height(value.blockNumber)&&+value.blockNumber<=+head.number&&hash(value.blockHash),'TRANSACTION_MISMATCH')
   bind(value.blockNumber,value.blockHash)
  }else check(typeof value==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(value)&&(method!=='eth_getStorageAt'||value.length===66))
 }
 async function send(batch){
  // Preserve one of the two provider slots and two logical reads per second.
  // Capacity can postpone or deny a dispatch further. Never bypass or replay.
  stop.throwIfAborted()
  while(Date.now()<next){await pause(next-Date.now(),stop);stop.throwIfAborted()}
  check(++packets<=18,'BATCH_SIZE')
  next=Date.now()+505
  const body=batch.map(j=>j.q)
  const response=await pipe.read(url,{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify(body.length===1?body[0]:body),signal:stop,redirect:'manual',credentials:'omit'})
  stop.throwIfAborted()
  if(response.status!==200||response.redirected||response.headers.has('Retry-After')){
   await response.body?.cancel()
   throw Object.assign(Error('RPC_UNAVAILABLE'),{status:response.status,retryAfter:response.headers.get('Retry-After')})
  }
  const bytes=await response.arrayBuffer()
  stop.throwIfAborted()
  check(bytes.byteLength>0&&bytes.byteLength<800000,'RESPONSE_TOO_LARGE')
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  const rows=batch.length===1?[value]:value
  check(Array.isArray(rows)&&rows.length===batch.length&&new Set(rows.map(x=>x?.id)).size===rows.length)
  const values=body.map(q=>{
   const row=rows.find(r=>r?.id===q.id)
   check(row?.jsonrpc==='2.0'&&Object.hasOwn(row,'result')&&!Object.hasOwn(row,'error'))
   validate(q,row.result)
   return row.result
  })
  return values
 }
 async function drain(){
  while(queue.length){
   const batch=queue.splice(0,3)
   try{
    const values=await send(batch)
    batch.forEach((j,i)=>j.resolve(values[i]))
   }catch(e){
    failure=e
    for(const j of [...batch,...queue.splice(0)])j.reject(e)
    break
   }
  }
  active=false
 }
 return async function raw(method,args=[]){
  if(failure)throw failure
  stop.throwIfAborted()
  check(Array.isArray(args)&&id<48,'READ_SCOPE')
  const params=JSON.parse(JSON.stringify(args))
  let ok=false
  try{ok=allowed(method,params,head,anchors)}catch{}
  check(ok,'READ_SCOPE')
  return new Promise((resolve,reject)=>{
   queue.push({q:{jsonrpc:'2.0',id:++id,method,params},resolve,reject})
   if(!active){active=true;queueMicrotask(drain)}
  })
 }
}
