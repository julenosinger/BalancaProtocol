'use strict'
const {getAddress,Interface}=require('ethers')
const {fresh,abi,erc,ensure,wrapper,verifyWrap}=require('./operations.cjs')
const WalletNonce=require('./wallet-nonce.cjs')
const Fees=require('./fees234.cjs')
const validHash=h=>/^0x[0-9a-f]{64}$/i.test(h)&&BigInt(h)>0n
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase()
const title={reconcileAtomic:'Reconcile position',observe:'Report market',attest:'Attest reference',wrap:'Wrap HYPE',unwrap:'Unwrap WHYPE',deposit:'Deposit',withdraw:'Withdrawal',resume:'Resume Market',pause:'Pause Market',
 setLimits:'Market configuration',swap:'Swap',approve:'Approval'}
function journal(storage,chain,from){
 const key='balanca:manual-v4:'+chain+':'+getAddress(from)
 const list=()=>JSON.parse(storage.getItem(key)||'[]')
 const pending=()=>list().find(r=>!r.included&&!r.finalized)
 const put=row=>{
  ensure(row.chain===chain&&row.tx.from===from,'Wrong transaction scope.')
  const rows=[row,...list().filter(r=>r.nonce!==row.nonce)]
  let final=0
  storage.setItem(key,JSON.stringify(rows.filter(r=>!r.finalized||++final<=30)))
 }
 const reserve=p=>{
  const rows=list()
  ensure(!pending(),'Previous submission pending. Check its receipt before signing.')
  ensure(!rows.some(r=>BigInt(r.nonce)>=BigInt(p.nonce)),'Nonce already used. Refresh the wallet.')
  const row={chain,kind:p.kind,nonce:p.nonce,tx:p.tx,amm:p.amm,revision:p.revision,created:Date.now(),hash:null}
  if(p.version===5)row.version=5
  if(p.fees)row.fees=p.fees
  if(p.atomic)row.atomic={...p.atomic,id:p.simulation}
  put(row)
  return row
 }
 const reject=row=>storage.setItem(key,JSON.stringify(list().filter(r=>r.nonce!==row.nonce||r.hash)))
 return {key,list,pending,reserve,put,reject}
}
// The same chain, sender, nonce, destination, value and calldata must be recovered.
// A user's hash is never a new submission instruction.
function match(row,tx,hash){
 ensure(validHash(hash)&&(!row.hash||same(row.hash,hash))&&same(tx?.hash,hash)&&same(tx.from,row.tx.from)&&
  same(tx.to,row.tx.to)&&same(tx.input,row.tx.data)&&BigInt(tx.chainId)===BigInt(row.chain)&&
  BigInt(tx.value)===BigInt(row.tx.value)&&BigInt(tx.nonce)===BigInt(row.nonce),'Hash does not match the recorded transaction.')
}
const events=new Interface(['event AtomicTrade(bytes32 indexed scope,bytes32 indexed id,bytes32 prices)',
 'event Checkpoint(bytes32 indexed scope,uint256 sequence,bytes32 info,bytes32 read)'])
