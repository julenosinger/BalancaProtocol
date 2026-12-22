'use strict'
const {decode,review,verifyHistory}=require('../automation/v5/treasury23.cjs')
const {hash,check}=require('../automation/v5/finality.cjs')
const {formatUnits}=require('../automation/readonly-ethers.mjs')
const $=id=>document.getElementById(id),media=matchMedia('(prefers-color-scheme: light)')
function colors(){document.body.classList.toggle('light',$('theme').value==='Light'||$('theme').value==='System'&&media.matches)}
$('theme').onchange=colors;media.addEventListener('change',colors);colors()
const notes=['Create AtomicAMM and its AtomicProofs verifier','Create AtomicMandate','Set Guardian and Recovery Admin',
 'Set inventory and swap limits','Set position, residual, margin and daily limits','Bind this V5 mandate permanently',
 'Set V5 Reconciler and Witness · V4 is unaffected','Confirm Operator revocation']
let p,key,session,busy=false,ticket=null
const tell=s=>$('status').textContent=s
const read=()=>JSON.parse(localStorage.getItem(key)||'{"hashes":[],"uncertain":false}')
function save(x){localStorage.setItem(key,JSON.stringify(x));check(JSON.stringify(read())===JSON.stringify(x),'STORAGE_REQUIRED')}
function reset(){ticket=null;$('countdown').textContent='';$('confirm').disabled=true;$('estimate').textContent=''}
const request=(method,params=[])=>session.request(method,params)
const wallet=async rows=>{
 const result=[]
 for(let i=0;i<rows.length;i+=5)result.push(...await Promise.all(rows.slice(i,i+5).map(row=>request(...row))))
 return result
}
const publicRead=require('../automation/v5/batch23.cjs').budget(async rows=>{
 const response=await fetch(p.rpc,{method:'POST',headers:{'Content-Type':'application/json'},
  signal:AbortSignal.timeout(13000),body:JSON.stringify(rows)})
 if(!response.ok)throw Object.assign(Error('RPC_UNAVAILABLE'),{status:response.status})
 return response.json()
})
const rpc=[wallet,publicRead]
function show(){
 const {hashes,uncertain}=read(),a=p.actions[hashes.length]
 $('step').textContent=a?'Step '+(hashes.length+1)+' of 8':'Verify final state'
 $('action').textContent=a?[notes[hashes.length],a.name+' · nonce '+a.nonce+' · 0 HYPE',
  a.to||'New contract · '+(hashes.length?p.mandate:p.amm),'Arguments (raw units)\n'+a.args.join('\n'),
  'Calldata hash · '+a.dataHash,'Gas limit ceiling · '+a.gas.toLocaleString('en-US')].join('\n'):'Check all receipts and the paused, empty deployment.'
 $('receipts').replaceChildren()
 hashes.forEach((h,i)=>{
  check(hash(h),'INVALID_HASH')
  const a=document.createElement('a')
  a.href='https://testnet.elysium.kinetiq.xyz/tx/'+h;a.textContent=(i+1)+'. '+h+' ↗';a.target='_blank';a.rel='noopener'
  $('receipts').append(a,document.createElement('br'))
 })
 $('review').disabled=busy||uncertain||!session?.ready()
 if(uncertain)tell('Submission uncertain. Recover this step by hash. No retry.')
}
async function account(version){
 check(session.ready()&&session.version()===version,'RECONNECT_TREASURY')
 const [[a],chain]=await Promise.all([request('eth_accounts'),request('eth_chainId')])
 check(a?.toLowerCase()===p.roles.treasury.toLowerCase(),'CONNECT_THE_TESTNET_TREASURY')
 check(+chain===p.chain&&session.version()===version&&session.ready(),'SWITCH_TO_ELYSIUM_TESTNET')
}
function buttons(){
 for(const k of ['review','recover','connect','provider'])$(k).disabled=busy
 $('confirm').disabled=busy||!ticket
 show()
}
async function withLock(fn){
 if(busy)return
 const version=session.version()
 busy=true;buttons()
 try{
  check(navigator.locks,'BROWSER_LOCKS_REQUIRED')
  await navigator.locks.request(key,{ifAvailable:true},async lock=>{
   check(lock,'OTHER_TAB_ACTIVE')
   await account(version)
   await fn(version)
  })
 }catch(e){
  reset()
  tell(e.code===4001?'Wallet request rejected.':/^[A-Z0-9_]+$/.test(e.message)?e.message.replaceAll('_',' '):'Check wallet, network and finality. Submission will never be retried automatically.')
 }finally{
  busy=false;buttons()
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
  estimate(x);tell('Simulation passed. Original transaction and deadline preserved.')
 })
}
function estimate(x){
 const a=p.actions[ticket.index],tx=ticket.tx
 ticket.refresh=Date.now()+45000
 $('estimate').textContent='Estimate · '+x.estimate+' gas at '+formatUnits(x.price,9)+' gwei · block '+Number(x.views[0].block.number)+
  '\nWallet request · '+Number(tx.gas)+' gas at '+formatUnits(BigInt(tx.gasPrice),9)+' gwei · approved ceiling '+a.gas+
  ' gas and 0.12 gwei · absolute maximum '+formatUnits(BigInt(a.gas)*BigInt(p.priceCapWei),18)+' HYPE'
 session.balance()
}
async function validate(prior,version){
 check(prior&&ticket===prior&&prior.version===version&&prior.journal===JSON.stringify(read()),'REVIEW_AGAIN')
 const x=await review(p,read().hashes,rpc)
 await account(version)
 check(ticket===prior&&Date.now()>=prior.at&&Date.now()-prior.at<adminWindow&&prior.journal===JSON.stringify(read()),'REVIEW_AGAIN')
 for(const {block} of x.views)require('../automation/v5/finality.cjs').fresh(block,Date.now())
 // Keep the reviewed envelope exactly. Volatile estimates can move inside it.
 check(x.estimate<=+prior.tx.gas&&x.price<=+prior.tx.gasPrice&&
  JSON.stringify({...x.tx,gas:prior.tx.gas,gasPrice:prior.tx.gasPrice})===JSON.stringify(prior.tx),'PARAMETERS_CHANGED_REVIEW_AGAIN')
 return x
}
async function init(){
 p=decode(await (await fetch('/v5/manifest.json',{cache:'no-store'})).text())
 key='balanca.v5.journal.'+p.planHash
 $('scope').textContent=['Treasury · '+p.roles.treasury,'Predicted AMM · '+p.amm,'Predicted mandate · '+p.mandate,'Predicted proofs · '+p.proofs,
  'Plan · '+p.planHash,'Total ceiling · 0.001968 HYPE at 0.12 gwei. Stop if the wallet exceeds these limits.'].join('\n')
 $('roles').textContent=JSON.stringify({roles:p.roles,limits:p.limits,operator:p.operator},null,2)
 tell('Connect the Testnet Treasury and review each transaction before signing.');show()
 session=require('./treasury-wallet.cjs').attach(p,()=>{reset();$('review').disabled=true},message=>{tell(message);buttons()})
 buttons()
 setInterval(tick,500)
 $('review').onclick=()=>withLock(async version=>{
  reset()
  const j=read()
  check(!j.uncertain,'RECOVER_BY_HASH')
  tell('Checking prior receipts, contract code, nonce, balance and gas…')
  const x=await review(p,j.hashes,rpc)
  await account(version)
  check(JSON.stringify(j)===JSON.stringify(read()),'REVIEW_AGAIN')
  if(x.complete){tell('All eight transactions finalized. V5 paused and empty. Operator revoked.');return}
  ticket={index:j.hashes.length,journal:JSON.stringify(j),version,at:Date.now(),tx:x.tx}
  estimate(x);tick()
  tell('Simulation passed. Confirm only these parameters in your wallet. Review expires in 180 seconds.')
 })
 $('confirm').onclick=()=>withLock(async version=>{
  const prior=ticket,j=read()
  check(!j.uncertain,'RECOVER_BY_HASH')
  check(prior&&prior.index===j.hashes.length,'REVIEW_AGAIN')
  tell('Rechecking public state before opening the wallet…')
  await validate(prior,version)
  reset();j.uncertain=true;save(j)
  let h
  try{h=await request('eth_sendTransaction',[prior.tx])}
  catch(e){if(e.code===4001){j.uncertain=false;save(j)}throw e}
  check(hash(h),'RECOVER_BY_HASH')
  j.hashes.push(h);j.uncertain=false;save(j)
  tell('Submitted. Wait for finality and check the next step before continuing.')
 })
 $('recover').onclick=()=>withLock(async version=>{
  reset()
  const h=$('tx').value.trim().toLowerCase(),j=read()
  check(hash(h)&&!j.hashes.includes(h),'INVALID_HASH')
  tell('Confirming the transaction and its finalized block…')
  await verifyHistory(p,[...j.hashes,h],rpc)
  await account(version);check(JSON.stringify(j)===JSON.stringify(read()),"REVIEW_AGAIN")
  j.hashes.push(h);j.uncertain=false;save(j);$('tx').value='';tell('Finalized transaction recovered.')
 })
 window.addEventListener('storage',event=>{if(event.key===key||event.key===null){reset();tell('Journal changed. Review again.');buttons()}})
}
init().catch(()=>tell('Unable to verify the deployment package or local journal. No action available.'))
