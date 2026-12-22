// No signing transport. Caller supplies a ChainRegistry read-only RPC function and an independently pinned build.
const {AbiCoder,Interface,keccak256,getAddress,getCreateAddress,ZeroAddress}=require('ethers')
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?
  '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x)
const check=(ok,message)=>{if(!ok)throw Error(message)}
const same=(x,y)=>typeof x==='string'&&typeof y==='string'&&x.toLowerCase()===y.toLowerCase()
const digest=async obj=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(obj)))),x=>x.toString(16).padStart(2,'0')).join('')
function runtime(artifact,observed){
 const raw=artifact.runtime
 check(/^0x([a-f0-9]{2})+$/i.test(observed)&&observed.length===raw.object.length+2,'Missing or truncated runtime')
 let stripped=observed.slice(2).toLowerCase()
 for(const group of Object.values(raw.immutableReferences)){
  let prev
  for(const {start,length} of group){
   const word=stripped.slice(start*2,(start+length)*2)
   check(!prev||prev===word,'Inconsistent immutable')
   prev=word;stripped=stripped.slice(0,start*2)+'0'.repeat(length*2)+stripped.slice((start+length)*2)
  }
 }
 check(stripped===raw.object,'Unexpected runtime')
 return keccak256(observed)
}
async function validate(data,c,pin){
 check(Object.keys(data).sort().join(',')==='contracts,schema'&&data.schema==='contractforge.deployment/v1'&&Array.isArray(data.contracts)&&
  data.contracts.length>=1&&data.contracts.length<=2,'Select a Balança manifest with one market')
 const known={}
 for(const r of data.contracts){
  check(r.chainId===c.chain&&Object.hasOwn(pin.contracts,r.contract),'Unrecognized network or contract')
  const a=pin.contracts[r.contract],i=new Interface(a.abi),name=r.contract.split(':')[1]
  check(!Object.hasOwn(known,name)&&Array.isArray(r.constructorArguments),'Duplicate or invalid contract')
  const args=r.constructorArguments
  const payload=a.creation+i.encodeDeploy(args).slice(2)
  const intent={...pin.info,contract:r.contract,constructorArguments:args,wallet:getAddress(r.wallet),chainId:c.chain,
    creationBytecodeHash:keccak256(a.creation),initCodeHash:keccak256(payload)}
  const hash=r.transactionHash
  check(/^0x[0-9a-f]{64}$/i.test(hash),'Invalid transaction hash')

  const address=getAddress(r.address)
  check(Number.isSafeInteger(r.deploymentBlock)&&r.deploymentBlock>0&&/^0x[0-9a-f]{64}$/i.test(r.blockHash)&&
   /^0x[0-9a-f]{64}$/i.test(r.runtimeBytecodeHash),'Invalid deployment identity')
  const protocol=pin.revision==='23623ce7edf5c54ebf2587c28bdf163dfdbbb2ba'
   ?{version:4,protocolRevision:pin.revision,...(name==='HedgeMandate'?{positionMaxAge:300}:{})}:{version:1}
  const expected={...intent,deploymentId:await digest(intent),contractName:name,...protocol,network:c.family+' '+c.name,
    environment:c.env,address,abi:a.abi,runtimeBytecodeHash:r.runtimeBytecodeHash,transactionHash:hash,
    deploymentBlock:r.deploymentBlock,blockHash:r.blockHash,
    explorerURL:c.explorer+'/address/'+address,verificationStatus:'receipt-and-runtime'}
  check(canonical(expected)===canonical(r),'Unexpected manifest field, ABI, hash or identity')

  known[name]={r,i,a,name,args,payload,intent,hash,expected}
 }
 check(known.BalancaAMM,'Missing AMM or foreign mandate')
 return Object.values(known)
}
async function verify(data,c,call,pin,block){
 const rows=await validate(data,c,pin)
 check(BigInt(await call('eth_chainId'))===BigInt(c.chain)&&block.chain===c.chain,'Wrong chain')
 const known={}
 for(const {r,i,a,name,args,payload,intent,hash,expected} of rows){
  const [tx,receipt]=await Promise.all([call('eth_getTransactionByHash',[hash]),call('eth_getTransactionReceipt',[hash])])
  check(receipt&&tx&&BigInt(receipt.status)===1n&&same(tx.hash,hash)&&same(receipt.transactionHash,hash)&&
    tx.to===null&&BigInt(tx.value)===0n&&same(tx.from,intent.wallet)&&same(tx.input,payload)&&
    tx.blockNumber===receipt.blockNumber&&same(tx.blockHash,receipt.blockHash)&&BigInt(tx.blockNumber)<=BigInt(block.tag),
    'Creation evidence mismatch')
  const address=getCreateAddress({from:tx.from,nonce:tx.nonce})
  const canonicalBlock=await call('eth_getBlockByNumber',[tx.blockNumber,false])
  check(same(receipt.contractAddress,address)&&same(canonicalBlock?.hash,tx.blockHash),'Reorg or address mismatch')
  const code=await call('eth_getCode',[address,block.tag])
  check(address===expected.address&&runtime(a,code)===expected.runtimeBytecodeHash&&
   receipt.transactionHash===hash&&Number(BigInt(receipt.blockNumber))===r.deploymentBlock&&receipt.blockHash===r.blockHash,
   'Unexpected manifest field, ABI, hash or identity')
  async function read(method,params=[]){
   const result=await call('eth_call',[{to:address,data:i.encodeFunctionData(method,params)},block.tag])
   return i.decodeFunctionResult(method,result)
  }
  const names=name==='BalancaAMM'?['base','usd','treasury','guardian','reporter','verifier','target','maxSize']:['vault','account','reconciler']
  const values={}
  await Promise.all(names.map(async(k,j)=>{
   const [v]=await read(k)
   const rotating=['23623ce7edf5c54ebf2587c28bdf163dfdbbb2ba','9aaba131267ef8c6dd2ab2a25eb0438cf19d53c8','4af7813430bcc9413463030f21e81d4b379d7a01'].includes(pin.revision)&&['treasury','guardian','reporter','verifier','reconciler'].includes(k)
   if(rotating)check(getAddress(v)!==ZeroAddress,'Empty current role')
   else check(typeof v==='bigint'?v===BigInt(args[j]):same(v,args[j]),'Immutable mismatch: '+k)
   values[k]=v
  }))
  if(name==='BalancaAMM'){
   check(same(values.usd,c.usdc)&&(!c.wrapped||same(values.base,c.wrapped)),'Unexpected registered pair')
   const parties=names.slice(0,6).map(k=>values[k])
   check(new Set(parties).size===6&&!parties.includes(ZeroAddress),'Invalid roles')
   for(const token of [values.base,values.usd]){
    const decimals=BigInt(await call('eth_call',[{to:token,data:'0x313ce567'},block.tag]))
    check((await call('eth_getCode',[token,block.tag]))!=='0x'&&
      (token===values.usd?decimals===6n:decimals<=18n&&10n**decimals===(await read('unit'))[0]),'Token identity mismatch')
   }
  }
  known[name]={address,values,read,iface:i,block:expected.deploymentBlock}
 }
 const amm=known.BalancaAMM,hedge=known.HedgeMandate
 check(amm&&(!hedge||same(hedge.values.vault,amm.address)),'Missing AMM or foreign mandate')
 if(hedge?.iface.hasFunction('reconcilePosition')){
  const identity=keccak256(AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],
   ['Balanca.Position.v1',c.chain,amm.address,amm.values.base,amm.values.usd]))
  const [marketId]=await hedge.read('marketId'),[maxAge]=await hedge.read('MAX_AGE')
  check(marketId===identity&&maxAge===300n,'Wrong position market or lifetime')
  hedge.values.marketId=marketId
  hedge.values.maxAge=maxAge
 }
 if(amm.iface.hasFunction('hedgeMandate')){
  const [bound]=await amm.read('hedgeMandate')
  if(bound===ZeroAddress)check((await amm.read('paused'))[0],'Unbound live market')
  else if(hedge)check(same(bound,hedge.address),'Mandate differs from AMM risk guard')
  amm.values.hedgeMandate=bound
 }
 check(same((await call('eth_getBlockByNumber',[block.tag,false])).hash,block.hash),'Observation reorg')
 return known
}
async function inspect(known,block,call){
 const a=known.BalancaAMM,h=known.HedgeMandate
 const reserve=async t=>{
  const [actual,tracked]=await a.read('reconcile',[t])
  check(actual>=tracked,'Reserve deficit')
  const [reserves,committed,hedge,fees]=await a.read('ledger',[t])
  return {token:t,actual,tracked,reserves,committed,hedge,fees,available:(await a.read('available',[t]))[0]}
 }
 const summary={block:block.height,address:a.address,rolesAndLimits:a.values,paused:(await a.read('paused'))[0],
  exposure:(await a.read('exposure'))[0],base:await reserve(a.values.base),quote:await reserve(a.values.usd)}
 if(h)summary.mandate={address:h.address,...h.values,operator:(await h.read('operator'))[0],expiry:(await h.read('expiry'))[0],maxOrder:(await h.read('maxOrder'))[0]}
 const fromBlock='0x'+Math.max(a.block,block.height-99).toString(16)
 const logs=await call('eth_getLogs',[{address:a.address,fromBlock,toBlock:block.tag}])
 summary.recentEvents=logs.slice(-20).map(log=>{
  check(!log.removed&&same(log.address,a.address),'Invalid log')
  const decoded=a.iface.parseLog(log)
  return {name:decoded.name,transaction:log.transactionHash,args:decoded.args.toArray(true)}
 })
 return summary
}
async function prepare(known,block,buy,size,from,deadlineOverride){
 const a=known.BalancaAMM,address=getAddress(from)
 check(address!==ZeroAddress&&/^[1-9]\d{0,38}$/.test(size)&&!(await a.read('paused'))[0],'Paused market or invalid request')
 const [q]=await a.read('quote',[buy,size])
 const second=Math.floor(block.time/1000)
 const deadline=deadlineOverride??second+20
 check(Number.isSafeInteger(deadline)&&deadline>second&&deadline<=second+30,'Quote expired or deadline outside market window')
 const [nonce]=await a.read('nonces',[address])
 const data=a.iface.encodeFunctionData('swap',[buy,size,q.input,q.output,deadline,q.version,nonce])
 return {chainId:block.chain,from:address,to:a.address,data,value:'0x0',maxInput:q.input,minOutput:q.output,deadline}
}
module.exports={validate,verify,inspect,prepare}
