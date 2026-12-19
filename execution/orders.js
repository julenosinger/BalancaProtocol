// Unsigned adapter previews. No signer and no network submission path.
const HedgeOrders=(()=>{
 const {check}=typeof module==='object'?require('../balances/common'):BalanceData
 const strategy=typeof module==='object'?require('./strategy'):AdaptiveHedge
 const Q=10n**18n,abs=x=>x<0n?-x:x
 const units=x=>(x/Q)+'.'+(x%Q).toString().padStart(18,'0').replace(/0+$/,'').padEnd(1,'0')
 const word=n=>BigInt(n).toString(16).padStart(64,'0')
 function preview(adapter,p,id){
  const size=abs(p.order),buy=p.order>0n
  if(adapter==='Local'||adapter==='Simulation')return {adapter,mode:'simulation'}
  if(adapter==='ElysiumCoreWriter')return {adapter,mode:'simulation',reason:'Unverified deployment and ABI'}
  check(['HyperEVM','Exchange API'].includes(adapter),'Unknown executor')
  if(!Number.isSafeInteger(p.index))return {adapter,mode:'simulation',reason:'Read a live market to resolve the asset index'}
  check(p.index>=0&&p.index<2**32&&/^0x[0-9a-f]{32}$/.test(id)&&size>0n&&size%p.lot===0n,'Invalid order encoding')
  const reduce=p.position*p.order<0n
  const tick=strategy.tickFor(p.limit,p.lot)
  const limit=(buy?p.limit/tick:(p.limit+tick-1n)/tick)*tick
  check(limit>0n&&(buy?limit>=p.fillPrice:limit<=p.fillPrice),'No executable tick inside limit')
  if(adapter==='Exchange API')return {type:'order',orders:[{a:p.index,b:buy,p:units(limit),s:units(size),r:reduce,t:{limit:{tif:'Ioc'}},c:id}],grouping:'na'}
  const factor=10n**10n
  check([size,limit].every(n=>n%factor===0n&&n/factor<2n**64n),'Unsupported writer precision')
  return {target:'0x3333333333333333333333333333333333333333',sendRawAction:'0x01000001'+
   [p.index,buy,limit/factor,size/factor,reduce,3,id].map(word).join('')}
 }
 function local(clock=Date.now){
  const records=new Map()
  function prepare(plan,scope,adapter='Simulation',id='0x'+crypto.randomUUID().replaceAll('-','')){
   check(!plan.levels||plan.levels.every(l=>l.size>0n&&l.size%plan.lot===0n&&
    (plan.order>0n?l.price<=plan.limit:l.price>=plan.limit))&&plan.levels.reduce((n,l)=>n+l.size,0n)===abs(plan.order),'Ineligible IOC')
   check(plan.mode==='simulation'&&plan.canExecute===false&&plan.order&&plan.order%plan.lot===0n&&
    plan.fillPrice>0n&&clock()<plan.until&&!records.has(id),'Hold, stale or duplicate')
   const payload=preview(adapter,plan,id)
   const row={...plan,id,scope,adapter,payload,status:'Prepared',cancelled:0n,filled:0n,gross:0n,fees:0n,fills:[],average:null,actualResidual:plan.delta+plan.position}
   records.set(id,row)
   return structuredClone(row)
  }
  function submit(id,scope,price,authorized){
   const r=records.get(id)
   check(authorized===true&&r?.scope===scope&&r.status==='Prepared','Unauthorized or duplicate order')
   check(clock()<r.until&&price>0n&&(r.order>0n?price<=r.limit:price>=r.limit),'Expired or repriced')
   r.status='Submitted'
   return structuredClone(r)
  }
  function update(id,scope,event){
   const r=records.get(id)
   check(r&&r.scope===scope,'Wrong order scope')
   const prior=r.fills.find(f=>f.id===event.id)
   if(prior){
    check(prior.qty===event.qty&&prior.price===event.price&&prior.fee===event.fee,'Conflicting fill')
    return structuredClone(r)
   }
   check(['Submitted','Partial'].includes(r.status),'Inactive order')
   if(event.status==='Cancelled'||event.status==='Rejected'){
    check(event.status!=='Rejected'||!r.filled,'Cannot reject past fills')
    r.cancelled=abs(r.order)-r.filled
    r.status=event.status
   }else{
    const {qty,price,fee}=event
    check(event.id&&typeof fee==='bigint'&&fee>=0n&&qty>0n&&qty%r.lot===0n&&r.filled+qty<=abs(r.order)&&
     price>0n&&(r.order>0n?price<=r.limit:price>=r.limit),'Invalid fill')
    r.filled+=qty
    r.gross+=qty*price
    r.average=r.gross/r.filled
    r.fees+=fee
    r.fills.push({...event})
    r.status=r.filled===abs(r.order)?'Filled':'Partial'
    r.actualResidual=r.delta+r.position+(r.order>0n?r.filled:-r.filled)
   }
   return structuredClone(r)
  }
  function restore(r,scope){
   check(r.scope===scope&&r.mode==='simulation'&&r.canExecute===false&&['Submitted','Partial'].includes(r.status),'Invalid paper snapshot')
   const replay=local(()=>r.until-1)
   replay.prepare({...r,until:r.until},scope,r.adapter,r.id)
   let row=replay.submit(r.id,scope,r.fillPrice,true)
   for(const f of r.fills)row=replay.update(r.id,scope,f)
   check(row.filled===r.filled&&row.actualResidual===r.actualResidual&&!records.has(r.id),'Inconsistent paper fills')
   records.set(r.id,structuredClone(row))
   return row
  }
  return {prepare,submit,update,restore}
 }
 return {local,preview}
})()
if(typeof module==='object')module.exports=HedgeOrders
