'use strict'
// One execution lane for V5 Overview and Trading. The caller owns the UI
// generation and wallet lock. Only the foreground can promote a read to review.
const O=require('./operations.cjs'),R=require('./review235.cjs')
const pay=require('./payment236.cjs'),A=require('./atomic232.cjs')
const {constraints}=require('../automation/v5/readiness233.cjs')
const {ensure,fmt}=O

function route(q){
 if(q.w.balance<q.required)return null
 return q.w.allowance<q.required?'approveSwap':'sendSwap'
}
function checkMarket(s,payment,x){
 const fresh=require('./live-model.cjs').valid,now=Date.now()
 // Cached flags are insufficient once their source times have elapsed.
 const projection=x&&{...x,freshInfo:x.freshInfo&&fresh(x.started,now)&&fresh(x.stamp,now),
  matched:x.matched&&fresh(x.started,now)&&fresh(x.accountTime,now)&&fresh(x.external?.time,now)}
 const reasons=constraints(s,payment.buy,payment.size,projection)
 ensure(!reasons.length,'V5 · '+reasons.join(' · ')+'.')
}
function scope(s,who,payment){
 return [s.c.chain,s.plan.planHash,s.a.address,who,payment.buy,payment.size,payment.budget,s.revision,s.sequence].join('/')
}
function approval(s,who,payment,required,w,detail){
 const token=payment.buy?s.quote:s.base
 ensure(w.from===who&&w.balance>=required,'Insufficient '+token.symbol+' balance for this approval.')
 ensure(required>0n&&required<=payment.budget&&(payment.buy||payment.size===required),'Input exceeds the reviewed amount.')
 const p=O.approval(s,who,token,w.allowance,required)
 p.approvalIntent={scope:scope(s,who,payment),required}
 p.detail['Current allowance']=fmt(w.allowance,token.dp)+' '+token.symbol
 if(detail){
  p.detail.Direction=detail.Direction
  p.detail['Quoted receive · subject to renewal']=detail['Estimated receive']
 }
 p.detail['Required for this swap']=fmt(required,token.dp)+' '+token.symbol
 p.detail['Trade']=w.allowance>0n?
  'Reset allowance to zero only. This amount is above your current allowance. Use a smaller amount to keep the current approval, or review a new exact approval after the reset.':
  'Approval only. After confirmation the swap is prepared for a separate review.'
 return p
}
async function checkAllowance(s,p){
 if(!p.approvalIntent)return
 const v=p.tx.to===s.base.token?'base':'quote'
 ensure(s[v].token===p.tx.to,'Wrong approval token.')
 const w=await O.wallet({...s,call:s.raw,b:{tag:'latest'}},v,p.tx.from)
 const checked=O.approval(s,w.from,s[v],w.allowance,p.approvalIntent.required)
 ensure(w.balance>=p.approvalIntent.required&&p.tx.data===checked.tx.data,'Balance or allowance changed. Review again.')
}
async function renewApproval(s,who,payment,intent){
 ensure(scope(s,who,payment)===intent.scope,'Market, sequence or order changed. Review the exact allowance again.')
 const w=await O.wallet(s,payment.buy?'quote':'base',who)
 return approval(s,who,payment,intent.required,w)
}
// The approved amount is a token instruction, not a reusable price proof.
// A long signing round can leave too little RPC lifetime even for approve.
// A new snapshot must revalidate the SAME order and allowance. Nothing here
// can prompt a wallet, reserve a transaction nonce or broadcast.
async function simulateApproval({s,who,payment,initial,load,valid,view,progress,simulate=O.simulate,clock=Date.now}){
 const bound=initial.approvalIntent
 const height=s.b.height
 for(let attempt=0;attempt<=1;attempt++){
  ensure(valid(),'Wallet or market changed.')
  if(attempt){
   progress('Refreshing balance, exact allowance and approval gas…')
   s=await load()
   ensure(valid()&&s.b.height>=height,'Approval checkpoint changed. Review again.')
  }
  checkMarket(s,payment,view())
  ensure(scope(s,who,payment)===bound.scope,'Market, sequence or order changed. Review the exact allowance again.')
  if(!attempt&&s.b.time+15000-clock()<5000)continue
  const plan=!attempt?initial:await renewApproval(s,who,payment,bound)
  ensure(valid(),'Wallet or market changed.')
  let p
  try{p=await simulate(s,plan)}
  catch(e){
   if(!attempt&&/^Evidence expired/.test(e.message))continue
   throw e
  }
  ensure(valid(),'Selection changed.')
  if(!attempt&&!R.current(p,clock()))continue
  ensure(R.current(p,clock()),'Approval checkpoint expired. Retry when the RPC is current. No transaction sent.')
  return {p,fresh:s}
 }
}
// Confirm an immutable approval envelope. Validate a new release snapshot
// and BOTH canonical blocks, then let operation-log perform the latest
// eth_call, cost, pending nonce and wallet checks exactly once. The review
// block remains historical and is never used as a fresh authorization.
async function confirmApproval({p,who,payment,valid,load,view,progress,clock=Date.now}){
 ensure(p.kind==='approve'&&p.approvalIntent&&p.tx.from===who&&p.fees&&!p.proof,'Invalid approval scope.')
 const state=await load()
 ensure(valid()&&state.plan&&state.c.chain===p.chain&&state.a.address===p.amm&&
  state.b.height>=p.block.height&&scope(state,who,payment)===p.approvalIntent.scope,'Approval market or sequence changed. Review again.')
 checkMarket(state,payment,view())
 ensure(state.b.time<=clock()+2000&&clock()<state.b.time+15000,'Approval checkpoint expired.')
 progress('Verifying current approval, gas, nonce and wallet…')
 const checkpoint=async()=>{
  const [b]=await Promise.all([state.raw('eth_getBlockByNumber',[p.block.tag,false]),checkAllowance(state,p)])
  ensure(valid()&&b?.hash===p.block.hash&&b.number===p.block.tag,'Review checkpoint or wallet changed. No request sent.')
 }
 return {s:state,checkpoint}
}
// Rechecking the exact, still fresh calldata avoids burning a whole round
// for an immediate confirmation. Dispatch still performs latest eth_call,
// nonce, fees, balance, canonical block, service and account checks.
function remaining(p,now=Date.now()){
 return Math.min(p.until,p.proof.expires,p.block.time+15000)-now
}
// The review budget is user time only. It is never an authorization clock.
const reviewMs=180000
function windowFor(p,now=Date.now()){
 const evidence=remaining(p,now),inclusion=R.inclusionHeadroom(p,now)
 const direct=Math.min(evidence-2800,inclusion-8000)
 return {evidence,inclusion,direct,ready:p.kind==='swap'&&R.current(p,now)&&direct>0}
}
function ready(p,now=Date.now()){
 return !!p?.proof&&windowFor(p,now).ready
}
// A short response can still be a useful economic review. Only a live
// proof may leave the foreground. At most one extra round for a slow RPC.
async function renew({prior,valid,prepare,measure,progress,clock=Date.now}){
 let previous=prior
 for(let round=0;round<2;round++){
  ensure(valid(),'Selection or review changed. No wallet request.')
  const next=await measure('renewal',()=>prepare(previous))
  ensure(valid()&&next.p?.kind==='swap'&&next.p.proof,'Swap review changed. No wallet request.')
  if(ready(next.p,clock()))return next
  previous=next.p
  if(!round)progress('Short proof window. Waiting for one final round without sending.')
 }
 const x=windowFor(previous,clock())
 throw Error('No wallet request. RPC and signing left '+Math.max(0,Math.floor(x.inclusion/1000))+'s to inclusion and '+
  Math.max(0,Math.floor(x.evidence/1000))+'s of evidence. Check the connection and review again.')
}
function reusable(ticket,key,now=Date.now()){
 return !!ticket&&ticket.key===key&&ticket.until>now+5000&&ticket.proof.expires>now+5000&&
  R.inclusionHeadroom(ticket,now)>9000
}
// The second full snapshot overlaps proof generation. Never combine two
// revisions, use a stale balance or start a second signature round on top
// of an unexpired reservation.
async function collect({s,who,payment,previous,read,valid,signal,progress,view,save,
 fetchProof=A.requestOrder,trade=A.checkOrder,measure=(_stage,f)=>f()}){
 checkMarket(s,payment,view())
 const {buy,size}=payment,key=scope(s,who,payment)
 let proof
 if(reusable(previous,key)){
  proof=previous.proof
 }else{
  progress('Collecting four independent V5 proofs and checking the current reserves…')
  // After a retry the previous verification can be older than the new
  // proof. Pair each attempt with a separate bounded, full RPC snapshot.
  let check,abort
  const start=()=>{
   abort?.abort()
   abort=new AbortController()
   const current=signal?AbortSignal.any([signal,abort.signal]):abort.signal
   // Overlap the reads. A measured fast verifier can sample nearer the
   // signers' block. Slow or unmeasured connections always start now.
   const offset=fetchProof===A.requestOrder&&s.readMs>0?Math.max(0,Math.min(1800,4200-s.readMs)):0
   const task=offset?R.delay(offset,current).then(()=>{current.throwIfAborted();return read(current)}):read(current)
   check=Promise.resolve(task).then(state=>({state}),error=>({error}))
  }
  let signed,next
  start()
  try{
   signed=await measure('proofs',()=>fetchProof(s,who,buy,size,signal,index=>{
    if(!index)return
    progress('Retrying V5 evidence · renewing the matching RPC snapshot…')
    start()
   }))
   const result=await check
   if(result.error)throw result.error
   next=result.state
  }catch(e){abort?.abort();throw e}
  ensure(valid(),'Wallet or market changed.')
  ensure(key===scope(next,who,payment)&&next.b.height>=s.b.height,'Revision or sequence changed. Review the new quote.')
  s=next
  checkMarket(s,payment,view())
  proof=signed
 }
 ensure(valid(),'Selection changed.')
 progress('Verifying signatures, balance and exact token allowance…')
 const q=await measure('verifyProofs',()=>trade(s,who,buy,size,proof))
 const unspent=pay.bound(payment,q)
 ensure(valid()&&q.until>Date.now(),'Quote expired. Request a fresh quote.')
 if(buy)Object.assign(q.detail,{'Maximum budget':fmt(payment.budget,6)+' USDC','Not spent':fmt(unspent,6)+' USDC'})
 save({key,proof,until:q.until,state:s})
 return {s,q,next:route(q)}
}
function summary(s,q,simulation){
 const next=route(q)
 return {unsigned:true,atomic:true,expires:q.until,next,block:s.b.height,
  status:!next?'Insufficient '+q.v.symbol+' balance':next==='approveSwap'?'Approval required':'Contract quote · simulation passed',
  gas:simulation?String(BigInt(simulation.gas)):null,
  detail:{...q.detail,'Balance after swap':q.w.balance>=q.required?fmt(q.w.balance-q.required,q.v.dp)+' '+q.v.symbol:'Insufficient balance',
   'Network fee':simulation?fmt(simulation.fees?BigInt(simulation.fees.expectedWei):BigInt(simulation.price)*BigInt(simulation.gas))+' HYPE':'Requires balance and approval'}}
}
module.exports={windowFor,reviewMs,renew,remaining,confirmApproval,simulateApproval,checkAllowance,ready,scope,route,approval,renewApproval,reusable,collect,summary,checkMarket}
