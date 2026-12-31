'use strict'
// Public lab admission shim for declared, bounded demand. One serialized
// writer per shared Info budget. Does not replace ReadBudget or issue leases.
// Logical time is injected for the pressure test; no financial inputs here.
function rule(){
 const ok=x=>{if(!x)throw Error('ADMISSION')}
 const uint=x=>Number.isSafeInteger(x)&&x>=0
 const init=()=>({time:0,rows:[],pending:[],version:0,halt:0,submitted:0,served:0,duplicates:0,expired:0,cancelled:0,denied:0})
 const cycle=(s,op)=>{
   const {now,critical,review}=op
   ok(uint(now)&&now>=s.time&&uint(critical)&&uint(review)&&critical+review<=1200)
   s.time=now
   s.version++
   s.rows=s.rows.filter(x=>x.t>now-60000)
   s.pending=s.pending.filter(x=>{
     if(x.expire>now)return true
     s.expired++
     return false
   })
   // Bounds for all overlapping windows, including carry-in, must be supplied
   // by the caller. Optional incremental reservations are additional, never
   // a replacement for debits of either network or earlier bursts.
   const extra=op.remaining??[0,0]
   ok(Array.isArray(extra)&&extra.length===2&&extra.every(uint))
   const weights=[0,0,0,0]
   for(const x of s.rows)weights[x.rank]+=x.units
   const high=Math.max(472,critical,weights[0]+extra[0])
   const middle=Math.max(130,review,weights[1]+extra[1])
   const amount=()=>weights.reduce((a,b)=>a+b,0)
   function admit(rank,units){
     ok(uint(rank)&&rank<=3&&[2,20,21,520].includes(units)&&(units!==520||rank===3))
     const fits=now>=s.halt&&amount()+units<=1200&&(rank===0||
        Math.max(weights[0],high)+(rank===1?weights[1]:Math.max(weights[1],middle))+
        weights[2]+weights[3]+units<=1200)
     if(fits){
       s.rows.push({t:now,rank,units})
       weights[rank]+=units
     }
     return fits
   }
   let outcome
   if(op.kind==='pause'){
     ok(uint(op.until)&&op.until>=now)
     s.halt=Math.max(s.halt,op.until)
     outcome='BACKOFF'
   }else if(op.kind==='pulse'){
     ok(op.rank<3&&op.units!==520)
     outcome=admit(op.rank,op.units)?'CHARGE':'LIMIT'
     if(outcome==='LIMIT')s.denied++
   }else if(op.kind==='take'){
     const i=s.pending.findIndex(x=>now>=x.after)
     if(!s.pending.length)outcome='EMPTY'
     else if(i<0||!admit(3,520))outcome='DEFER'
     else{
       s.served++
       outcome=s.pending.splice(i,1)[0].key
     }
   }else{
     ok(['main-fills','test-ledger','test-fills','main-ledger'].includes(op.key))
     const i=s.pending.findIndex(x=>x.key===op.key)
     if(op.kind==='cancel'){
       ok(i!==-1)
       s.pending.splice(i,1)
       s.cancelled++
       outcome='CANCEL'
     }else{
       ok(op.kind==='queue'&&uint(op.expire)&&op.expire>now&&uint(op.after)&&op.after<op.expire)
       if(i!==-1){
         // Do not extend useful lifetime or shorten Retry-After on a duplicate.
         const held=s.pending[i]
         held.after=Math.max(held.after,op.after)
         held.expire=Math.min(held.expire,op.expire)
         s.duplicates++
         if(held.after>=held.expire){
           s.pending.splice(i,1)
           s.expired++
           outcome='NO_INTERVAL'
         }else outcome='DUPLICATE'
       }else{
         ok(s.pending.length<4)
         s.submitted++
         s.pending.push({key:op.key,expire:op.expire,after:op.after})
         outcome='PENDING'
       }
     }
   }
   ok(amount()<=1200&&s.submitted===s.served+s.cancelled+s.expired+s.pending.length)
   return {outcome,weights,version:s.version,queued:s.pending.length}
 }
 return {init,cycle}
}
// Challenges both chains in the SAME ledger. Batches sharing a timestamp
// are independent concurrent requests in the native test. Variable weights,
// one near-saturation wave and a second protected burst that delays history.
function workload(){
 const steps=[],keys=['main-fills','test-ledger','test-fills','main-ledger']
 const epoch=248000
 for(let wave=0;wave<8;wave++){
   const base=epoch+wave*60250
   const critical=[472,562,344,472,562,344,472,344][wave]
   const op=(at,v)=>({now:base+at,critical,review:130,...v})
   const queue=(key,extra={})=>op(0,{kind:'queue',key,expire:base+190000,after:base,...extra})
   const take=(t=0)=>op(t,{kind:'take'})
   const push=(expect,...items)=>steps.push({wave,expect,items})
   if(wave===0){
     push('DUPLICATE_PENDING',queue(keys[0]),queue(keys[0]))
     push('PENDING',queue(keys[1]))
     push('PENDING',queue(keys[2],{expire:base+800}))
     push('PENDING',queue(keys[3]))
     push('CANCEL',op(0,{kind:'cancel',key:keys[3]}))
   }
   if([3,6].includes(wave))push('PENDING',queue(keys[wave===3?3:2],wave===6?{after:base+60001}:{}))
   const expected=[keys[0],'DEFER','DEFER',keys[1],'DEFER','DEFER',keys[3],keys[2]][wave]
   push(expected,take())
   if([0,3,6].includes(wave))push('DEFER',take(10))
   const pulse=(t,rank,units)=>op(t,{kind:'pulse',rank,units,network:(steps.length+rank)%2})
   const high=critical===562?[...Array(8).fill([21,20,20,2,2]).flat(),21,21]:
     critical===344?Array(4).fill([21,20,20,2,2,21]).flat():
     [...Array(11).fill([21,20]).flat(),21]
   const med=[20,20,20,20,20,20,2,2,2,2,2]
   const low=[20,20,20,2,2,2,2,2,2,2,2,2]
   for(let j=0;j<12;j++){
     const t=1000+j*4500
     const at=[pulse(t,0,high.shift())]
     if(j<med.length)at.push(pulse(t,1,med[j]))
     push('CHARGE',...at)
     push('CHARGE',pulse(t+250,2,low[j]))
     for(let h=0;h<3&&high.length>11-j;h++)push('CHARGE',pulse(t+500+220*h,0,high.shift()))
   }
   if(high.length)throw Error('PULSE')
   if(wave===0)push('LIMIT',pulse(55200,2,2))
 }
 return steps
}
module.exports={rule,workload}
