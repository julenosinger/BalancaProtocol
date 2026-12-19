// Circle EVM Gateway contract sources pinned in EXECUTION.md.
const Settlement=(()=>{
 const node=typeof module==='object'
 const hash=node?require('./keccak').keccak256:keccak256
 const C=node?require('../multi/registry'):ChainRegistry
 const G=node?require('../multi/gateway'):CapitalGateway
 const {check,decimal,uint,validAddress}=node?require('../balances/common'):BalanceData
 const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
 const hex=x=>BigInt(x).toString(16).padStart(64,'0')
 const word=x=>'0x'+hex(x)
 const good=x=>/^0x[0-9a-f]{64}$/i.test(x)
 const event=name=>'0x'+hash(name)
 const events={
  burn:event('GatewayBurned(address,address,bytes32,uint32,bytes32,address,uint256,uint256,uint256,uint256)'),
  mint:event('AttestationUsed(address,address,bytes32,uint32,bytes32,bytes32,uint256)'),
  deposit:event('Deposited(address,address,address,uint256)'),
  approve:event('Approval(address,address,uint256)'),
  token:event('Transfer(address,address,uint256)')
 }
 function specHash(c,r){
  const expected=G.specFor(c,r.owner,r.recipient,BigInt(r.amount))
  const s=r.intent.spec
  check(good(s.salt)&&Object.keys(expected).every(k=>k==='salt'||s[k]===expected[k]),'TransferSpec mismatch')
  const packed='ca85def7'+[s.version,s.sourceDomain,s.destinationDomain].map(n=>hex(n).slice(-8)).join('')+
   [s.sourceContract,s.destinationContract,s.sourceToken,s.destinationToken,s.sourceDepositor,s.destinationRecipient,
    s.sourceSigner,s.destinationCaller,s.value,s.salt].map(hex).join('')+'00000000'
  return '0x'+hash(Uint8Array.from(packed.match(/../g),x=>parseInt(x,16)))
 }
 function circle(c,r,data,id){
  const h=specHash(c,r),item=data.burnIntents?.[0],fees=data.fees,f=fees?.perIntent?.[0]
  check(c.key===r.key&&r.env===c.env&&r.transferId===id&&/^[\w-]{8,100}$/.test(id)&&
   (data.transferId===undefined||id===data.transferId)&&data.destinationDomain===G.pair(c).domain,'Transfer identity mismatch')
  check(h===r.specHash&&data.burnIntents?.length===1&&same(item.transferSpecHash,h)&&
   String(item.maxBlockHeight)===r.intent.maxBlockHeight&&String(item.maxFee)===r.intent.maxFee,'Intent mismatch')
  check(fees?.token==='USDC'&&fees.perIntent?.length===1&&f.domain===c.domain&&same(f.transferSpecHash,h),'Fee origin mismatch')
  const fee=decimal(fees.total)
  const parts=[f.baseFee,f.transferFee,fees.forwardingFee].filter(v=>v!=null)
  check(fee>=0n&&fee<=BigInt(r.intent.maxFee)&&parts.length&&parts.reduce((sum,v)=>sum+decimal(v),0n)===fee,'Inconsistent fee or cap exceeded')
  return fee
 }
 function match(logs,address,topics,words){
  const rows=logs.filter(l=>same(l.address,address)&&topics.every((v,i)=>same(l.topics?.[i],v)))
  const l=rows[0]
  check(rows.length===1&&!l.removed&&l.topics.length===topics.length&&
   /^0x[\da-f]+$/i.test(l.data)&&l.data.length===2+64*words.length,'Missing or ambiguous event')
  const values=words.map((_,i)=>BigInt('0x'+l.data.slice(2+64*i,66+64*i)))
  check(words.every((v,i)=>v===null||BigInt(v)===values[i]),'Incorrect event amount or identity')
  return values
 }
 function burn(c,r,logs,fee){
  const a=BigInt(r.amount)
  const v=match(logs,c.wallet,[events.burn,word(c.usdc),word(r.owner),specHash(c,r)],
   [G.pair(c).domain,r.recipient,r.owner,a,fee,null,null])
  check(v[5]+v[6]===a+fee,'Burn shortfall')
 }
 function mint(c,r,logs){
  const d=G.pair(c)
  match(logs,d.minter,[events.mint,word(d.usdc),word(r.recipient),specHash(c,r)],[c.domain,r.owner,r.owner,r.amount])
  match(logs,d.usdc,[events.token,word(0),word(r.recipient)],[r.amount])
 }
 function direct(c,r,tx,logs){
  const deposit=r.stage==='deposit',a=r.stage==='reset allowance'?0n:BigInt(r.amount)
  const data=deposit?'0x47e7ef24'+hex(c.usdc)+hex(a):'0x095ea7b3'+hex(c.wallet)+hex(a)
  check(['deposit','approve','reset allowance'].includes(r.stage)&&same(tx.from,r.owner)&&same(tx.to,deposit?c.wallet:c.usdc)
    &&same(tx.input,data)&&BigInt(tx.value)===0n,'Different transaction')
  if(logs===null)return
  if(deposit){
   match(logs,c.wallet,[events.deposit,word(c.usdc),word(r.owner),word(r.owner)],[a])
   match(logs,c.usdc,[events.token,word(r.owner),word(c.wallet)],[a])
  }else match(logs,c.usdc,[events.approve,word(r.owner),word(c.wallet)],[a])
 }
 async function proof(call,txid,verify){
  check(good(txid),'Transaction hash required')
  const receipt=await call('eth_getTransactionReceipt',[txid])
  check(receipt&&same(receipt.transactionHash,txid)&&good(receipt.blockHash),'Pending or replaced · recheck hash')
  const [b,f,t]=await Promise.all([call('eth_getBlockByNumber',[receipt.blockNumber,false]),
   call('eth_getBlockByNumber',['finalized',false]),call('eth_getTransactionByHash',[txid])])
  check(same(t.hash,txid)&&same(t.blockHash,b.hash)&&same(receipt.blockHash,b.hash)&&b.number===receipt.blockNumber&&
   good(f?.hash)&&uint(f.number)>=uint(b.number)&&receipt.logs.every(l=>same(l.transactionHash,txid)&&same(l.blockHash,b.hash)),'Reorg or finality pending')
  check(t.blockNumber===b.number&&['0x0','0x1'].includes(receipt.status),'Unknown transaction')
  verify(t,receipt.logs,receipt.status==='0x0')
  return {hash:txid,height:b.number,block:b.hash}
 }
 async function reconcile(r,signal,sourceHash='',lookup=''){
  const c=C.get(r.key),call=C.rpc(c,signal)
  check(r.env===c.env&&validAddress(r.owner)&&validAddress(r.recipient)&&c.domain,'Network or address mismatch')
  const b=await C.block(c,call)
  await C.asset(c,call,r.owner,b)
  if(!r.intent){
   check(good(r.hash),'Original submission hash missing · do not link by amount')
   const txid=lookup||r.hash
   let failed=false
   const source=await proof(call,txid,(t,logs,reverted)=>{
    check(uint(t.blockNumber)>=BigInt(r.block)&&r.owner.toLowerCase()===r.recipient.toLowerCase(),'Wrong source')
    if(!same(txid,r.hash))check(r.nonce!=null&&t.nonce===r.nonce,'Replacement nonce unverified')
    direct(c,r,t,reverted?null:logs)
    failed=reverted
   })
   return {state:failed?'Failed definitively':'Finalized',source,hash:txid}
  }
  const id=r.transferId||lookup
  check(typeof id==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(id),'Recover the Circle transfer ID first')
  const response=await fetch(c.gateway+'/transfer/'+id,{signal:AbortSignal.any([signal,AbortSignal.timeout(14000)]),redirect:'error',credentials:'omit',cache:'no-store'})
  check(response.ok,'Circle unavailable')
  const data=await response.json(),fee=circle(c,{...r,transferId:id},data,id)
  const d=G.pair(c),other=C.rpc(d,signal),anchor=await C.block(d,other)
  await C.asset(d,other,r.recipient,anchor)
  const result={transferId:id,fee:String(fee),state:'Burn intent'}
  if(!good(data.transactionHash))return {...result,state:data.status==='expired'?'Expired · verify refund':'Recovery required'}
  result.destination=await proof(other,data.transactionHash,(_,logs,reverted)=>{
   check(!reverted,'Mint failed')
   mint(c,r,logs)
  })
  result.state='Mint verified'
  let txid=sourceHash||r.source?.hash
  if(!txid){
   const end=BigInt(b.height),start=BigInt(r.block)
   const logs=await call('eth_getLogs',[{address:c.wallet,fromBlock:'0x'+(end-start>999n?end-999n:start).toString(16),
    toBlock:b.tag,topics:[events.burn,word(c.usdc),word(r.owner),r.specHash]}])
   if(!logs.length)return result
   check(logs.length===1,'Ambiguous burn')
   txid=logs[0].transactionHash
  }
  result.source=await proof(call,txid,(t,logs,reverted)=>{
   check(!reverted&&uint(t.blockNumber)>=BigInt(r.block),'Invalid burn')
   burn(c,r,logs,fee)
  })
  return {...result,state:'Finalized'}
 }
 return {specHash,circle,match,burn,mint,direct,proof,reconcile,events,word}
})()
if(typeof module==='object')module.exports=Settlement
