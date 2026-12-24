'use strict'
// Existing connected provider only. No permit signature is saved in the browser.
const {getAddress,formatUnits,TypedDataEncoder,verifyTypedData}=require('ethers')
const P=require('../automation/v5/mandate234a.cjs')
const Q=require('../automation/v5/public235.cjs')
const {review}=require('../automation/v5/admin232.cjs')
const {record}=require('../automation/v5/releases234.cjs')
const {amount,ensure}=require('./operations.cjs')
const $=id=>document.getElementById('proof'+id)
const panel=()=>document.getElementById('lpProofs')
const tell=text=>{$('State').textContent=text}
function request(s,trader,kind,qty,limit,nonce){
 const pair=kind==='pair',buy=kind==='buy'
 ensure(pair||kind==='buy'||kind==='sell','Invalid operation.')
 const n=pair?0n:amount(qty,18),bound=pair?0n:amount(limit,6)
 const r={purpose:pair?'RECONCILE_ATOMIC':'SWAP_ATOMIC',trader:getAddress(trader),buy:Number(buy),size:String(n),
  max_in:String(buy?bound:n),min_out:String(buy?n:bound),nonce:String(nonce),sequence:String(s.sequence+1n),revision:String(s.revision)}
 P.fields(s.plan,r)
 P.ready(s.plan,{...s,verified:true,planHash:s.plan.planHash,nonce,firstEvidence:s.firstAt===0n?'0x'+'0'.repeat(64):null,
  baseLedger:s.base,block:{hash:s.b.hash,number:s.b.tag,timestamp:'0x'+Math.floor(s.b.time/1000).toString(16)}},r,Date.now())
 return r
}
async function api(c,signal,path,data){
 const url='/api/v5/'+path+'?network='+c.key
 const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(18000)]),method:data?'POST':'GET',
  credentials:'omit',redirect:'error',cache:'no-store',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
 const doc=await r.json()
 ensure(r.ok&&!doc.error,doc.error||'Check quorum status before retrying.')
 return doc
}
function mount(session,read,execute){
 let ticket,working=false,serial=0,deadline
 const reset=()=>{
  serial++;clearTimeout(deadline);ticket=null;$('Sign').hidden=true;$('Summary').textContent=''
 }
 function clear(){
  reset();panel().open=false;panel().hidden=true;$('Revoke').hidden=$('Close').hidden=true
  for(const id of ['Qty','Trader','Limit'])$(id).value=''
  $('Kind').value='pair';$('TTL').value='300';$('Count').value='4';mode();tell('')
 }
 function mode(){
  reset()
  const pub=$('Kind').value==='public'
  $('TraderLabel').hidden=pub
  $('CountLabel').hidden=!pub
  $('SizeLabel').textContent=pub?'Maximum WHYPE per trade':'Size in WHYPE'
  $('TTL').max=pub?'86400':'300'
  if(!pub&&Number($('TTL').value)>300)$('TTL').value='300'
  $('QtyLabel').hidden=$('Kind').value==='pair'
  $('LimitLabel').hidden=pub||$('QtyLabel').hidden
  $('Unit').textContent=$('Kind').value==='buy'?'Maximum payment in USDC':'Minimum receipt in USDC'
 }
 function paint(enabled,owner,paused,ready){
  panel().hidden=!enabled
  $('Owner').hidden=!owner
  $('Pair').hidden=!session().account
  $('Pair').disabled=!ready||paused!==false||working
  $('Prepare').disabled=!ready||paused!==false||working
  $('Check').disabled=working
  if(paused&&ticket&&!ticket.revoke)reset()
 }
 async function run(action){
  if(working)return
  const ctx=session(),{c,account,provider,signal}=ctx
  if(!ctx.valid())return
  const approved=ticket
  reset()
  const token=serial
  const valid=()=>ctx.valid()&&token===serial&&panel().open
  const confirm=()=>ensure(valid(),'Wallet, network or parameters changed. Review again.')
  const buttons=['Check','Prepare','Revoke','Close','Pair','Sign']
  working=true;buttons.forEach(k=>$(k).disabled=true)
  tell('Checking independent Workers and the current authorization…')
  try{
   const p=ctx.plan
   ensure(p&&p.chain===c.chain&&p.network===c.key,'Refresh the verified ledger first.')
   const h=await api(c,signal,action==='check'?'quorum/check':'quorum')
   confirm()
   ensure(h.chain===c.chain&&h.planHash===p.planHash&&h.mode==='TREASURY_PERMIT','Wrong quorum network.')
   $('Revoke').hidden=!h.active
   const publicPolicy=h.marketPolicy
   $('Close').hidden=!publicPolicy?.enabled
   const count=h.members.filter(x=>x.connected&&x.match).length
   const current=(h.active?'One permit until '+new Date(h.expires).toISOString():'No active permit')+
    (publicPolicy?.enabled?' · public proofs through sequence '+publicPolicy.lastSequence+' · up to '+
     formatUnits(publicPolicy.maxSize,18)+' WHYPE per swap until '+new Date(publicPolicy.expires).toISOString():
     publicPolicy?' · public trading policy inactive':' · public policy status unavailable')
   if(action==='check'){
    tell(count+'/4 identities verified · '+current+' · '+(h.paused?'Market paused':'Market open')+
     ' · sequence '+h.sequence+' · revision '+h.revision+' · block '+Number(h.block)+'. No automatic submission.')
    return
   }
   ensure(account===p.roles.treasury,'Connect the Treasury for this market.')
   const assertOwner=async()=>{
    const [chain,accounts]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>provider.request({method})))
    confirm()
    ensure(+chain===p.chain&&getAddress(accounts[0])===p.roles.treasury,'Treasury or network changed.')
   }
   await assertOwner()
   if(action==='close'||action==='review'&&$('Kind').value==='public'||action==='sign'&&approved?.publicAction){
    ensure(publicPolicy,'Public policy service unavailable.')
    const closing=action==='close'||approved?.publicAction==='closePublic'
    if(action==='sign'){
     ensure(approved.p===p.planHash&&approved.serial===publicPolicy.serial&&approved.epoch===publicPolicy.epoch&&
      Date.now()<approved.until,'Policy changed. Review again.')
     let m=approved.message
     if(!closing){
      const s=await read(c,signal)
      ensure(s.treasury===account&&s.plan?.planHash===p.planHash&&!s.paused&&s.roleEpoch.toString()===m.value.roleEpoch&&
       String(s.sequence+1n)===m.value.firstSequence,'Sequence or market changed. Review again.')
      m=Q.draft(p,record(c.chain).finalized,publicPolicy,s,approved.size,approved.count,approved.seconds)
     }
     confirm()
     const payload=TypedDataEncoder.getPayload(m.domain,m.types,m.value)
     const signature=await provider.request({method:'eth_signTypedData_v4',params:[account,JSON.stringify(payload)]})
     ensure(verifyTypedData(m.domain,m.types,m.value,signature)===account,'Unexpected signer.')
     await assertOwner()
     const data=closing?{signature}:{value:m.value,signature}
     const r=await api(c,signal,'permit',{chain:p.chain,planHash:p.planHash,action:approved.publicAction,data})
     confirm()
     ensure(r.enabled===!closing&&(closing||r.id===Q.digest(m)),'Check the policy before retrying.')
     $('Close').hidden=closing
     tell(closing?'Public collection stopped. Issued proofs expire on chain.':'Public proofs enabled through sequence '+r.lastSequence+' until '+new Date(r.expires).toISOString()+'.')
     return
    }
    let message,size,seconds,count,description
    if(closing){
     message=Q.cancel(p,publicPolicy)
     description='Stop issuing new public swap proofs for '+publicPolicy.id+'. Already issued proofs may still execute before expiry.'
    }else{
     ensure(!publicPolicy.enabled,'Revoke the active public policy before replacing it.')
     ensure(h.ready,'Check all four signers first.')
     const s=await read(c,signal)
     confirm()
     ensure(s.treasury===account&&s.plan?.planHash===p.planHash&&!s.paused,'Verify the open market and Treasury.')
     size=amount($('Qty').value,18);seconds=Number($('TTL').value);count=Number($('Count').value)
     message=Q.draft(p,record(c.chain).finalized,publicPolicy,s,size,count,seconds)
     description='Any wallet · buy or sell up to '+formatUnits(size,18)+' WHYPE per swap · sequences '+message.value.firstSequence+'–'+
      message.value.lastSequence+' · at most '+formatUnits(size*BigInt(count),18)+' WHYPE total · '+seconds+' seconds from the wallet request. Risk checks still apply.'
    }
    ticket={publicAction:closing?'closePublic':'openPublic',message,size,seconds,count,p:p.planHash,serial:publicPolicy.serial,
     epoch:publicPolicy.epoch,until:Date.now()+180000}
    $('Summary').textContent=description+' Chain '+p.chain+' · AMM '+p.amm
    $('Sign').textContent=closing?'Sign revocation in wallet':'Sign public policy in wallet'
    $('Sign').hidden=false
    deadline=setTimeout(()=>{reset();tell('Review expired. Check current policy.')},180000)
    tell('Review EIP-712 policy. This grants no allowance or Operator permission.')
    return
   }
   if(action==='sign'){
    ensure(approved&&approved.p===p.planHash&&approved.generation===h.generation&&approved.epoch===h.epoch&&
     approved.until>Date.now()+2000,'Authorization changed or expired. Review again.')
    const revoke=approved.revoke
    let data
    if(revoke){
     ensure(h.grant===approved.grant,'Permit changed. Check the current grant.')
     const m=P.cancel(p,h),payload=TypedDataEncoder.getPayload(m.domain,m.types,m.value)
     const signature=await provider.request({method:'eth_signTypedData_v4',params:[account,JSON.stringify(payload)]})
     ensure(verifyTypedData(m.domain,m.types,m.value,signature)===account,'Invalid revocation.')
     data={grant:h.grant,signature}
    }else{
     ensure(!h.active,'A permit is already active.')
     const renewed=P.draft(p,record(c.chain).finalized,h,approved.draft.request,Date.now(),approved.seconds)
     const {g,request:r}=await review(provider,p,renewed)
     data={g,request:r}
    }
    await assertOwner()
    const receipt=await api(c,signal,'permit',{chain:p.chain,planHash:p.planHash,action:revoke?'revoke':'permit',data})
    confirm()
    ensure(receipt.active===!revoke&&(revoke||receipt.grant===data.g.grant_id),'Check the active permit before retrying.')
    $('Revoke').hidden=!receipt.active
    tell(revoke?'Revoked. A proof already released remains valid until its on-chain deadline.':
     'Single permit active until '+new Date(receipt.expires).toISOString()+'. '+(data.request.purpose==='SWAP_ATOMIC'?
     'Use the approved trader and amount in Trading.':'Select Review reconciliation with the authorized wallet.'))
    return
   }
   let summary,draft
   const revoke=action==='revoke'
   if(revoke){
    P.cancel(p,h)
    summary='Stop collection for '+h.grant+'. Already issued proofs and submitted transactions cannot be recalled.'
   }else{
    ensure(!h.active,'One permit already active. Wait for expiry or review revocation.')
    const pair=$('Kind').value==='pair'
    ensure(h.members.filter(x=>!pair||['witness','reconciler'].includes(x.role)).every(x=>x.connected&&x.match),'Required signer unavailable.')
    const trader=getAddress($('Trader').value.trim()||account)
    const s=await read(c,signal)
    confirm()
    ensure(s.plan?.planHash===p.planHash&&s.treasury===account,'Contract or Treasury changed.')
    const [nonce]=await s.a.read('nonces',[trader])
    confirm()
    const r=request(s,trader,$('Kind').value,$('Qty').value,$('Limit').value,nonce)
    draft=P.draft(p,record(c.chain).finalized,h,r,Date.now(),Number($('TTL').value))
    summary=(pair?'Reconcile position only · zero token input':(r.buy?'Buy':'Sell')+' '+formatUnits(r.size,18)+' WHYPE · '+
     (r.buy?'maximum payment '+formatUnits(r.max_in,6):'minimum receipt '+formatUnits(r.min_out,6))+' USDC')+
     ' · trader '+trader+' · nonce '+nonce+' · sequence '+r.sequence+' · revision '+r.revision+'.'
   }
   const until=Date.now()+180000,seconds=Number($('TTL').value)
   ticket={p:p.planHash,generation:h.generation,epoch:h.epoch,grant:h.grant,draft,revoke,until,seconds}
   $('Summary').textContent=summary+' Chain '+p.chain+' · AMM '+p.amm+(revoke?' · revoke only.':' · '+seconds+' seconds from wallet request.')
   $('Sign').textContent=revoke?'Sign revocation in wallet':'Sign one permit in wallet'
   $('Sign').hidden=false
   deadline=setTimeout(()=>{reset();tell('Expired. Review again.')},Math.max(0,until-Date.now()))
   tell('Review the exact EIP-712 scope. This signature authorizes proof collection only.')
  }catch(e){
   if(valid())tell(Number(e.code)===4001?'Wallet request rejected.':/^[A-Za-z0-9 .,·_-]{1,125}$/.test(e.message)&&!/[a-f\d]{32}/i.test(e.message)?
    e.message.replaceAll('_',' '):'Check quorum status, wallet and amounts before retrying.')
  }finally{working=false;buttons.forEach(k=>$(k).disabled=false);session().paint()}
 }
 $('Kind').onchange=mode
 panel().oninput=reset
 panel().ontoggle=()=>{if(panel().open)run('check');else reset()}
 for(const [k,v] of [['Check','check'],['Prepare','review'],['Sign','sign'],['Revoke','revoke'],['Close','close']])$(k).onclick=()=>run(v)
 $('Pair').onclick=()=>{reset();execute('reconcileAtomic')}
 return {paint,clear}
}
module.exports={request,mount}
