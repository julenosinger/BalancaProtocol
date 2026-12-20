// Only the two USDC Gateway domains. No private material is persisted.
const CapitalGateway=(()=>{
 const node=typeof module==='object'
 const C=node?require('./registry'):ChainRegistry
 const D=node?require('../balances/common'):BalanceData
 const {validAddress,check,post,uint,decimal}=D
 const word=x=>x.toString(16).replace(/^0x/,'').toLowerCase().padStart(64,'0')
 const bytes=x=>'0x'+word(x)
 const fields=(map)=>Object.entries(map).map(([name,type])=>({name,type}))
 const types={
  EIP712Domain:fields({name:'string',version:'string'}),
  TransferSpec:fields({version:'uint32',sourceDomain:'uint32',destinationDomain:'uint32',
    sourceContract:'bytes32',destinationContract:'bytes32',sourceToken:'bytes32',destinationToken:'bytes32',
    sourceDepositor:'bytes32',destinationRecipient:'bytes32',sourceSigner:'bytes32',destinationCaller:'bytes32',
    value:'uint256',salt:'bytes32',hookData:'bytes'}),
  BurnIntent:fields({maxBlockHeight:'uint256',maxFee:'uint256',spec:'TransferSpec'})
 }
 const goodHash=s=>typeof s==='string'&&/^0x[a-f0-9]{64}$/i.test(s)
 function pair(c){
  check(C.get(c.key)===c&&c.domain,'Select Arc or HyperEVM')
  return C.get((c.domain===19?'arc-':'hyperevm-')+c.env)
 }
 function specFor(c,owner,recipient,amount){
  const to=pair(c)
  check(validAddress(owner)&&validAddress(recipient)&&typeof amount==='bigint'&&amount>0n&&amount<2n**256n,'Check addresses and amount')
  const salt='0x'+Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
  return {version:1,sourceDomain:c.domain,destinationDomain:to.domain,sourceContract:bytes(c.wallet),
   destinationContract:bytes(to.minter),sourceToken:bytes(c.usdc),destinationToken:bytes(to.usdc),
   sourceDepositor:bytes(owner),destinationRecipient:bytes(recipient),sourceSigner:bytes(owner),
   destinationCaller:bytes(0n),value:String(amount),salt,hookData:'0x'}
 }
 async function quote(c,spec,signal,send=post){
  const response=await send(c.gateway+'/estimate?enableForwarder=true',[{spec}],signal)
  const e=response.body?.[0]?.burnIntent
  check(response.body?.length===1&&e?.spec&&response.fees?.token==='USDC','No USDC quote')
  for(const [key,value] of Object.entries(spec)){
   const actual=e.spec[key]
   const match=typeof value==='string'&&value.startsWith('0x')&&key!=='hookData'&&key!=='salt'&&/^0x[0-9a-f]{40}$/i.test(actual)
    ?bytes(actual):String(actual).toLowerCase()
   check(match===String(value),'Changed transfer field '+key)
  }
  for(const v of [e.maxBlockHeight,e.maxFee])check(typeof v==='string'&&/^\d{1,78}$/.test(v)&&BigInt(v)<2n**256n,'Invalid quote limit')
  return {fees:response.fees,types,domain:{name:'GatewayWallet',version:'1'},primaryType:'BurnIntent',
    message:{maxBlockHeight:e.maxBlockHeight,maxFee:e.maxFee,spec}}
 }
 async function contract(call,to,b){
  const code=await call('eth_getCode',[to,b.tag])
  check(/^0x([\da-f]{2})+$/i.test(code)&&!/^0x0+$/i.test(code),'Missing Gateway contract')
 }
 async function preview(c,owner,recipient,amount,kind,signal){
  check(['deposit','transfer','gas'].includes(kind)&&validAddress(owner)&&validAddress(recipient)&&amount>0n&&amount<2n**256n,'Invalid preview')
  const call=C.rpc(c,signal),b=await C.block(c,call)
  const base={key:c.key,owner,recipient,amount,kind,time:b.time,block:b.height}
  let tx,stage=kind
  if(kind==='gas'){
   check(amount<2n**256n,'Amount overflow')
   tx={from:owner,to:recipient,value:'0x'+amount.toString(16)}
  }else{
   const dest=pair(c)
   const [balance]=await Promise.all([C.asset(c,call,owner,b),contract(call,c.wallet,b)])
   if(kind==='transfer'){
    const other=C.rpc(dest,signal),anchor=await C.block(dest,other)
    await Promise.all([contract(other,dest.minter,anchor),C.asset(dest,other,recipient,anchor)])
    const spec=specFor(c,owner,recipient,amount)
    const [typed,balances]=await Promise.all([quote(c,spec,signal),
      post(c.gateway+'/balances',{token:'USDC',sources:[{domain:c.domain,depositor:owner}]},signal)])
    const row=balances.balances?.[0]
    check(balances.token==='USDC'&&balances.balances.length===1&&row?.domain===c.domain&&row.depositor.toLowerCase()===owner.toLowerCase(),'Wrong Gateway balance')
    const fee=BigInt(typed.message.maxFee)
    const available=decimal(row.balance)
    check(BigInt(typed.message.maxBlockHeight)>BigInt(b.height),'Expired quote')
    return {...base,typed,stage,available,fee,ready:available>=amount+fee}
   }
   check(owner.toLowerCase()===recipient.toLowerCase()&&balance>=amount,'Deposit to self only · check balance')
   const allowance=uint(await call('eth_call',[{to:c.usdc,data:'0xdd62ed3e'+word(owner)+word(c.wallet)},b.tag]),true)
   if(allowance<amount){
    stage=allowance?'reset allowance':'approve'
    tx={from:owner,to:c.usdc,data:'0x095ea7b3'+word(c.wallet)+word(allowance?0n:amount)}
   }else tx={from:owner,to:c.wallet,data:'0x47e7ef24'+word(c.usdc)+word(amount)}
  }
  const [result,gas,price]=await Promise.all([call('eth_call',[tx,b.tag]),call('eth_estimateGas',[tx]),call('eth_gasPrice')])
  if(stage==='approve'||stage==='reset allowance')check(uint(result,true)===1n,'Approval refused')
  check(typeof result==='string'&&/^0x([\da-f]{2})*$/i.test(result)&&uint(gas)>0n,'Simulation failed')
  return {...base,tx,stage,gas:uint(gas),gasCost:uint(gas)*uint(price),ready:kind==='deposit'}
 }
 async function authorize(plan,provider,signal,save,send=(wallet,request)=>wallet.request(request)){
  const c=C.get(plan.key)
  check(plan.ready&&plan.kind!=='gas'&&D.fresh(plan.time,Date.now()),'Refresh preview')
  const call=C.rpc(c,signal)
  const b=await C.block(c,call)
  check(b.height>=plan.block,'RPC height moved backwards')
  async function verify(){
   const [chain,accounts]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>provider.request({method})))
   check(!signal.aborted&&provider===window.ethereum&&uint(chain)===BigInt(c.chain)&&accounts[0]?.toLowerCase()===plan.owner.toLowerCase(),'Wallet changed')
  }
  const common={key:c.key,owner:plan.owner,stage:plan.stage,amount:String(plan.amount),recipient:plan.recipient,at:Date.now()}
  if(plan.kind==='deposit'){
   const next=await preview(c,plan.owner,plan.recipient,plan.amount,'deposit',signal)
   check(next.stage===plan.stage&&JSON.stringify(next.tx)===JSON.stringify(plan.tx),'Allowance changed · refresh')
   await verify()
   check(D.fresh(plan.time,Date.now()),'Expired preview')
   const hash=await send(provider,{method:'eth_sendTransaction',params:[next.tx]})
   check(goodHash(hash),'Invalid transaction hash')
   const saved=await save({...common,hash})
   try{
    const tx=await call('eth_getTransactionByHash',[hash])
    if(tx?.nonce&&tx.hash===hash&&tx.from.toLowerCase()===plan.owner.toLowerCase())return save({...common,hash,nonce:tx.nonce})
   }catch{}
   return saved
  }
  check(plan.kind==='transfer'&&BigInt(b.height)<BigInt(plan.typed.message.maxBlockHeight),'Expired transfer')
  const balances=await post(c.gateway+'/balances',{token:'USDC',sources:[{domain:c.domain,depositor:plan.owner}]},signal)
  const rowBalance=balances.balances?.[0]
  check(balances.token==='USDC'&&balances.balances.length===1&&rowBalance?.domain===c.domain&&
   rowBalance.depositor.toLowerCase()===plan.owner.toLowerCase()&&decimal(rowBalance.balance)>=plan.amount+plan.fee,'Recheck Gateway funds')
  await verify()
  check(D.fresh(plan.time,Date.now()),'Expired preview')
  const signature=await send(provider,{method:'eth_signTypedData_v4',params:[plan.owner,JSON.stringify({domain:plan.typed.domain,types:plan.typed.types,primaryType:plan.typed.primaryType,message:plan.typed.message})]})
  await verify()
  check(/^0x[0-9a-f]{130}$/i.test(signature)&&D.fresh(plan.time,Date.now()),'Invalid or expired signature')
  // Save the intent reference before submission. Never retry a submission automatically.
  const row={...common,salt:plan.typed.message.spec.salt,fee:String(plan.fee)}
  await save(row)
  await verify()
  check(D.fresh(plan.time,Date.now()),"Signature expired during sync")
  const r=await post(c.gateway+'/transfer?enableForwarder=true',[{burnIntent:plan.typed.message,signature}])
  check(/^[a-zA-Z0-9-]{8,100}$/.test(r.transferId),'Unknown submission status · do not resubmit')
  return save({...row,transferId:r.transferId,attested:!!(r.attestation&&r.signature)})
 }
 async function receipt(c,hash,signal){
  check(goodHash(hash),'Enter transaction hash')
  const call=C.rpc(c,signal)
  await C.block(c,call)
  const r=await call('eth_getTransactionReceipt',[hash])
  if(!r)return 'Pending or unknown'
  check(r.transactionHash.toLowerCase()===hash.toLowerCase(),'Wrong receipt')
  const pinned=await call('eth_getBlockByNumber',[r.blockNumber,false])
  check(r.blockHash===pinned.hash&&goodHash(r.blockHash),'Noncanonical receipt')
  check(['0x0','0x1'].includes(r.status),'Missing receipt status')
  return (r.status==='0x1'?'Included':'Reverted')+' · block '+uint(r.blockNumber)
 }
 async function track(c,id,signal){
  check(c.domain&&/^[a-zA-Z0-9-]{8,100}$/.test(id),'Enter transfer ID')
  const response=await fetch(c.gateway+'/transfer/'+id,{signal:AbortSignal.any([signal,AbortSignal.timeout(14000)]),redirect:'error',credentials:'omit',cache:'no-store'})
  check(response.ok,'Circle status unavailable')
  const data=await response.json()
  check((data.transferId===undefined||data.transferId===id)&&typeof data.status==='string','Unexpected transfer')
  const hash=data.transactionHash||data.forwardingDetails?.transactionHash
  const status='Unverified API report · No settlement proof · Circle · '+data.status+(data.attestation?' · Attestation issued':' · Attestation not reported')
  if(!goodHash(hash))return {status:status+' · Destination unconfirmed'}
  try{return {status:status+' · Destination '+await receipt(pair(c),hash,signal),hash}}
  catch{return {status:status+' · Destination RPC not verified',hash}}
 }
 return {pair,specFor,quote,preview,authorize,receipt,track}
})()
if(typeof module==='object')module.exports=CapitalGateway
