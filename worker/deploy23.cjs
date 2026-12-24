'use strict'
const {decode,review,verifyHistory,invalidate,handoff}=require('../automation/v5/treasury23.cjs')
const {hash,check}=require('../automation/v5/finality.cjs')
const Recovery=require('../automation/v5/recovery233a.cjs'),Gas=require('../automation/v5/gas233a.cjs')
const {formatUnits}=require('../automation/readonly-ethers.mjs')
const $=id=>document.getElementById(id),media=matchMedia('(prefers-color-scheme: light)')
function colors(){document.body.classList.toggle('light',$('theme').value==='Light'||$('theme').value==='System'&&media.matches)}
$('theme').onchange=colors;media.addEventListener('change',colors);colors()
const notes=['Create AtomicAMM and its AtomicProofs verifier','Create AtomicMandate','Set Guardian and Recovery Admin',
 'Set inventory and swap limits','Set position, residual, margin and daily limits','Bind this V5 mandate permanently',
 'Set V5 Reconciler and Witness · V4 is unaffected','Confirm Operator revocation']
const main=location.pathname==='/v5/mainnet',label=main?'Mainnet':'Testnet'
let p,key,lockKey,session,busy=false,ticket=null,archive=null
const openLease=()=>localStorage.getItem(lockKey)
function hold(j){
 check(!openLease(),'RECOVER_BY_HASH')
 localStorage.setItem(lockKey,JSON.stringify({plan:p.planHash,index:j.hashes.length}))
 j.uncertain=true
 save(j)
}
function settle(j,h){
 const prior=JSON.parse(openLease()||'null')
 if(prior)check(prior.plan===p.planHash&&prior.index===j.hashes.length,'DIFFERENT_PLAN_PENDING')
 if(h)j.hashes.push(h)
 j.uncertain=false
 save(j)
 localStorage.removeItem(lockKey)
}
const tell=s=>$('status').textContent=s
// Discovery runs once in the background. It must not overwrite a later
// journal update or contradict a fully verified review.
let discoveryRevision=0
function deploymentState(message){
 discoveryRevision++
 $('discovery').textContent=message
}
const stored=()=>JSON.parse(localStorage.getItem(key)||'{"hashes":[],"uncertain":false}')
function read(){
 return Recovery.recover(p,stored(),openLease(),archive)
}
const wei=x=>formatUnits(BigInt(x),18),gwei=x=>formatUnits(BigInt(x),9)
function priceWei(text){
 const s=text.trim().replace(',','.')
 check(/^\d+(?:\.\d{1,9})?$/.test(s),'GAS_LIMIT')
 return require('../automation/activation21/public-ethers.mjs').parseUnits(s,9).toString()
}
function settings(){
 return {mode:$('feeMode').value,prefer1559:session.prefer1559(),cap:priceWei($('stepPrice').value),limit:$('stepGas').value.trim()}
}
let stepIndex=-1
function controls(a,i){
 $('gasControls').hidden=!a
 if(!a||stepIndex===i)return
 stepIndex=i
 $('stepPrice').value=gwei(p.priceCapWei)
 $('stepGas').value=String(a.gas)
}
function showCosts(fees){
 const out=$('costs')
 out.hidden=false
 const values=['Finalized fees · '+formatUnits(fees.feeWei,18)+' of '+formatUnits(fees.ceilingWei,18)+' HYPE']
 for(const row of fees.rows){
  const limit=p.actions[row.step-1].gas
  const status=row.deviations.length?'Outside policy':row.compliance==='INCOMPLETE'?'Incomplete gas data':row.changed.length?'Wallet edits':'Within limits'
  values.push('Step '+row.step+' · '+status+(Recovery.acknowledged(p,row)?' · historical deviation acknowledged':'')+
   ' · estimate '+(row.estimate??'unknown')+' · requested '+(row.requestedGas??'unknown')+
   (row.requestedPrice?' at '+gwei(row.requestedPrice)+' gwei':'')+
   ' · signed gas '+(row.gasLimit??'unknown')+' / '+limit+' · used '+row.used+
   ' · signed price limit '+(row.maxWei?gwei(row.maxWei)+' gwei':'unknown')+
   (row.priorityWei!=null?' · priority '+gwei(row.priorityWei)+' gwei':'')+
   ' · paid '+gwei(row.effectiveWei)+' gwei · cap '+gwei(p.priceCapWei)+
   ' · fee '+wei(row.feeWei)+' HYPE'+(row.signedMaximumWei?' · signed maximum '+wei(row.signedMaximumWei)+' HYPE':'')+
   (row.changed.length?' · wallet changed '+row.changed.join(', '):''))
 }
 if(fees.incidents.length)values.push('Finality does not change the authorization. Review any new exceptions. Do not resubmit.')
 out.textContent=values.join('\n')
}
function save(x){localStorage.setItem(key,JSON.stringify(x));check(JSON.stringify(stored())===JSON.stringify(x),'STORAGE_REQUIRED')}
function reset(){ticket=null;$('countdown').textContent='';$('confirm').disabled=true;$('estimate').textContent=''}
const request=(method,params=[])=>session.request(method,params)
const {budget,walletReads,timed}=require('../automation/v5/batch23.cjs')
const {context,explain}=require('../automation/v5/diagnostics232a.cjs')
function progress(info){
 if(!busy||info?.stage==='Discovery')return
 tell(typeof info==='string'?info:'Retrying read · '+context(info))
}
const wallet=walletReads(request,{progress})
const publicRead=budget(async(rows,single)=>{
 const response=await fetch(p.rpc,{method:'POST',headers:{'Content-Type':'application/json'},
  signal:AbortSignal.timeout(10000),body:JSON.stringify(single?rows[0]:rows)})
 if(!response.ok)throw Object.assign(Error('RPC_UNAVAILABLE'),{status:response.status,
  retryAfter:Number(response.headers.get('Retry-After'))*1000})
 return response.json()
},undefined,{size:6,spacing:260,progress})
const rpc=[wallet,publicRead]
// Compare only numeric projections locally. Send only network and mined hash.
const readings=new Map()
const clearFeeRead=()=>{readings.clear();const el=$('feeRead');if(el){el.hidden=true;el.textContent=''}}
function onFeeRead(message,index){
 let el=$('feeRead')
 if(!el){
  el=document.createElement('details');el.id='feeRead'
  const title=document.createElement('summary'),body=document.createElement('div')
  body.className='output';el.append(title,body);$('costs').before(el)
 }
 el.hidden=false
 const wallet=$('provider').selectedOptions?.[0]?.textContent
 // Display an allowlisted brand only. A provider's announcement is untrusted.
 const label=/^rabby(?: wallet)?$/i.test(wallet)?'Rabby (wallet RPC)':/^metamask$/i.test(wallet)?'MetaMask (wallet RPC)':'Wallet RPC'
 readings.set(index,message.replaceAll('Wallet RPC',label))
 const all=Array.from(readings.values())
 el.firstChild.textContent='Fee comparison · '+all.length+' step'+(all.length===1?'':'s')+' · '+label+' and public RPC'
 el.lastChild.textContent=all.join('\n\n')
 if(all.some(row=>row.includes('Blocked ·')||row.includes('projection differs')))el.open=true
}
const options={progress,debitRead:publicRead,async feeProof(key){
 check(key.chain===p.chain&&hash(key.hash),'WRONG_SCOPE')
 const r=await fetch('/api/v5/fee-receipt?network='+p.network+'&hash='+key.hash,{cache:'no-store',credentials:'omit',
  redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9500)}).catch(()=>null)
 if(!r||[429,502,503,504].includes(r.status))return null
 check(r.ok,'UNPROVEN_GAS_FIELDS')
 return r.json()
},async checkpoint(){
 const r=await fetch('/api/activation?network='+p.network,{cache:'no-store',signal:AbortSignal.timeout(10000)}).catch(()=>null)
 check(r?.ok,'CHECK_FINALITY')
 return (await r.json()).authenticatedCheckpoint
}}
function show(){
 const {hashes,uncertain}=read(),a=p.actions[hashes.length]
 controls(a,hashes.length)
 $('step').textContent=a?'Step '+(hashes.length+1)+' of 8':'Verify final state'
 $('action').textContent=a?[notes[hashes.length],a.name+' · nonce '+a.nonce+' · 0 HYPE',
  a.to||'New contract · '+(hashes.length?p.mandate:p.amm),'Arguments (raw units)\n'+a.args.join('\n'),
  'Calldata hash · '+a.dataHash,'Gas limit ceiling · '+a.gas.toLocaleString('en-US')].join('\n'):'Check all receipts and the paused, empty deployment.'
 $('receipts').replaceChildren()
 hashes.forEach((h,i)=>{
  check(hash(h),'INVALID_HASH')
  const a=document.createElement('a')
  a.href=(main?'https://elysium.kinetiq.xyz/tx/':'https://testnet.elysium.kinetiq.xyz/tx/')+h;a.textContent=(i+1)+'. '+h+' ↗';a.target='_blank';a.rel='noopener'
  $('receipts').append(a,document.createElement('br'))
 })
 $('recover').disabled=busy||!session?.ready()||!a
 $('review').disabled=busy||!!openLease()||uncertain||!session?.ready()
 if(uncertain||openLease())tell('Submission uncertain. Recover this step by hash. No retry.')
}
async function account(version){
 check(session.ready()&&session.version()===version,'RECONNECT_TREASURY')
 const [[a],[chain]]=await Promise.all([timed(request('eth_accounts')).catch(()=>{throw Error('RECONNECT_TREASURY')}),
  wallet([['eth_chainId',[]]],'Wallet network')])
 check(a?.toLowerCase()===p.roles.treasury.toLowerCase(),'CONNECT_THE_'+label.toUpperCase()+'_TREASURY')
 check(+chain===p.chain&&session.version()===version&&session.ready(),'SWITCH_TO_ELYSIUM_'+label.toUpperCase())
}
function buttons(){
 for(const k of ['review','recover','connect','provider','feeMode','stepPrice','stepGas'])$(k).disabled=busy
 $('confirm').disabled=busy||!ticket
 show()
}
async function withLock(fn){
 if(busy)return
 const version=session.version()
 let failure
 busy=true;buttons()
 try{
  check(navigator.locks,'BROWSER_LOCKS_REQUIRED')
  await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{
   check(lock,'OTHER_TAB_ACTIVE')
   await account(version)
   await fn(version)
  })
 }catch(e){
  reset()
  failure=explain(e)
 }finally{
  busy=false;buttons()
  if(failure)tell((openLease()||read().uncertain?'Submission uncertain. Recover this step by hash. No retry. ':'')+failure)
 }
}
const adminWindow=180000
function tick(){
 if(!ticket)return
 const left=Math.ceil((ticket.at+adminWindow-Date.now())/1000)
 if(left<=0){reset();tell('Review expired. Check & simulate again.');return}
 $('countdown').textContent='Review · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' remaining'
 if(!busy&&!document.hidden&&Date.now()>=ticket.refresh)withLock(async version=>{
  const prior=ticket
  if(!prior)return
  tell('Refreshing the public state and gas estimate…')
  const x=await validate(prior,version)
  estimate(x);tell('Simulation passed. Fees refreshed within the reviewed limits. Original deadline preserved.')
 })
}
function estimate(x){
 const {gasPlan:q,tx}=x
 ticket.tx=tx;ticket.gasPlan=q
 ticket.refresh=Date.now()+45000
 deploymentState('Verified block '+Number(x.views[0].block.number)+' · finalized steps '+x.included.length+
  ' of 8 · Treasury nonce '+p.actions[ticket.index].nonce+' · no pending nonce conflict.')
 $('estimate').textContent=[
  'Estimate · '+q.estimate+' gas at '+gwei(q.price)+' gwei · '+wei(q.expectedWei)+' HYPE · block '+Number(x.views[0].block.number),
  'Wallet request · '+Number(tx.gas)+' gas · '+q.model+' · '+(tx.type?
   'base '+gwei(q.baseWei)+' + priority '+gwei(tx.maxPriorityFeePerGas)+' gwei · max '+gwei(tx.maxFeePerGas):
   'price '+gwei(tx.gasPrice))+' gwei · maximum '+wei(q.worstWei)+' HYPE',
  'Review ceiling · '+q.limit+' gas at '+gwei(q.cap)+' gwei · up to '+wei(q.stepWei)+' HYPE · budget left '+wei(q.availableWei)+' HYPE',
  'Fees refresh before the wallet opens. Reject any higher gas limit or price cap in the wallet.'
 ].join('\n')
 session.balance()
}
const comparison=version=>{
 let anchor
 return {...options,checkpoint:()=>anchor??=options.checkpoint(),onFeeRead:(message,index)=>{
  if(version===session.version()&&session.ready())onFeeRead(message,index)
 }}
}
const simulate=(hashes,version)=>review(p,hashes,rpc,Date.now,{...comparison(version),handoffs:read().handoffs,checkAccount:()=>account(version),
 onFees:fees=>{if(session.version()===version&&JSON.stringify(hashes)===JSON.stringify(read().hashes))showCosts(fees)},
 gas:hashes.length<8?settings():undefined,previous:ticket?.gasPlan.estimate})
