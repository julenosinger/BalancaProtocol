'use strict'
// Private-only adapter. It is not bundled into the coordinator or any proof
// signer. A capital custodian must consume a bounded grant and persist the
// intent before signOnce can release an action for the dedicated account.
const {check,hash}=require('../v5/finality.cjs')
const {verifyTypedData,ZeroAddress}=require('../v5/typed-ethers23.mjs')
const {parseUnits,formatUnits}=require('../readonly-ethers.mjs')
const {profiles}=require('../networks.cjs')
const {pinned}=require('../v5/releases234.cjs')
const {read,replenish}=require('./margin236.cjs')
const domain=Object.freeze({name:'HyperliquidSignTransaction',version:'1',chainId:0x66eee,verifyingContract:ZeroAddress})
const types={'HyperliquidTransaction:UsdClassTransfer':[
 {name:'hyperliquidChain',type:'string'},{name:'amount',type:'string'},
 {name:'toPerp',type:'bool'},{name:'nonce',type:'uint64'}]}
function binding(p){
 const r=pinned(p.chain,p),n=profiles[p.network]
 check(n?.network.chain===p.chain&&n.hyper.chain===p.source.chain&&p.roles.account===r.input.account&&
  p.amm===r.history[0].to&&p.mandate===r.history[1].to&&p.source.asset===n.index,'CAPITAL_SCOPE')
 return p.chain+'/'+p.planHash+'/'+r.input.account+'/'
}
function action(p,i,nonce,now){
 const prefix=binding(p)
 check(typeof i.ref==='string'&&i.ref.startsWith(prefix)&&i.ref.length<=268&&i.user===p.roles.account&&
  i.toPerp===true&&i.chain===p.source.chain&&typeof i.amount==='string'&&/^[1-9][0-9]{0,18}$/.test(i.amount)&&
  Number.isSafeInteger(nonce)&&now>=nonce&&now-nonce<15000,'CAPITAL_INTENT')
 // The SDK uses this wallet signing domain on both networks. The signed
 // hyperliquidChain string, verified account and pinned release select the venue.
 return {type:'usdClassTransfer',hyperliquidChain:p.network==='mainnet'?'Mainnet':'Testnet',
  signatureChainId:'0x66eee',amount:formatUnits(i.amount,6),toPerp:true,nonce}
}
function signedEnvelope(user,a,s){
 const signature={r:s?.r,s:s?.s,v:s?.v}
 check(hash(signature.r)&&hash(signature.s)&&[27,28].includes(signature.v)&&
  verifyTypedData(domain,types,a,signature)===user,'CAPITAL_SIGNATURE')
 return {action:a,nonce:a.nonce,signature}
}
async function ledger(p,from,until,request=fetch){
 binding(p)
 check(Number.isSafeInteger(from)&&Number.isSafeInteger(until)&&from>0&&until>from&&until-from<=86400000,'TIME_RANGE')
 const r=await request(profiles[p.network].network.infoURL,{method:'POST',headers:{'Content-Type':'application/json'},
  credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(22000),
  body:JSON.stringify({type:'userNonFundingLedgerUpdates',user:p.roles.account,startTime:from,endTime:until})})
 check(r.ok&&!r.redirected,'LEDGER_UNAVAILABLE')
 const raw=await r.text()
 check(raw.length<1048576,'LEDGER_LIMIT')
 const rows=JSON.parse(raw)
 check(Array.isArray(rows)&&rows.length<500,'LEDGER_INCOMPLETE')
 return rows
}
function acceptedCredit(p,ref,proof,rows){
 const prefix=binding(p)
 if(!ref.startsWith(prefix)||!proof||!proof.finalized||!proof.canonical||!hash(proof.hash)||proof.ref!==ref||
  proof.user!==p.roles.account||proof.chain!==p.source.chain||proof.asset!=='USDC'||proof.destination!=='perps'||
  !Number.isSafeInteger(proof.time)||proof.time<=0)return null
 const matching=rows.filter(x=>x.hash===proof.hash)
 if(matching.length!==1)return null
 const r=matching[0],d=r.delta
 if(r.time!==proof.time||d?.type!=='accountClassTransfer'||d.toPerp!==true||
  !/^\d{1,19}(\.\d{1,6})?$/.test(d.usdc)||parseUnits(d.usdc,6)!==BigInt(proof.credit)||BigInt(proof.credit)<=0n)return null
 return proof
}
function transport(p,port,request=fetch,clock=Date.now){
 binding(p)
 const endpoint=new URL('/exchange',profiles[p.network].network.infoURL).href
 return {
  // The venue offers no eth_call for this action. Preflight with an
  // independent account read and require the authorized reserve simulation.
  async simulate(i){
   action(p,i,clock(),clock())
   const a=await read(p,request,clock())
   return a.mode==='default'&&a.registered===true&&a.spotFree!=null&&BigInt(a.spotFree)>=BigInt(i.amount)&&
    BigInt(p.limits.minMargin)-BigInt(a.free)===BigInt(i.amount)&&await port.preflight(i,a)===true
  },
  async spotToPerps(i){
   // claim must atomically consume a unique ticket, reserve a timestamp nonce
   // and recheck capital, grant limits, identity and emergency stop.
   const nonce=await port.claim(i)
   const a=action(p,i,nonce,clock())
   const sig=await port.signOnce(i,nonce)
   const body=signedEnvelope(p.roles.account,a,sig)
   check(await port.canPublish(i,nonce)===true&&clock()-nonce<15000,'CAPITAL_REVOKED')
   const r=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(7500),body:JSON.stringify(body)})
   check(r.ok&&!r.redirected,'CREDIT_UNCERTAIN')
   const x=await r.json()
   check(x.status==='ok'&&x.response?.type==='default','CREDIT_UNCERTAIN')
   // Even a successful exchange reply leaves the intent pending.
  },
  async lookup(ref){
   const proof=await port.confirmed(ref)
   if(!proof?.canonical||!proof.finalized||!Number.isSafeInteger(proof.time)||proof.time>clock())return null
   return acceptedCredit(p,ref,proof,await ledger(p,proof.time-1,proof.time+1,request))
  }
 }
}
function cycle({p,db,observe,authority,port,request,clock}){
 binding(p)
 return replenish({p,db,observe,authority,clock,transport:port?transport(p,port,request,clock):null})
}
module.exports={cycle,action,ledger,acceptedCredit,signedEnvelope,domain,types}
