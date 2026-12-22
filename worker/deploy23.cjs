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
let p,key,busy=false,ticket=null
const tell=s=>$('status').textContent=s
const read=()=>JSON.parse(localStorage.getItem(key)||'{"hashes":[],"uncertain":false}')
function save(x){localStorage.setItem(key,JSON.stringify(x));check(JSON.stringify(read())===JSON.stringify(x),'STORAGE_REQUIRED')}
function reset(){ticket=null;$('confirm').disabled=true;$('estimate').textContent=''}
const request=(method,params=[])=>window.ethereum.request({method,params})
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
 if(uncertain)tell('Submission uncertain. Recover this step by hash. No retry.')
}
async function account(){
 check(window.ethereum,'WALLET_REQUIRED')
 const [a]=await request('eth_accounts')
 check(a?.toLowerCase()===p.roles.treasury.toLowerCase(),'CONNECT_THE_TESTNET_TREASURY')
 check(+(await request('eth_chainId'))===p.chain,'SWITCH_TO_ELYSIUM_TESTNET')
}
async function withLock(fn){
 if(busy)return
 busy=true
 for(const k of ['review','confirm','recover','connect'])$(k).disabled=true
 try{
  check(navigator.locks,'BROWSER_LOCKS_REQUIRED')
  await navigator.locks.request(key,{ifAvailable:true},async lock=>{check(lock,'OTHER_TAB_ACTIVE');await fn()})
 }catch(e){
  reset()
  tell(e.code===4001?'Wallet request rejected.':/^[A-Z_]+$/.test(e.message)?e.message.replaceAll('_',' '):'Check wallet, network and finality. Submission will never be retried automatically.')
 }finally{
  busy=false
  for(const k of ['review','recover','connect'])$(k).disabled=false
  $('confirm').disabled=!ticket
  show()
 }
}
async function init(){
 p=decode(await (await fetch('/v5/manifest.json',{cache:'no-store'})).text())
 key='balanca.v5.journal.'+p.planHash
 $('scope').textContent=['Treasury · '+p.roles.treasury,'Predicted AMM · '+p.amm,'Predicted mandate · '+p.mandate,'Predicted proofs · '+p.proofs,
  'Plan · '+p.planHash,'Total ceiling · 0.001968 HYPE at 0.12 gwei. Stop if the wallet exceeds these limits.'].join('\n')
 $('roles').textContent=JSON.stringify({roles:p.roles,limits:p.limits,operator:p.operator},null,2)
 tell('Connect the Testnet Treasury and review each transaction before signing.');show()
 $('connect').onclick=()=>withLock(async()=>{
  reset();check(window.ethereum,'WALLET_REQUIRED');await request('eth_requestAccounts');await account();tell('Treasury connected · 99801')
 })
 $('review').onclick=()=>withLock(async()=>{
  reset();await account()
  const j=read()
  check(!j.uncertain,'RECOVER_BY_HASH')
  tell('Checking prior receipts, contract code, nonce, balance and gas…')
  const x=await review(p,j.hashes,rpc)
  if(x.complete){tell('All eight transactions finalized. V5 paused and empty. Operator revoked.');return}
  const a=p.actions[j.hashes.length]
  ticket={index:j.hashes.length,at:Date.now(),gas:a.gas,price:p.priceCapWei}
  $('estimate').textContent='Estimate · '+x.estimate+' gas at '+formatUnits(x.price,9)+' gwei. Refreshes at confirmation within '+a.gas+' gas and 0.12 gwei · absolute maximum '+formatUnits(BigInt(a.gas)*BigInt(p.priceCapWei),18)+' HYPE'
  tell('Simulation passed. Confirm only these parameters in your wallet. Review expires in 60 seconds.')
 })
 $('confirm').onclick=()=>withLock(async()=>{
  const prior=ticket,j=read();reset();await account()
  check(prior&&!j.uncertain&&prior.index===j.hashes.length,'REVIEW_AGAIN')
  tell('Rechecking public state before opening the wallet…')
  const x=await review(p,j.hashes,rpc);await account()
  check(Date.now()-prior.at<60000&&+x.tx.gas<=prior.gas&&BigInt(x.tx.gasPrice)<=BigInt(prior.price)&&JSON.stringify(j)===JSON.stringify(read()),'REVIEW_AGAIN')
  for(const {block} of x.views)require('../automation/v5/finality.cjs').fresh(block,Date.now())
  j.uncertain=true;save(j)
  let h
  try{h=await request('eth_sendTransaction',[x.tx])}
  catch(e){if(e.code===4001){j.uncertain=false;save(j)}throw e}
  check(hash(h),'RECOVER_BY_HASH')
  j.hashes.push(h);j.uncertain=false;save(j)
  tell('Submitted. Wait for finality and check the next step before continuing.')
 })
 $('recover').onclick=()=>withLock(async()=>{
  reset();await account()
  const h=$('tx').value.trim().toLowerCase(),j=read()
  check(hash(h)&&!j.hashes.includes(h),'INVALID_HASH')
  tell('Confirming the transaction and its finalized block…')
  await verifyHistory(p,[...j.hashes,h],rpc)
  j.hashes.push(h);j.uncertain=false;save(j);$('tx').value='';tell('Finalized transaction recovered.')
 })
 const changed=()=>{reset();show();tell('Context changed. Review again.')}
 window.addEventListener('storage',changed)
 for(const e of ['accountsChanged','chainChanged'])window.ethereum?.on?.(e,changed)
}
init().catch(()=>tell('Unable to verify the deployment package or local journal. No action available.'))
