'use strict'
const {verifyTypedData,formatUnits}=require('ethers')
const {check,hash}=require('../automation/v5/finality.cjs')
const {messages}=require('../automation/v5/typed.cjs')
const {anchor}=require('../automation/v5/anchor233.cjs')
const {profiles}=require('../automation/networks.cjs')
function verify(s,trader,x,nonce,now){
 const p=s.plan,o=x.order,t=x.pair,h=profiles[p.network]
 check(!s.paused&&s.a.address===p.amm&&x.chain===s.c.chain&&x.chain===p.chain&&x.planHash===p.planHash&&
  x.method==='reconcileAtomic'&&x.prices===null&&x.signatures.length===2,'Different reconciliation.')
 check(o.trader===trader&&o.buy===false&&[o.size,o.maxIn,o.minOut].every(n=>BigInt(n)===0n)&&
  BigInt(o.version)===BigInt(s.revision)&&BigInt(o.sequence)===BigInt(s.sequence)+1n&&BigInt(o.nonce)===BigInt(nonce)&&
  BigInt(s.active)===0n&&BigInt(s.pending)===0n&&s.epoch===s.roleEpoch,'Reconciliation state changed.')
 check(s.witness===p.roles.witness&&s.reconciler===p.roles.reconciler&&s.marketId===p.genesis.marketId&&
  t.sourceChain===h.hyper.chain&&t.asset===h.index&&BigInt(t.firstHeight)>0n&&BigInt(t.firstHeight)>=BigInt(s.lastHyperHeight)&&
  BigInt(t.nextHeight)>BigInt(t.firstHeight)&&hash(t.firstBlock)&&hash(t.nextBlock)&&t.firstBlock!==t.nextBlock&&
  BigInt(t.info.size)===BigInt(t.read.size)&&Number(t.info.observedAt)<Number(t.read.observedAt)&&
  BigInt(t.info.observedAt)>BigInt(s.lastObservation)&&[t.info,t.read].every(a=>a.user===p.roles.account&&
  a.market===s.marketId&&hash(a.evidence)&&BigInt(a.next)===BigInt(o.sequence)&&+a.observedAt*1000<=now),'Inconsistent position observations.')
 const until=Math.min(x.expires,+o.deadline*1000,+t.info.observedAt*1000+15000,+t.read.observedAt*1000+15000)
 check(hash(o.anchor)&&x.block.parentHash===o.anchor&&+x.block.number===Number(o.height)+1&&
  Number.isSafeInteger(until)&&until>now+1000&&+o.deadline*1000<=now+30000,'Expired reconciliation. Refresh the pair.')
 const m=messages(p,o,t,null,s)
 for(const [i,k] of ['witness','reconciler'].entries()){
  const a=m[k]
  check(verifyTypedData(a.domain,a.types,a.value,x.signatures[i])===p.roles[k],'V5 signature mismatch.')
 }
 return {scope:m.scope,until}
}
async function reconcile(s,trader,signal){
 const p=s.plan
 check(p&&!s.paused,'Resume the verified V5 market before reconciliation.')
 const response=await fetch('/api/v5/reconcile',{method:'POST',headers:{'Content-Type':'application/json'},
  credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(40000)]),
  body:JSON.stringify({chain:p.chain,planHash:p.planHash,trader,buy:false,size:'0'})})
 const x=await response.json()
 check(response.ok,x.error==='OWNER_AUTHORIZATION_REQUIRED'?'V5 · A position permit for this wallet is required. Check its expiry.':require('./review235.cjs').explain(x))
 check(/^0x[0-9a-f]{1,16}$/.test(x.block?.number),'Invalid proof block.')
 const [[nonce],header]=await Promise.all([s.a.read('nonces',[trader]),s.raw('eth_getBlockByNumber',[x.block.number,false]),anchor(s.raw,p.chain,x.block)])
 check(header.hash===x.block.hash&&header.parentHash===x.order.anchor&&header.number===x.block.number,'Proof reorganized.')

 const {scope,until}=verify(s,trader,x,nonce,Date.now()),{pair,order,signatures}=x
 const tx={to:p.amm,from:trader,value:'0x0',data:s.a.iface.encodeFunctionData('reconcileAtomic',[order,pair,...signatures])}
 const free=[pair.info.freeMargin,pair.read.freeMargin].map(BigInt)
 return {kind:'reconcileAtomic',until,tx,proof:x,
  atomic:{scope,nonce:String(nonce),sequence:String(order.sequence),info:pair.info.evidence,read:pair.read.evidence,mandate:p.mandate},
  detail:{Operation:'V5 position and margin only · no order or transfer',Account:p.roles.account,
   Position:formatUnits(pair.info.size,18)+' HYPE','Conservative margin':formatUnits(free[0]<free[1]?free[0]:free[1],6)+' USDC',
   Sequence:order.sequence,'Evidence cutoff':new Date(until).toISOString(),'Inclusion deadline':new Date(order.deadline*1000).toISOString()}}
}
async function active(s,x,signal){
 if(!x?.grant&&!x?.publicGrant)return
 const r=await fetch('/api/v5/quorum?network='+s.plan.network,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(3500)])})
 const h=await r.json()
 check(r.ok&&h.chain===s.c.chain&&h.planHash===s.plan.planHash&&(x.publicGrant?h.marketPolicy?.enabled&&h.marketPolicy.id===x.publicGrant&&h.marketPolicy.expires>Date.now():h.active&&h.grant===x.grant&&h.expires>Date.now()),'Permit expired or revoked. Review again.')
}
module.exports={reconcile,verify,active}
