'use strict'
const E=require('../../vault/node_modules/ethers')
const {deliver,identity}=require('./client.cjs')
const w=n=>E.formatUnits(n,18),u=n=>E.formatUnits(n,6)
function adapter({config,client,info,plan,estimate,reviewed,authorize,session,store,exclusive,history,label,clock=Date.now}){
 const key=identity(config)
 if(config.mode==='SIGNED')label+=' · Independent signed observations'
 if(key!==client.key)throw Error('Different deployment')
 let pending,seq=0
 const verify=async()=>{
  if(await session()!==key)throw Error('Session changed')
  if(store.getItem(key))throw Error('DELIVERY_UNCERTAIN')
 }
 return {
  chain:config.chain,label:label+' · '+config.chain+' · '+config.pool,
  async state(){
   const s=await client.snapshot()
   const status=await info(s).catch(()=>null)
   const share=s.supply?s.shares*1000000n/s.supply:0n
   const nav=status?s.x*BigInt(status.oracle)/10n**18n+s.y:0n
   const mark=status?' · NAV '+u(nav)+' USDC · Position '+u(s.supply?nav*s.shares/s.supply:0n)+' USDC':' · NAV unavailable'
   return {shares:w(s.shares),balances:'Reserves '+w(s.x)+' WHYPE / '+u(s.y)+' USDC · Supply '+w(s.supply)+
    ' PMX-LP · Your shares '+w(s.shares)+' ('+E.formatUnits(share,4)+'%) · Lifetime pool fees '+u(s.fee)+' USDC'+mark,
    hedge:status?'Indicative capacity in WHYPE · Buy '+w(status.buy)+' · Sell '+w(status.sell)+
     ' · Residual '+w(status.residual)+' WHYPE · '+status.hedge:'Hedge and capacity unverified',
    activity:await history(key)}
  },
  async review(direction,amount,cash){
   const id=++seq
   pending=null
   await verify()
   if(!['join','exit','buy','sell'].includes(direction))throw Error('Unknown operation')
   const kind=['buy','sell'].includes(direction)?'swap':direction
   const size=E.parseUnits(amount,18)
   if(size<=0n)throw Error('Amount')
   const money=kind==='join'?E.parseUnits(cash,6):0n
   const p=await plan(kind,direction==='buy',size,money)
   if(p.kind!==kind||(kind==='swap'&&(p.order.buy!==(direction==='buy')||BigInt(p.order.size)!==size))||
       (kind==='join'&&(BigInt(p.a)!==size||BigInt(p.b)!==money))||(kind==='exit'&&BigInt(p.shares)!==size))throw Error('Request mismatch')
   const t=await client.review(p)
   const scope=reviewed?.(t)
   const until=Math.min(Number(t.deadline)*1000,scope?.until??Infinity)
   const action=t.approvals.length?'Review token approval':kind==='swap'?'Sign swap':'Confirm '+(kind==='join'?'deposit':'withdrawal')
   const gas=await estimate(t,p)
   const fmtIn=n=>p.order.buy?u(n)+' USDC':w(n)+' WHYPE'
   const fmtOut=n=>p.order.buy?w(n)+' WHYPE':u(n)+' USDC'
   const values=kind==='swap'?direction+' · AMM '+fmtIn(t.q.input)+' · Receive '+fmtOut(t.q.output)+
    ' · Pool fee '+u(t.q.poolFee)+' USDC · Executor '+fmtIn(t.message.executorFee)+
    ' · Maximum debit '+fmtIn(t.message.maxIn)+' · Minimum received '+fmtOut(t.message.minOut)+
    ' · Quoted output buffer '+((t.q.output-BigInt(t.message.minOut))*10000n/t.q.output)+' bp · Price impact '+t.q.impactBps+' bp · Inventory '+t.q.skewBps+' bp · Risk including inventory '+t.q.riskBps+
    ' bp · Capacity '+w(t.q.capacity)+' WHYPE':
    kind+' · '+w(t.a)+' WHYPE + '+u(t.b)+' USDC · '+w(t.n)+' PMX-LP'
   if(id!==seq)throw Error('Superseded review')
   pending={id,p,t,until}
   const permission=t.approvals[0]
   let approval=''
   if(permission){
    const [spender,n]=new E.Interface(['function approve(address,uint256)']).decodeFunctionData('approve',permission.data)
    approval=' · First approve '+(permission.to===t.s.base?w(n)+' WHYPE':u(n)+' USDC')+' for '+spender+'. New review required.'
   }
   return {id,until,action,...(reviewed?{scope}:{}),summary:values+' · Gas '+gas+' · Expires '+new Date(until).toISOString().slice(11,19)+' UTC'+approval}
  },
  async confirm(id,live){
   const record=pending
   if(!record||record.id!==id||!live())throw Error('Cancelled')
   pending=null
   const {p,t,until}=record
   return exclusive(key,async()=>{
    const guard=async()=>{
     await verify()
     if(!live()||seq!==id)throw Error('Cancelled')
     if(clock()>=until)throw Error('Expired review')
    }
    await guard()
    const approval=t.approvals[0]
    if(approval){
     const latest=await client.review(p)
     if(latest.approvals[0]?.data!==approval.data||latest.approvals[0]?.to!==approval.to)throw Error('Review approval again')
    }else await client.recheck(t,p)
    await guard()
    // Signing a swap only prepares its one-shot transport. Never retry a write.
    const binding=await client.bind(t,approval)
    await guard()
    // authorize may request consent. A transport must only write inside send.
    const send=await authorize(t,p,approval,binding)
    if(typeof send!=='function')throw Error('Delivery adapter unavailable')
    await guard()
    if(!approval)await client.recheck(t,p)
    else {
     const fresh=await client.review(p)
     if(fresh.approvals[0]?.data!==approval.data||fresh.approvals[0]?.to!==approval.to)throw Error('Allowance changed')
    }
    await guard()
    const final=await client.bind(t,approval)
    if(final.digest!==binding.digest)throw Error('Transaction changed')
    await guard()
    try{await deliver({key,store,...binding,send})}catch{throw Error('DELIVERY_UNCERTAIN')}
    return 'Submitted. Reconcile in Activity before another operation.'
   })
  }
 }
}
module.exports={adapter}
