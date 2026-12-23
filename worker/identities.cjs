'use strict'
const M=require('../automation/activation21/identities.cjs')
const R=require('../multi/registry.js')
const {formatUnits,getCreateAddress}=require('../automation/activation21/public-ethers.mjs')
const $=x=>document.getElementById(x)
const hints={
 treasury:'Owner controlled · Deploys contracts and manages capital',
 guardian:'Owner controlled · Emergency actions only',
 recoveryAdmin:'Owner controlled · Independent recovery wallet',
 account:'Separately held HyperCore account · Keep custody outside the Workers',
 operator:'Separate wallet · Remains revoked until independently authorized',
 reporter:'Private Worker · Hyperliquid market observation',
 verifier:'Private Worker · Independent price reference',
 witness:'Private Worker · Position observation',
 reconciler:'Private Worker · Independent position reconciliation'
}
const theme=matchMedia('(prefers-color-scheme: light)')
function colors(){document.body.classList.toggle('light',$('theme').value==='Light'||$('theme').value==='System'&&theme.matches)}
$('theme').onchange=colors;theme.addEventListener('change',colors);colors()
const inputs=[...M.roles,...M.limits]
async function monitor(){
 try{
  const r=await fetch('/api/activation?network=mainnet',{cache:'no-store'})
  const s=await r.json(),c=s.authenticatedCheckpoint
  if(!r.ok||s.chain!==99901||s.maySign!==false||c?.chain!==99901||!Number.isInteger(c.gapSeconds))throw Error()
  $('monitor').textContent='Alchemy snapshot · '+new Date(c.asOf).toISOString()+' · Block '+Number(c.block.number)+
   ' · Finality lag '+c.gapSeconds+' s. '+(c.gapSeconds>=30?'Finality exceeded the 30 s price window. ':'')+
   (c.gapSeconds>=300?'It also exceeded the 300 s position window. ':'')+'Deployment requires a separate network and risk review.'
 }catch{$('monitor').textContent='No verified finality snapshot available. Deployment requires a separate network and risk review.'}
}
monitor()
const say=(text,error=false,id='notice')=>{$(id).className='output '+(error?'down':'up');$(id).textContent=text}
let controller,version=0
const errors={PUBLIC_ADDRESS_REQUIRED:'Use a public address with 40 hexadecimal digits.',BAD_CHECKSUM:'Check the address checksum.',
 ROLE_ISOLATION:'Use distinct Mainnet addresses. Testnet roles and contract addresses are excluded.',
 WRONG_CHAIN:'Select Elysium Mainnet (99901).',TREASURY_MUST_BE_EOA:'The existing CREATE workflow requires a dedicated Treasury EOA.',
 NONCE_BUSY:'Pending or changed nonce. Resolve pending transactions before export.',ADDRESS_COLLISION:'A predicted address is already in use.',
 STALE_BLOCK:'The block expired. Check the Treasury again.',REORG:'The block changed. Repeat the check.',
 AMOUNT_PRECISION:'Check all risk amounts and token precision.',INVALID_LIMITS:'Review the inventory bounds, exposure, volume, size and margin limits.'}