async function validate(prior,version){
 check(prior&&ticket===prior&&prior.version===version&&prior.journal===JSON.stringify(read()),'REVIEW_AGAIN')
 const x=await simulate(read().hashes,version)
 check(ticket===prior&&Date.now()>=prior.at&&Date.now()-prior.at<adminWindow&&prior.journal===JSON.stringify(read()),'REVIEW_AGAIN')
 for(const {block} of x.views)require('../automation/v5/finality.cjs').fresh(block,Date.now())
 Gas.refresh(prior,x)
 return x
}
async function discover(){
 const addresses=[p.amm,p.proofs,p.mandate],discoverRead=q=>publicRead(q,'Discovery')
 const [chain,b]=await discoverRead([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]]])
 check(+chain===p.chain,'WRONG_CHAIN')
 const [n,k,...codes]=await discoverRead([['eth_getTransactionCount',[p.roles.treasury,b.number]],
  ['eth_getTransactionCount',[p.roles.treasury,'pending']],...addresses.map(a=>['eth_getCode',[a,b.number]])])
 const [again]=await discoverRead([['eth_getBlockByNumber',[b.number,false]]])
 check(again.hash===b.hash,'REORG')
 require('../automation/v5/finality.cjs').fresh(b,Date.now())
 const matches=codes.map((x,i)=>x==='0x'?'absent':require('../automation/v5/hash23.mjs').keccak256(x)===
   p.expectedRuntime[['amm','proofs','mandate'][i]]?'matching code':'unexpected code')
 return 'Block '+Number(b.number)+' · AMM / proofs / mandate · '+matches.join(' / ')+
  ' · Treasury nonce '+Number(n)+' · pending '+Number(k)+
  (n!==k?' · Wait for pending transactions.':BigInt(n)!==BigInt(p.limits.nonce)+BigInt(read().hashes.length)?
  ' · Recover missing receipts before continuing.':' · Verify finality in review.')
}
async function init(plan){
 Recovery.scope(plan)
 p=plan
 lockKey='balanca.v5.submit.'+p.chain+'.'+p.roles.treasury.toLowerCase()
 key='balanca.v5.journal.'+p.planHash
 $('scope').textContent=['Treasury · '+p.roles.treasury,'AtomicAMM · '+p.amm,'AtomicMandate · '+p.mandate,'AtomicProofs · '+p.proofs,
  'Plan · '+p.planHash,'Total ceiling · '+formatUnits(BigInt(p.priceCapWei)*16400000n,18)+' HYPE at '+formatUnits(p.priceCapWei,9)+' gwei. Stop if the wallet exceeds these limits.'].join('\n')
 $('roles').textContent=JSON.stringify({roles:p.roles,limits:p.limits,operator:p.operator},null,2)
 if(!main){
  try{
   const row=JSON.parse(await load('/api/v5/release?network=testnet'))
   if(row.planHash===p.planHash&&row.input.chain===p.chain&&row.hashes.length===8&&row.hashes.every(hash))archive=row
  }catch{} // Local rehearsals and networks without a published record still verify all nonces.
 }
 if(archive&&archive.history&&read().hashes.length===8){
  showCosts(require('../automation/v5/treasury23.cjs').reconcileFees(p,archive.history,read().handoffs))
  $('costs').textContent='Published checkpoint · #'+archive.finalized.height+' · recheck with both providers.\n'+$('costs').textContent
  $('review').textContent='Verify final state'
 }
 const initial=discoveryRevision
 discover().catch(explain).then(message=>{if(discoveryRevision===initial)deploymentState(message)})
 tell(read().hashes.length===8?'Connect the Treasury to verify existing receipts. No wallet signature needed.':
  'Connect the '+label+' Treasury and review each transaction before signing.');show()
 session=require('./treasury-wallet.cjs').attach(p,()=>{invalidate(rpc);reset();clearFeeRead();$('recover').disabled=$('review').disabled=true},message=>{tell(message);buttons()})
 buttons()
 for(const field of ['stepPrice','stepGas','feeMode'])$(field).oninput=()=>{
  reset();tell('Gas settings changed. Check & simulate to review the new limits.')
 }
 setInterval(tick,500)
 $('review').onclick=()=>withLock(async version=>{
  reset()
  const j=read()
  check(!j.uncertain&&!openLease(),'RECOVER_BY_HASH')
  clearFeeRead()
  tell('Checking prior receipts, contract code, nonce, balance and gas…')
  const x=await simulate(j.hashes,version)
  check(JSON.stringify(j)===JSON.stringify(read()),'REVIEW_AGAIN')
  if(x.complete){
   const history=x.included.map(({number,hash,bill},i)=>({tx:j.hashes[i],height:+number,hash,bill,name:p.actions[i].name}))
   const record={input:{chain:p.chain,...p.roles,...p.limits},price:p.priceCapWei,hashes:j.hashes,planHash:p.planHash,history,gas:x.fees}
   localStorage.setItem('balanca.v5.verified.'+p.chain,JSON.stringify(record))
   deploymentState('All eight receipts and the final deployment state verified.')
   tell('All eight transactions finalized. V5 paused with no accounted reserves. Operator revoked. '+(x.fees.incidents.length?'Fee exceptions recorded. ':''))
   const link=document.createElement('a')
   link.href='/?v5='+p.chain+'#'+p.network+'/overview'
   link.textContent='Open verified V5 ↗'
   $('status').append(link)
   return
  }
  check(!archive,'DEPLOYMENT_RECORDED')
  for(const {block} of x.views)require('../automation/v5/finality.cjs').fresh(block,Date.now())
  ticket={index:j.hashes.length,journal:JSON.stringify(j),version,at:Date.now(),tx:x.tx}
  estimate(x);tick()
  tell('Simulation passed. Confirm only these parameters in your wallet. Review expires in 180 seconds.')
 })
 $('confirm').onclick=()=>withLock(async version=>{
  const prior=ticket,j=read()
  check(!j.uncertain&&!openLease(),'RECOVER_BY_HASH')
  check(prior&&prior.index===j.hashes.length,'REVIEW_AGAIN')
  tell('Rechecking public state before opening the wallet…')
  const fresh=await validate(prior,version)
  check(!archive,'DEPLOYMENT_RECORDED')
  estimate(fresh)
  const tx={...fresh.tx}
  j.handoffs={...j.handoffs,[prior.index]:handoff(p,prior.index,tx,fresh.gasPlan)}
  ticket=null;$('confirm').disabled=true;$('countdown').textContent=''
  hold(j)
  tell('Check the refreshed fees in the wallet. Reject any increase over this request.')
  let h
  try{h=await request('eth_sendTransaction',[tx])}
  catch(e){if(e.code===4001)settle(j);throw e}
  check(hash(h)&&!j.hashes.includes(h),'RECOVER_BY_HASH')
  settle(j,h);reset()
  deploymentState('Step '+j.hashes.length+' submitted. Check finality before continuing.')
  tell('Submitted. Wait for finality and check the next step before continuing.')
 })
 $('recover').onclick=()=>withLock(async version=>{
  reset()
  const h=$('tx').value.trim().toLowerCase(),j=read()
  check(hash(h)&&!j.hashes.includes(h),'INVALID_HASH')
  tell('Confirming the transaction and its finalized block…')
  check(j.hashes.length<8&&(!archive||archive.hashes[j.hashes.length]===h),'TRANSACTION_MISMATCH')
  const entries=await verifyHistory(p,[...j.hashes,h],rpc,Date.now,comparison(version))
  await account(version);check(JSON.stringify(j)===JSON.stringify(read()),"REVIEW_AGAIN")
  settle(j,h);$('tx').value=''
  showCosts(require('../automation/v5/treasury23.cjs').reconcileFees(p,entries,j.handoffs))
  deploymentState('Finalized steps '+j.hashes.length+' of 8 · check the current nonce and code with Check & simulate.')
  tell('Finalized transaction recovered.')
 })
 window.addEventListener('storage',event=>{if(event.key===key||event.key===lockKey||event.key===null){invalidate(rpc);reset();clearFeeRead();deploymentState('Deployment changed in another tab.');tell('Journal changed. Review again.');buttons()}})
}
const load=async url=>{
 const r=await fetch(url,{cache:'no-store'})
 check(r.ok,'PACKAGE_UNAVAILABLE')
 return r.text()
}
if(main){
 const input=$('rolesFile'),price=$('priceCap'),use=$('usePlan')
 tell('Import the public roles.json from Mainnet setup. Use the original file to recover a deployment.')
 use.onclick=async()=>{
  use.disabled=true
  try{
   const file=input.files[0]
   check(file&&file.size<12000,'PUBLIC_ROLES_FILE_REQUIRED')
   const {compiler,generate}=require('../automation/v5/portable232.cjs')
   const data=JSON.parse(await file.text())
   const fee=priceWei(price.value)
   const plan=generate('mainnet',data,compiler(await load('/v5/compiler.json')),fee)
   Recovery.scope(plan)
   input.disabled=price.disabled=true
   await init(plan)
   $('downloadPlan').disabled=false
   $('downloadPlan').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}))
    a.download='balanca-v5-'+plan.chain+'-'+plan.planHash+'.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
   }
  }catch(e){
   use.disabled=!!p
   tell(e.message==='PRICE_SCOPE_CHANGED'?explain(e):/^[A-Z_]+$/.test(e.message)?e.message.replaceAll('_',' '):'Check the public identities, limits, nonce and gas price ceiling.')
  }
 }
}else load('/v5/manifest.json').then(decode).then(init).catch(()=>tell('Unable to verify the deployment package or local journal. No action available.'))