function verifiedTrade(row,receipt){
 const p=row.atomic
 const pair=row.kind==='reconcileAtomic'
 ensure((pair&&p.id==='0x'||row.kind==='swap'&&validHash(p.id))&&same(row.tx.to,row.amm),'Invalid V5 receipt target.')
 const logs=receipt.logs.filter(l=>same(l.address,row.amm)&&!l.removed&&same(l.transactionHash,row.hash)&&same(l.blockHash,receipt.blockHash))
 const matches=(contract,name,test)=>logs.filter(l=>{
  const e=contract.parseLog(l)
  return e?.name===name&&test(e.args)
 }).length===1
 return matches(events,'Checkpoint',a=>a.scope===p.scope&&a.sequence===BigInt(p.sequence)&&a.info===p.info&&a.read===p.read)&&(pair||
  matches(events,'AtomicTrade',a=>a.scope===p.scope&&a.id===p.id&&a.prices===p.prices)&&
  matches(abi,'Swap',a=>a.id===p.id&&same(a.trader,row.tx.from)&&a.buy===p.buy&&a.size===BigInt(p.size)&&
   a.quote.input===BigInt(p.input)&&a.quote.output===BigInt(p.output)&&a.quote.version===BigInt(row.revision)+4n&&a.quote.fee===BigInt(p.fee)))
}
function event(row,receipt){
 if(row.atomic)return verifiedTrade(row,receipt)
 const {kind,tx}=row,i=['wrap','unwrap'].includes(kind)?wrapper:kind==='approve'?erc:abi,args=i.decodeFunctionData(kind==='wrap'?'deposit':kind==='unwrap'?'withdraw':kind,tx.data)
 const name={observe:'Observation',wrap:'Transfer',unwrap:'Transfer',deposit:'Capital',withdraw:'Capital',resume:'Unpaused',pause:'Paused',approve:'Approval',swap:'Swap',setLimits:'Risk'}[kind]
 return receipt.logs.some(l=>{
  if(!same(l.address,tx.to)||l.removed||!same(l.transactionHash,row.hash)||!same(l.blockHash,receipt.blockHash))return false
  const e=i.parseLog(l)
  if(e?.name!==name)return false
  const a=e.args
  if(kind==='observe')return a[0]===BigInt(row.revision)+1n&&abi.encodeFunctionData('observe',[a[1]])===tx.data
  if(kind==='unwrap')return same(a[0],tx.from)&&BigInt(a[1])===0n&&a[2]===args[0]
  if(kind==='wrap')return BigInt(a[0])===0n&&same(a[1],tx.from)&&a[2]===BigInt(tx.value)
  if(kind==='approve')return same(a[0],tx.from)&&same(a[1],row.amm)&&a[2]===args[1]
  if(kind==='swap')return same(a.trader,tx.from)&&a.buy===args[0]&&a.size===args[1]&&a.quote.input===args[2]&&a.quote.output===args[3]&&a.quote.version===args[5]
  if(kind==='setLimits')return args.every((v,k)=>v===a[k])
  if(name==='Capital')return same(a[0],args[0])&&a[1]>BigInt(row.revision)
  return same(a[0],tx.from)
 })
}
const position=new Interface(['function sequence() view returns(uint256)'])
async function settlement(raw,row,r){
 // The two Capital logs describe this swap. End-of-block state may include
 // another trade, so compare revision / nonce floors, not exact equality.
 const p=row.atomic,base=BigInt(row.revision)+4n
 const read=async(name,args=[],to=row.amm,i=abi)=>i.decodeFunctionResult(name,
  await raw('eth_call',[{to,data:i.encodeFunctionData(name,args)},r.blockNumber]))
 const [[nonce],[revision],[mandate],[sequence],...tokens]=await Promise.all([
  read('nonces',[row.tx.from]),read('revision'),read('hedgeMandate'),read('sequence',[],p.mandate,position),
  ...p.tokens.map(async(token,index)=>{
   const rev=base+BigInt(index+1)
   const log=r.logs.filter(l=>!l.removed&&same(l.address,row.amm)&&same(l.transactionHash,row.hash)&&
    same(l.blockHash,r.blockHash)).map(l=>abi.parseLog(l)).filter(e=>e?.name==='Capital'&&same(e.args[0],token)&&e.args[1]===rev)
   ensure(log.length===1,'V5 reserve change missing.')
   const [[reserves,committed,hedge,fees],[available],[actual,tracked]]=await Promise.all(
    ['ledger','available','reconcile'].map(k=>read(k,[token])))
   ensure(actual>=tracked&&tracked===reserves+fees&&available===reserves-committed-hedge,'V5 settlement imbalance.')
   return {token,postTrade:log[0].args[2].map(String),available:String(available),actual:String(actual),tracked:String(tracked)}
  })])
 ensure(same(mandate,p.mandate)&&nonce>BigInt(p.nonce)&&sequence>=BigInt(p.sequence)&&revision>=base+2n,
  'V5 settlement state inconsistent.')
 return {revision:String(revision),nonce:String(nonce),sequence:String(sequence),tokens}
}
async function receipt(raw,row,hash=row.hash){
 ensure(validHash(hash),'Enter a valid transaction hash.')
 const [chain,tx,r]=await Promise.all([raw('eth_chainId'),raw('eth_getTransactionByHash',[hash]),raw('eth_getTransactionReceipt',[hash])])
 ensure(BigInt(chain)===BigInt(row.chain),'Wrong receipt network.')
 if(!tx&&row.hash===hash&&!r)return {...row,included:false,finalized:false}
 match(row,tx,hash)
 const next={...row,hash,included:false,finalized:false}
 if(!r)return next
 ensure(['0x1','0x0'].includes(r.status)&&validHash(r.blockHash)&&same(tx.blockHash,r.blockHash)&&tx.blockNumber===r.blockNumber&&
  same(r.from,row.tx.from)&&same(r.to,row.tx.to)&&same(r.transactionHash,hash),'Inconsistent receipt.')
 const [b,final]=await Promise.all([raw('eth_getBlockByNumber',[r.blockNumber,false]),raw('eth_getBlockByNumber',['finalized',false]).catch(()=>null)])
 ensure(same(b?.hash,r.blockHash)&&b.number===r.blockNumber,'Block changed · recovery required.')
 const reverted=r.status==='0x0'
 if(row.fees){
  try{next.cost=await Fees.verify(raw,next,tx,r,b)}
  catch{next.cost={evidence:'UNRESOLVED'}}
 }
 if(!reverted&&row.kind==='attest'){
  // V4 attest does not emit a log. Require an exact state match at inclusion.
  const args=abi.decodeFunctionData('attest',tx.input)
  const values=await Promise.all(['referencePrice','referenceTime'].map(async k=>
   abi.decodeFunctionResult(k,await raw('eth_call',[{to:row.amm,data:abi.encodeFunctionData(k)},r.blockNumber]))[0]))
  ensure(values.every((v,i)=>v===args[i]),'Reference state differs at inclusion.')
 }else ensure(reverted||event(next,r),row.atomic?'V5 checkpoint, swap or atomic trade event missing.':'Expected V4 or ERC-20 event missing. Inspect the receipt.')
 if(!reverted&&row.version===5&&row.chain===99901&&['withdraw','deposit'].includes(row.kind)){
  const [token,qty]=abi.decodeFunctionData(row.kind,row.tx.data)
  const [source,target]=row.kind==='deposit'?[row.tx.from,row.amm]:[row.amm,row.tx.from]
  const paid=r.logs.filter(l=>same(l.address,token)&&!l.removed&&same(l.transactionHash,row.hash)&&same(l.blockHash,r.blockHash))
   .map(l=>wrapper.parseLog(l)).filter(e=>e?.name==='Transfer'&&same(e.args[0],source)&&same(e.args[1],target)&&e.args[2]===qty)
  ensure(paid.length===1&&same(row.tx.to,row.amm),'Cannot verify the reserve transfer. Inspect Activity before signing.')
  next.reserveTransfer={token,amount:String(qty)}
 }
 if(!reverted&&row.kind==='reconcileAtomic'){
  const at=async(to,i,name,args=[])=>i.decodeFunctionResult(name,await raw('eth_call',[{to,data:i.encodeFunctionData(name,args)},r.blockNumber]))[0]
  const [nonce,seq,revision,contract]=await Promise.all([at(row.amm,abi,'nonces',[row.tx.from]),
   at(row.atomic.mandate,position,'sequence'),at(row.amm,abi,'revision'),at(row.amm,abi,'hedgeMandate')])
  ensure(nonce>BigInt(row.atomic.nonce)&&seq>=BigInt(row.atomic.sequence)&&revision>=BigInt(row.revision)+2n&&
   same(contract,row.atomic.mandate),'Reconciliation not verified.')
  next.settlement={nonce:String(nonce),sequence:String(seq),revision:String(revision)}
 }
 if(!reverted&&row.atomic?.tokens)next.settlement=await settlement(raw,row,r)
 const finalized=!!final&&BigInt(final.number)>=BigInt(r.blockNumber)&&
  same((await raw('eth_getBlockByNumber',[final.number,false]))?.hash,final.hash)
 ensure(same((await raw('eth_getBlockByNumber',[r.blockNumber,false]))?.hash,r.blockHash),'Block reorganized · recover the receipt.')
 return {...next,block:r.blockNumber,blockHash:r.blockHash,stamp:Number(b.timestamp)*1000,included:true,finalized,reverted}
}
async function dispatch({s,p,provider,log,valid,handoff,checkpoint}){
 const {tx}=p
 fresh(s)
 if(p.kind==='wrap'){
  ensure(tx.to===s.c.wrapped&&tx.data===wrapper.encodeFunctionData('deposit')&&BigInt(tx.value)>0n&&
   await verifyWrap(s,'latest')===p.implementation,'WHYPE changed. Review again.')
 }else if(p.kind==='unwrap'){
  const [amount]=wrapper.decodeFunctionData('withdraw',tx.data)
  ensure(tx.to===s.c.wrapped&&BigInt(tx.value)===0n&&amount>0n&&wrapper.encodeFunctionData('withdraw',[amount])===tx.data&&
   await verifyWrap(s,'latest')===p.implementation,'WHYPE changed. Review again.')
 }else ensure(BigInt(tx.value)===0n,'Unexpected native value.')
 const read=(method,params=[])=>provider.request({method,params})
 // All independent checks finish before journal reservation. The only
 // wallet write stays below the last freshness and economic guard.
 const trade=s.plan&&(p.kind==='swap'||p.kind==='approve')
 const [accounts,chain,nonce,current,head,rev,output,feeRead]=await Promise.all([
  read('eth_accounts'),read('eth_chainId'),trade?WalletNonce.pending(read,tx.from,s.c.chain,valid):read('eth_getTransactionCount',[tx.from,'pending']),
  s.raw('eth_getTransactionCount',[tx.from,'pending']),s.raw('eth_getBlockByNumber',[s.b.tag,false]),
  s.raw('eth_call',[{to:s.a.address,data:abi.encodeFunctionData('revision')},'latest']),s.raw('eth_call',[tx,'latest']),
  p.fees?Promise.all([s.raw('eth_estimateGas',[tx]),s.raw('eth_gasPrice'),
   s.raw('eth_getBlockByNumber',['latest',false]),s.raw('eth_getBalance',[tx.from,'latest'])]):null,
  checkpoint?.()])
 ensure(same(accounts?.[0],tx.from)&&BigInt(chain)===BigInt(s.c.chain),'Wallet or network changed.')
 ensure(valid(),'Wallet changed or review evidence expired. No request sent.')
 if(trade)ensure(WalletNonce.quantity(current)&&WalletNonce.quantity(p.nonce),WalletNonce.message)
 ensure(BigInt(current)===BigInt(p.nonce)&&BigInt(nonce)===BigInt(p.nonce),'Pending nonce changed. Review again.')
 ensure(head?.hash===s.b.hash&&BigInt(rev)===s.revision&&output===p.simulation,'Contract changed. Review again.')
 fresh(s)
 if(p.fees){
  const [gas,price,latest,balance]=feeRead
  const updated=Fees.estimate(gas,price,latest,balance,tx.value)
  Fees.within(p.fees,updated)
  ensure(BigInt(balance)>=BigInt(p.fees.worstWei)+BigInt(tx.value)&&valid(),'Balance or wallet changed. Review again.')
  fresh(s)
 }
 const attempt=log.reserve(s.plan?{...p,version:5}:p)
 let hash
 try{
  hash=await handoff(provider,{method:'eth_sendTransaction',params:[{...tx,...p.fees?.fields,nonce:p.nonce,chainId:'0x'+p.chain.toString(16)}]})
  ensure(validHash(hash),'Submission uncertain · recover by hash.')
 }catch(e){
  if(Number(e.code)===4001)log.reject(attempt)
  throw e
 }
 const submitted={...attempt,hash}
 log.put(submitted)
 return submitted
}
function status(row){
 return title[row.kind]+(!row.hash?' · recover by hash':!row.included?' · transaction pending':
  (row.reverted?' failed':' confirmed')+(row.finalized?' · finalized':' · included, finality pending'))
}
module.exports={journal,receipt,dispatch,status,match,event,title,validHash}