const explain=e=>errors[e.message]||'Check the network and retry. No transaction was requested.'
function changed(){
 version++;controller?.abort();$('check').disabled=$('export').disabled=false
 say('');say('Treasury check required.',false,'result')
 let n=0
 const used=new Set()
 for(const k of M.roles){
  const value=$(k).value.trim()
  let invalid=false
  if(value)try{const a=M.address('mainnet',value);if(used.has(a))throw Error();used.add(a);n++}catch{invalid=true}
  $(k).setAttribute('aria-invalid',String(invalid))
 }
 $('count').textContent=n+' / 9'
}
for(const key of inputs){
 const label=document.createElement('label'),field=document.createElement('input'),hint=document.createElement('small')
 const role=M.roles.includes(key)
 label.textContent=role?M.labels[key]:M.names[key]+(key==='minMargin'?' · USDC':' · HYPE')
 field.id=key;field.spellcheck=false;field.autocomplete='off';field.inputMode=role?'text':'decimal'
 field.placeholder=role?'0x…':'Amount';field.oninput=changed
 if(role){
  field.addEventListener('paste',e=>{
   if(!/^0x[a-f0-9]{40}$/i.test(e.clipboardData.getData('text').trim())){e.preventDefault();say(errors.PUBLIC_ADDRESS_REQUIRED,true)}
  })
 }
 hint.textContent=hints[key]||''
 label.append(field,hint);$(key==='treasury'?'treasuryField':role?'fields':'amounts').append(label)
}
function download(name,data){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)
}
const values=keys=>Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]))
$('draft').onclick=()=>{
 try{
  const ids={},risk={}
  for(const k of M.roles)if($(k).value.trim())ids[k]=M.address('mainnet',$(k).value.trim())
  for(const k of M.limits)if($(k).value.trim()){
   const v=$(k).value.trim()
   if(!/^\d{1,39}([.,]\d{1,18})?$/.test(v))throw Error('AMOUNT_PRECISION')
   risk[k]=v
  }
  if(new Set(Object.values(ids)).size!==Object.keys(ids).length)throw Error('ROLE_ISOLATION')
  download('balanca-mainnet-draft.json',{format:'public-draft-v1',chain:99901,...ids,...risk})
  say('Public draft saved. No nonce or approval is saved.')
 }catch(e){say(explain(e),true)}
}
$('load').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 const file=$('file').files[0];$('file').value=''
 if(!file)return
 try{
  if(file.size>12000)throw Error()
  const d=JSON.parse(await file.text()),draft=d.format==='public-draft-v1'
  if(d.chain!==99901||Object.keys(d).some(k=>![...inputs,'chain','nonce','format'].includes(k))||
     (d.format&&!draft))throw Error()
  const next={}
  for(const k of inputs){
   if(!(k in d)){next[k]='';continue}
   if(typeof d[k]!=='string')throw Error()
   if(M.roles.includes(k))next[k]=M.address('mainnet',d[k])
   else{
    if(!/^\d{1,78}([.,]\d{1,18})?$/.test(d[k]))throw Error()
    next[k]=draft?d[k]:formatUnits(BigInt(d[k]),k==='minMargin'?6:18)
   }
  }
  for(const k of inputs)$(k).value=next[k]
  changed();say('Imported public fields. The nonce is always read again.')
 }catch{say('Use a Mainnet public draft or roles.json with only the supported fields.',true)}
}
$('reset').onclick=()=>{for(const k of inputs)$(k).value='';changed()}
async function verify(save=false){
 const id=++version
 controller?.abort();controller=new AbortController()
 $('check').disabled=$('export').disabled=true
 try{
  const owner=M.address('mainnet',$('treasury').value.trim())
  const fields={chain:99901,...values(M.roles)}
  if(save){
   Object.assign(fields,M.identities('mainnet',fields),M.human(values(M.limits)))
   M.amounts({...fields,nonce:'0'})
  }
  say('Checking Elysium Mainnet…',false,'result')
  const view=await M.treasuryView(owner,R.rpc(R.get('mainnet'),controller.signal,undefined,'verify'))
  if(id!==version)return
  const fee=BigInt(view.price),scenario=fee*12499367n
  const proofs=getCreateAddress({from:view.amm,nonce:1})
  say(['Block '+view.height+' · nonce '+view.nonce,'Balance '+formatUnits(view.balance,18)+' HYPE',
   'V5 estimate · '+formatUnits(scenario,18)+' HYPE (12,499,367 lab gas × current price)',
   'Latest wallet rehearsal · '+formatUnits(fee*12499379n,18)+' HYPE (12,499,379 local gas). Re-estimate each step on-chain.',
   'V4 estimate · '+formatUnits(fee*8069814n,18)+' HYPE (8,069,814 lab gas × current price)',
   'Predicted AMM '+view.amm,'Predicted mandate '+view.mandate,'Predicted AtomicProofs (V5 only) '+proofs].join('\n'),false,'result')
  if(save){
   const call=R.rpc(R.get('mainnet'),controller.signal,undefined,'verify')
   const tag='0x'+view.height.toString(16)
   const [code,count,header]=await Promise.all([call('eth_getCode',[proofs,tag]),call('eth_getTransactionCount',[proofs,tag]),call('eth_getBlockByNumber',[tag,false])])
   if(id!==version)return
   if(header?.hash!==view.hash||Date.now()-view.stamp>=15000)throw Error('REORG')
   if(code!=='0x'||count!=='0x0')throw Error('ADDRESS_COLLISION')
   if([view.amm,view.mandate,proofs].some(a=>Object.values(fields).includes(a)))throw Error('ADDRESS_COLLISION')
   download('roles.json',{...fields,nonce:view.nonce})
   say('Unsigned input exported. '+(BigInt(view.balance)<scenario?'Balance below the V5 estimate. ':'')+'Keep this file to recover the same plan. Review the fee ceiling and simulate each step in the deployment assistant.')
  }
 }catch(e){if(id===version){say(explain(e),true,'result');if(save){$('risk').open=true;say(explain(e),true)}}}
 finally{if(id===version)$('check').disabled=$('export').disabled=false}
}
$('check').onclick=()=>verify()
$('export').onclick=()=>verify(true)
$('connect').onclick=async()=>{
 const w=window.ethereum
 if(!w?.request)return say('Connect a wallet or enter its public address.',true,'result')
 try{
  if(BigInt(await w.request({method:'eth_chainId'}))!==99901n)throw Error('WRONG_CHAIN')
  const [a]=await w.request({method:'eth_requestAccounts'})
  if(BigInt(await w.request({method:'eth_chainId'}))!==99901n)throw Error('WRONG_CHAIN')
  $('treasury').value=M.address('mainnet',a);changed();await verify()
 }catch(e){say(explain(e),true,'result')}
}
for(const ev of ['accountsChanged','chainChanged'])window.ethereum?.on?.(ev,()=>{ $('treasury').value='';changed() })
