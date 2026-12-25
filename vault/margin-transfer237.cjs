'use strict'
const {getAddress,verifyMessage,hexlify,toUtf8Bytes,randomBytes,toQuantity}=require('ethers')
const F=require('../automation/v5/finality.cjs')
const {check,hash}=F
const Route=require('../automation/activation21/route237.cjs')
const Fees=require('./fees234.cjs')
const Atomic=require('./atomic232.cjs')
const V=require('./verified-v5.cjs')
function journal(store,r,from){
 const key=['prommx.margin.1',r.chain,r.source,r.plan,getAddress(from)].join(':')
 const read=()=>{
  const rows=JSON.parse(store.getItem(key)??'[]')
  check(Array.isArray(rows)&&rows.every(i=>i.plan===r.plan&&i.chain===r.source&&i.account===r.user&&i.tx.from===from&&
   Number.isSafeInteger(i.at)&&i.tx.data===Route.payload(r,from,BigInt(i.amount),i.kind).data),'Check local funding history. Do not resend.')
  return rows
 }
 const open=()=>read().find(x=>!['Failed','Approval finalized','Reconciled'].includes(x.state))
 const save=(item,create=false)=>{
  const rows=read(),prior=open()
  if(create)check(!prior&&!rows.some(i=>i.nonce===item.nonce),'Transfer already reserved. Recover it first.')
  else check(prior&&prior.id===item.id&&(!prior.hash||prior.hash===item.hash),'Transfer changed in another tab.')
  const next=[item,...rows.filter(i=>i.id!==item.id)]
  store.setItem(key,JSON.stringify(next))
  check(read()[0].id===item.id,'Funding history unavailable.')
 }
 return {key,read,open,save}
}
function source(r){return ChainRegistry.get('hyperevm-'+r.network)}
async function identity(wallet,r){
 const [chain,list]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>wallet.request({method})))
 check(list?.[0]&&+chain===r.source&&wallet===window.ethereum,'Select HyperEVM '+r.network+' and retry.')
 const who=getAddress(list[0])
 check(who===r.user||who===r.treasury,'Use the dedicated account or its Treasury.')
 return who
}
async function claim(wallet,r){
 check(await identity(wallet,r)===r.user,'Connect the dedicated account first.')
 const msg=['PROMMX Protocol • Prove control of hedge account only',location.origin,'No token approval or transfer.',
  'Account '+r.user,'Treasury '+r.treasury,'HyperEVM '+r.source,'Plan '+r.plan,Date.now(),hexlify(randomBytes(32))].join('\n')
 const sig=await wallet.request({method:'personal_sign',params:[hexlify(toUtf8Bytes(msg)),r.user]})
 check(verifyMessage(msg,sig)===r.user&&await identity(wallet,r)===r.user,'Control proof did not match.')
 return {plan:r.plan,until:Date.now()+600000}
}
async function preflight(r,from,amount,control,wallet,load){
 const signal=AbortSignal.timeout(30000),c=ChainRegistry.get(r.network)
 const raw=ChainRegistry.rpc(source(r),signal)
 const [s,v]=await Promise.all([
  Atomic.release(c,signal).then(m=>Atomic.open(ChainRegistry,c,signal,m)),
  raw('eth_getBlockByNumber',['latest',false]).then(b=>Route.probe(raw,r,b,from))])
 check(s.account===r.user&&s.treasury===r.treasury&&s.minMargin===BigInt(r.min),'V5 identity or floor changed.')
 const kind=v.allowance>=amount?'deposit':'approve'
 const tx=Route.payload(r,from,amount,kind)
 check(v.balance>=amount,'Insufficient HyperEVM USDC.')
 const [account,latest,pending,other,sim,gas,price,who,block]=await Promise.all([load(),
  raw('eth_getTransactionCount',[from,'latest']),raw('eth_getTransactionCount',[from,'pending']),
  wallet.request({method:'eth_getTransactionCount',params:[from,'pending']}),
  raw('eth_call',[tx,'latest']),raw('eth_estimateGas',[tx]),raw('eth_gasPrice',[]),
  identity(wallet,r),wallet.request({method:'eth_getBlockByNumber',params:[v.block.number,false]})])
 check(block?.hash===v.block.hash&&from===who,'Wallet source or block changed.')
 check(BigInt(latest)===BigInt(pending)&&BigInt(latest)===BigInt(other),'Resolve pending nonce before funding.')
 check(kind==='approve'?BigInt(sim)===1n:sim==='0x','Route simulation failed.')
 V.fresh(s)
 const item=Route.intent(r,from,amount,account,v,control?.plan===r.plan&&control.until>Date.now())
 const fees=Fees.estimate(gas,price,v.block,v.native,0n)
 return {...item,fees,nonce:toQuantity(BigInt(latest)),balance:String(v.balance),min:r.min,
  revision:String(s.revision),sequence:String(s.sequence),at:Date.now(),verifiedAt:Math.min(account.at,account.l1At,+v.block.timestamp*1000)}
}
function unchanged(before,after){
 for(const k of ['account','plan','chain','kind','amount','balance','allowance','before','net','nonce','min','revision','sequence'])
  check(before[k]===after[k],k+' changed. Review the transfer again.')
 Fees.within(before.fees,after.fees)
}
async function send(r,from,amount,control,wallet,load,valid,display){
 check(navigator.locks&&valid(),'Secure wallet session required.')
 const j=journal(localStorage,r,from)
 check(!j.open(),'Review the pending transfer first.')
 TxReview.start('Review Margin Deposit')
 try{
  const prepare=()=>preflight(r,from,amount,control,wallet,load)
  const first=await prepare()
  const expires=Date.now()+180000
  const tx={...first.tx,...first.fees.fields,chainId:toQuantity(r.source),nonce:first.nonce}
  const ok=await TxReview.ask({title:'Review Margin Deposit',prepared:true,rows:{Action:first.kind==='approve'?'Approve exact USDC':'Deposit to Perps',
   ...display(first),...Fees.display(first.fees),Nonce:first.nonce},data:tx,expires,visual:true,valid,
   notice:'Approval and deposit require separate confirmations. Reject any wallet changes. A Perps credit cannot be undone.'})
  if(!ok)return
  await navigator.locks.request(j.key,async()=>{
   check(!j.open()&&valid(),'Session changed or another transfer is pending.')
   const next=await prepare()
   unchanged(first,next)
   check(valid()&&await identity(wallet,r)===from&&Date.now()<expires&&Date.now()-next.verifiedAt<15000,'Expired review or changed wallet.')
   const item={...first,id:hexlify(randomBytes(16)),state:'Awaiting Wallet'}
   j.save(item,true)
   try{
    item.hash=await TxReview.handoff(wallet,{method:'eth_sendTransaction',params:[tx]})
    item.state='Submitted'
    j.save(item)
   }catch(e){
    if(+e?.code===4001){
     // A conclusive wallet rejection is the only pre-broadcast release.
     const rows=j.read()
     check(rows[0].id===item.id&&!rows[0].hash,'Recovery Required')
     localStorage.setItem(j.key,JSON.stringify(rows.slice(1)))
    }else j.save({...item,state:'Recovery Required'})
    throw e
   }
   TxReview.finish('Submitted · '+item.hash+' · follow the receipt in Funding History.')
  })
 }catch(e){TxReview.failure(e)}
}
async function confirm(raw,r,item){
 check(hash(item.hash)&&+await raw('eth_chainId',[])===r.source,'Wrong network or hash.')
 const receipt=await raw('eth_getTransactionReceipt',[item.hash])
 if(!receipt)return {...item,state:item.block?'Recovery Required':'Pending Confirmation'}
 const [tx,block,fin]=await Promise.all([raw('eth_getTransactionByHash',[item.hash]),
  raw('eth_getBlockByNumber',[receipt.blockNumber,false]),raw('eth_getBlockByNumber',['finalized',false])])
 const success=Route.checkReceipt(r,item,tx,receipt,block)
 const bill=await Fees.verify(raw,item,tx,receipt,block)
 check(!item.block||item.block===block.hash,'Reorganization detected. Recover by hash.')
 const saved={...item,block:block.hash,bill,includedAt:+block.timestamp*1000}
 if(!fin||BigInt(fin.number)<BigInt(block.number))return {...saved,state:'Finality Pending'}
 check(hash(fin.hash)&&(await raw('eth_getBlockByNumber',[fin.number,false]))?.hash===fin.hash&&
  (await raw('eth_getBlockByNumber',[block.number,false]))?.hash===block.hash,'Canonical checkpoint changed.')
 return {...saved,finalized:true,confirmed:success,state:!success?'Failed':item.kind==='approve'?'Approval finalized':'Pending Confirmation'}
}
async function recover(r,from,given,load,funding){
 const j=journal(localStorage,r,from)
 return navigator.locks.request(j.key,async()=>{
  const old=j.open()
  check(old&&(!given||!old.hash||given===old.hash),'Check the saved hash. Never resend.')
  const item={...old,hash:old.hash||given}
  const raw=ChainRegistry.rpc(source(r),AbortSignal.timeout(18000))
  const row=await confirm(raw,r,item)
  // Never bind a user-supplied recovery hash before verifying the signed envelope.
  check(old.hash||row.block,'No verified receipt for this hash yet.')
  if(row.confirmed&&row.kind==='deposit'){
   const c=ChainRegistry.get(r.network),signal=AbortSignal.timeout(18000)
   const [d,f,ledger]=await Promise.all([load(),funding(),Atomic.release(c,signal).then(m=>
    Atomic.open(ChainRegistry,c,signal,m)).then(s=>V.readProjection(s)).catch(()=>null)])
   row.state=Route.credit(r,row,d,f.events,ledger?.state)
  }
  j.save(row)
  return row.state
 })
}
module.exports={source,claim,identity,preflight,unchanged,send,confirm,recover,journal}
