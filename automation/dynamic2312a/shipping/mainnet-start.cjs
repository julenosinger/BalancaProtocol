'use strict'
// Preview 10 -> 11. Only the public reader is patched. No wallet, proof,
// fee schedule, release identity, submission or settlement edits.
function warmStart({active,visible,idle,blocked,slot,delay,read,now,timer,cancel}){
 let handle,busy=false,until=0,tries=0,earliest=0,opened=false,connected=false
 function stop(){cancel(handle);handle=undefined}
 function run(){
  stop()
  if(busy||!active()||!visible()||!idle()||blocked())return
  const t=now()
  if(tries<=0||t>=until)return
  // Same 1500 ms reuse threshold as the Preview edge. Wait for the
  // existing single flight and obey both the provider and UI clocks.
  const current=slot()
  const wait=Math.max(earliest-t,delay(),current?current.until-t-1499:0)
  if(wait>0){
   if(t+wait<until)handle=timer(run,Math.ceil(wait)+1)
   return
  }
  busy=true
  tries--
  earliest=t+1000
  async function refresh(){
   try{await read(!!current)}catch{}finally{
    busy=false
    run()
   }
  }
  void refresh()
 }
 function start(session=false){
  if(!visible()||!active()||!idle()||blocked())return stop()
  if(session?!connected:!opened){
   if(session)connected=true
   opened=true
   const t=now()
   // Bounded interest per page, plus one first connection. Never poll an
   // idle tab indefinitely or mint new attempts on focus/tab events.
   until=Math.max(until,t+24000)
   tries=Math.max(tries,session?2:3)
  }
  run()
 }
 return {start,stop}
}
function firstInterest(){
 const warm=warmStart({
  active,visible,
  idle:()=>/^(?:0+(?:\.0*)?|\d+\.)?$/.test(input()),
  blocked:()=>phase||pending||$('txReview')?.open||menu?.classList.contains('wrong')||button.dataset.walletBusy==='1',
  slot:()=>route.schedule(config),delay:()=>Math.max(retry-Date.now(),route.nextRead()),
  read:force=>route.pricing(config,force),now:Date.now,timer:setTimeout,cancel:clearTimeout
 })
 const wake=()=>queueMicrotask(()=>warm.start())
 const field=$('deskAmount')
 field.addEventListener('input',warm.stop)
 window.addEventListener('balanca-wallet-session',()=>queueMicrotask(()=>{
  if(/^0x[0-9a-f]{40}$/i.test($('address')?.textContent?.trim()||''))warm.start(true)
 }))
 window.addEventListener('balanca-tab',wake)
 document.addEventListener('visibilitychange',wake)
 window.addEventListener('pagehide',warm.stop)
 window.addEventListener('pageshow',wake)
 wake()
}
// Directional upper bound in raw WHYPE. A bound is NOT an offer.
// Never impute zero exposure, ignore an unfilled hedge or combine a newer
// book with an expired pool. Contract limits come from verified checkpoints.
function baseRoom(x,buy,slot,now,unitPrice){
 const m=x?.market,s=m?.state,f=slot?.frame
 const valid=t=>Number.isSafeInteger(t)&&t<=now+2000&&now-t<15000
 const abs=n=>n<0n?-n:n
 if(!s||!x.atomic||x.chain!==99901||!x.freshInfo||x.sourceGap!==false||m.paused!==false||
    x.matched!==true||typeof x.position!=='bigint'||typeof x.free!=='bigint'||
    ![m.stamp,x.accountTime,x.stamp,x.started,x.book?.time].every(valid)||
    !valid(x.external?.time)||!f||f.market!==m.address||f.chain!==99901||slot.policy!=='2312A'||slot.until<=now+500||
    f.until<=now+500||BigInt(f.state.maxSize)!==m.cap||BigInt(f.state.target)!==m.target||
    BigInt(f.state.economicExposure)!==m.base.reserves||BigInt(s.pending)!==0n||BigInt(s.active)!==0n||
    BigInt(s.firstAt)!==0n||m.fee!==10n||s.riskConfigured!==true)return 0n
 const before=m.base.reserves,pos=x.position,residual=before+pos
 const rooms=[m.cap,BigInt(f.feed.depth),buy?x.book.askSize:x.book.bidSize,
  buy?before-s.minInventory:s.maxInventory-before,buy?s.maxSkew+before-m.target:s.maxSkew+m.target-before]
 if(buy)rooms.push(m.base.available,BigInt(f.state.whype))
 else{
  const funds=BigInt(f.state.usdc)
  const cash=m.quote.available<funds?m.quote.available:funds
  rooms.push(s.maxGrossExposure-before-abs(pos),cash*10n**18n/unitPrice)
 }
 const reducing=x.free<m.minimum||abs(pos)>s.maxPosition||abs(residual)>s.maxResidual
 if(reducing)rooms.push(buy?residual:-residual)
 else rooms.push(buy?s.maxResidual+residual:s.maxResidual-residual)
 // Do not assume a daily reset before the observed block confirms it.
 const day=BigInt(Math.floor(m.stamp/86400000))
 if(s.volumeDay>day)return 0n
 rooms.push(s.dailyVolumeLimit-(s.volumeDay===day?s.dailyVolume:0n))
 return rooms.every(v=>typeof v==='bigint'&&v>0n)?rooms.reduce((a,b)=>a<b?a:b):0n
}
// An input is a gross wallet budget. Deduct the verified executor charge
// once, then use the exact integer inverse of payment236.input for buys.
// No hedge venue minimum, fixed trade size, rounding up or splitting.
function walletPart(buy,balance,percent,fee,room,price,poolFee){
 if(![25,50,100].includes(percent)||typeof balance!=='bigint'||balance<=0n||
    typeof fee!=='bigint'||fee<=0n||room<=0n||price<=0n||poolFee!==10n)return 0n
 const spend=balance*BigInt(percent)/100n
 if(spend<=fee)return 0n
 const W=10n**18n
 if(buy){
  const net=((room+1n)*price-1n)/W
  if(net<=1n)return 0n
  const cap=((net+1n)*(10000n+poolFee)-1n)/10000n
  const total=spend<cap+fee?spend:cap+fee
  return (total-fee)*10000n/(10000n+poolFee)>1n?total:0n
 }
 return spend<room+fee?spend:room+fee
}
function rv(buy,balance,x,percent,now=Date.now()){
 try{
  if(typeof balance!=='bigint'||balance<=0n||x?.chain!==99901)return 0n
  const route=ca(),config=route.available(99901),slot=route.schedule(config)
  if(!slot||slot.frame?.market!==config.amm||route.nextRead()>0)return 0n
  const price=GD(x,now)
  const room=baseRoom(x,buy,slot,now,price)
  const n=walletPart(buy,balance,percent,BigInt(slot.executorFees[+buy]),room,price,x.market.fee)
  if(!n)return 0n
  // A suggestion must pass the same depth, rounding and book checks.
  // No searches over unrelated sizes or mutation of manual inputs.
  const verified=ko().estimate({...config,...slot},{buy,budget:n},x)
  return verified?.size>0n&&verified.size<=room&&verified.budget<=n?n:0n
 }catch{return 0n}
}
function build(name,body){
 if(name!=='vault/forge-reader.js')throw Error('READER_ONLY')
 let out=body
 function edit(old,next){
  if(!old||out.split(old).length!==2)throw Error('PREVIEW_10_DRIFT '+old.slice(0,44))
  out=out.replace(old,()=>next)
 }
 const old='function rv(t,e,n,a,r=Date.now()){ms([25,50,100].includes(a),"Invalid percentage.");let i=$D(t,e,n,r);if(!i)return 0n;let s=Pd(e*BigInt(a)/100n,i);return!s||t&&s*10000n/(10000n+n.market.fee)<=1n?0n:s}'
 edit(old,[baseRoom,walletPart,rv].map(f=>f.toString()).join('\n')+'\n')
 edit(" return {reset,render,canReview,openInspection}",[
  warmStart.toString(),firstInterest.toString()," if(operational)firstInterest()",
  " return {reset,render,canReview,openInspection}"].join('\n'))
 edit("say('Max swap','Swap máximo')","say('V5 net lot ceiling','Teto líquido V5')")
 return out
}
module.exports={build,warmStart,baseRoom,walletPart}
