const OperationJournal=(()=>{
 const node=typeof module==='object'
 const S=node?require('./reconciliation'):Settlement
 const C=node?require('../multi/registry'):ChainRegistry
 const {check}=node?require('../balances/common'):BalanceData
 const prefix='balanca:proof:v1:'
 const closed=r=>['Finalized','Rejected','Expired quote','Failed definitively'].includes(r.state)
 const lockKey=r=>[r.key,r.owner.toLowerCase(),r.stage==='transfer'?r.recipient.toLowerCase()+'-'+r.amount:r.stage==='deposit'?'deposit-'+r.amount:'approval'].join(':')
 function create(storage,locks,sync=null){
  const get=id=>JSON.parse(storage.getItem(prefix+id))
  function list(key,owner){
   const rows=[]
   for(let i=0;i<storage.length;i++){
    const k=storage.key(i)
    if(!k?.startsWith(prefix))continue
    const r=JSON.parse(storage.getItem(k))
    check(prefix+r.id===k,'Damaged operation journal')
    if(r.key===key&&r.owner.toLowerCase()===owner.toLowerCase())rows.push(r)
   }
   return rows.sort((a,b)=>b.updated-a.updated)
  }
  function write(row,state,patch={}){
   const updated=Date.now()
   const next={...row,...patch,id:row.id,state,updated,history:[...row.history,{state,updated}]}
   storage.setItem(prefix+row.id,JSON.stringify(next))
   return next
  }
  function prepare(p){
   const c=C.get(p.key)
   const r={id:crypto.randomUUID(),key:p.key,env:c.env,owner:p.owner,stage:p.stage,block:p.block,
    recipient:p.recipient,amount:String(p.amount),intent:p.typed?.message,at:p.time,history:[]}
   if(r.intent){
    r.specHash=S.specHash(c,r)
    const fees=p.typed.fees
    S.circle(c,{...r,transferId:r.id},{fees,destinationDomain:r.intent.spec.destinationDomain,
     burnIntents:[{...r.intent,transferSpecHash:r.specHash}]},r.id)
   }
   check(!get(r.id),'Duplicate operation')
   return write(r,'Quoted')
  }
  function locked(row,fn){
   check(locks?.request,'Browser locking unavailable · read only')
   return locks.request(prefix+lockKey(row),{ifAvailable:true},lock=>{
    check(lock,'Operation active in another tab')
    const r=get(row.id)
    check(r&&lockKey(row)===lockKey(r),'Operation changed')
    return fn(r)
   })
  }
  function submit(row,run){
   return locked(row,async r=>{
    check(r.state==='Quoted','Already submitted')
    if(Date.now()-r.at>=30000){write(r,'Expired quote');throw Error('Expired quote')}
    check(!list(r.key,r.owner).some(other=>other.state!=='Quoted'&&!closed(other)&&lockKey(other)===lockKey(r)),
     'Matching operation unresolved · recover it first')
    let sent=false
    r=write(r,r.intent?'Signature requested':r.stage==='deposit'?'Deposit requested':'Approval requested')
    try{
     if(sync)await sync(r)
     await run(update=>{
      sent=true
      const {hash,transferId,salt,nonce}=update
      const patch=Object.fromEntries(Object.entries({hash,transferId,salt,nonce}).filter(([,x])=>x!=null))
      r=write(r,transferId?'Burn intent':hash?'Confirmation pending':'Signed',patch)
      return sync?sync(r).then(()=>r):r
     })
     return r
    }catch(e){
     r=write(r,!sent&&e.code===4001?'Rejected':'Recovery required')
     if(sync&&r.cloudVersion)await sync(r).catch(()=>{})
     throw e
    }
   })
  }
  function recover(row,signal,burnHash,lookup,verify=S.reconcile){
   return locked(row,async r=>{
    check(!['Quoted','Expired quote','Rejected'].includes(r.state),'No submission')
    try{
     const result=await verify(r,signal,burnHash,lookup)
     signal.throwIfAborted()
     for(const other of list(r.key,r.owner)){
      if(other.id!==r.id&&((result.hash&&other.hash?.toLowerCase()===result.hash.toLowerCase())||
        result.transferId&&result.transferId===other.transferId))throw Error('Proof belongs to another operation')
     }
     if(result.destination)r=write(r,'Attestation used')
     if(result.destination)r=write(r,'Mint verified')
     if(result.state==='Finalized')r=write(r,'Reconciled')
     if(r.hash&&result.hash&&r.hash.toLowerCase()!==result.hash.toLowerCase())
      result.replaced=[...(r.replaced||[]),{hash:r.hash,nonce:r.nonce}]
     r=write(r,result.state,result)
     if(sync)await sync(r)
     return r
    }catch(e){
     if(!signal.aborted)write(r,'Recovery required')
     throw e
    }
   })
  }
  return {list,prepare,submit,recover}
 }
 return {create,closed,prefix}
})()
if(typeof module==='object')module.exports=OperationJournal
