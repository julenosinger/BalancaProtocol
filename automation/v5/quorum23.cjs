'use strict'
// Capability for one *non-financial* receipt. Not imported by the installed read-only build.
// No method signs arbitrary messages, accepts a destination, or submits a transaction.
const E=require('./typed-ethers23.mjs')
const {check,hash,fresh}=require('./finality.cjs')
const {candidate}=require('./prepare.cjs')
const {profiles}=require('../networks.cjs')
const {inspectTape}=require('../activation21/guards.cjs')
const {propose}=require('../../market/oracle.cjs')
const roles=['witness','reconciler','reporter','verifier']
const copy=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
const fingerprint=x=>E.id(JSON.stringify(copy(x)))
function allowed(p,role,ctl,now){
 check(roles.includes(role)&&p.schema==='balanca.atomic/5'&&hash(p.planHash)&&Object.keys(p.roles).length===9&&
  new Set(Object.values(p.roles).map(E.getAddress)).size===9&&p.proofs===E.getCreateAddress({from:p.amm,nonce:1}),'IDENTITIES')
 check(ctl?.purpose==='PAUSED_PILOT_V1'&&ctl.planHash===p.planHash&&ctl.chain===p.chain&&ctl.amm===p.amm&&
  ctl.operator===E.ZeroAddress&&ctl.signer===p.roles[role]&&ctl.role===role&&ctl.count===1&&ctl.authorized===true&&
  ctl.dryRun===false&&ctl.financial===false&&ctl.stop===false&&ctl.breaker===false&&ctl.finalizedGenesis===true&&
  Number.isSafeInteger(ctl.begin)&&Number.isSafeInteger(ctl.end)&&ctl.begin<=now&&ctl.end>now&&ctl.end-ctl.begin<=300000&&
  hash(ctl.grant),'PILOT_GRANT_DENIED')
}
function validateSample(p,x,now){
 const t=x.t,spec=profiles[p.network],price=inspectTape(t,spec,now)
 check(!t.stale&&price.validSpread&&price.agree,'PRICE_DIVERGENCE')
 const proposal=propose(t,x.c,spec,BigInt(p.limits.maxSize),null,now)
 check(proposal.ready,proposal.issues[0])
 const a=t.account,z=t.external
 check(a.user===p.roles.account&&z.account===a.user&&t.orders.user===a.user&&t.orders.all===0&&
  BigInt(a.position)===0n&&BigInt(z.position)===0n&&BigInt(a.free)===BigInt(z.free)&&
  [a.time,t.orders.at,t.book.time,t.started,z.time].every(v=>Number.isSafeInteger(v)&&v<=now&&now-v<15000),'PILOT_POSITION')
 return proposal
}
function derive(p,order,state,samples,now){
 const {witness,reconciler,reporter,verifier}=samples
 for(const role of roles)validateSample(p,samples[role],now)
 const second=reconciler.t.external
 for(const s of [witness,reconciler,reporter,verifier]){
  check(BigInt(s.t.account.free)===BigInt(second.free),'MARGIN_CHANGED')
  for(const k of ['oracle','mark']){
   const a=BigInt(s.t.context[k]),b=BigInt(second[k])
   check((a>b?a-b:b-a)*100n<=b,'PRICE_DISAGREEMENT')
  }
 }
 check(order.buy===true&&BigInt(order.size)===0n&&state.status==='PAUSED_GENESIS'&&
  state.operator===E.ZeroAddress&&state.epoch===state.roleEpoch&&BigInt(state.lastObservation)===0n&&
  BigInt(state.nonce)===0n&&BigInt(state.sequence)===1n&&state.marketId===p.genesis.marketId&&
  String(state.revision)===p.genesis.revision,'PILOT_ONLY')
 // The Reporter supplies its own order book and volatility. The Verifier independently
 // re-reads prices at the Reconciler's later canonical HyperEVM block before signing.
 const tape={...reporter.t,external:second}
 const prepared=candidate(p,order,state,witness.t,tape,reporter.c,now)
 const f=prepared.prices.feed,carry=BigInt(f.funding)
 check((BigInt(f.spread)+1n)/2n+BigInt(f.volatility)+BigInt(f.slippage)+(carry<0n?-carry:carry)+34n<=500n,'RISK_EDGE')
 return prepared
}
function signer({plan,role,control,ownRead,readState,canonical,reserve,lookup,record,seen,wallet,clock=Date.now}){
 const p=copy(plan)
 async function gate(){
  const ctl=await control()
  allowed(p,role,ctl,clock())
  check(E.getAddress(wallet.address)===p.roles[role],'KEY_MISMATCH')
  return ctl
 }
 let held
 return Object.freeze({
  async observe(){
   const g=await gate()
   const {t,c}=await ownRead()
   const x=copy({t,c})
   validateSample(p,x,clock())
   held={grant:g.grant,fingerprint:fingerprint(x)}
   if(record)await record(g.grant,held.fingerprint)
   return x
  },
  async seal(request){
   const {samples,order,block,grant}=copy(request)
   const g=await gate()
   const evidence=fingerprint(samples[role])
   check(grant===g.grant&&(held?held.grant===grant&&held.fingerprint===evidence:!!lookup),'SUBSTITUTED_SOURCE')
   const state=await readState()
   fresh(state.block,clock());fresh(block,clock())
   check(+state.block.number>=+block.number&&state.block.number!==undefined&&await canonical(block,samples),'REORG')
   const data=derive(p,order,{...state,stop:g.stop,breaker:g.breaker,block},samples,clock())
   const {domain,types,value,digest}=data.typed[role]
   const key=['pilot',p.chain,p.planHash,role,order.nonce,order.sequence].join('/')
   if(!held){
    const row=await lookup(key)
    check(row&&row.digest===digest&&row.grant_id===grant&&row.generation===g.generation&&row.evidence===evidence||seen&&await seen(grant,evidence),'SUBSTITUTED_SOURCE')
   }
   // Validate all time bounds before reserving. The contract deadline, not
   // the shorter review timeout, governs recovery of an abandoned proof.
   const expiry=Math.min(g.end,Number(order.deadline)*1000,...roles.map(k=>samples[k].t.started+15000),
    Number(data.pair.info.observedAt)*1000+15000,Number(data.prices.feed.time)*1000+15000)
   check(clock()+2000<expiry,'EXPIRED')
   const deadline=Number(order.deadline)*1000
   check(deadline<=g.end,'GRANT_CHANGED')
   check(await reserve(key,grant,digest,{deadline,evidence,blockTime:+state.block.timestamp*1000,generation:g.generation})===true,'DUPLICATE_OR_UNCERTAIN')
   check(fingerprint(await gate())===fingerprint(g),'GRANT_CHANGED')
   let signature
   try{signature=await wallet.signTypedData(domain,types,value)}catch{throw Error('SIGNING_FAILED')}
   check(fingerprint(await gate())===fingerprint(g)&&clock()<expiry,'GRANT_CHANGED')
   return {role,signature,digest,expiry}
  }
 })
}
async function aggregate({plan:p,services,readState,grant,isolateSurplus=false,save,resume,clock=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
 const started=clock(),samples=resume?.samples||{}
 if(!resume){
  samples.witness=await services.witness.observe()
  await wait(1550)
  await Promise.all(roles.slice(1).map(async k=>{samples[k]=await services[k].observe()}))
 }
 const state=await readState(),block=resume?.block||state.block
 const order=resume?.order||{trader:p.roles.treasury,buy:true,size:'0',maxIn:'0',minOut:'0',nonce:'0',version:String(state.revision),
  sequence:String(BigInt(state.sequence)+1n),height:+block.number-1,anchor:block.parentHash,deadline:Math.floor(clock()/1000)+12}
 const data=derive(p,order,{...state,block},samples,clock())
 if(save)await save(copy({order,block,samples,grant}))
 const replies=await Promise.all(roles.map(k=>services[k].seal({order,block,samples,grant})))
 const signatures=replies.map(({role,digest,signature,expiry},i)=>{
  const x=data.typed[roles[i]]
  check(role===roles[i]&&x.digest===digest&&E.verifyTypedData(x.domain,x.types,x.value,signature)===p.roles[role]&&
   clock()+1500<expiry,'INVALID_OR_EXPIRED_SIGNATURE')
  return signature
 })
 return {method:'recordPilot',isolateSurplus,order,pair:data.pair,prices:data.prices,signatures,expiresAt:Math.min(...replies.map(r=>r.expiry)),
  scope:data.typed.scope,elapsed:clock()-started,writes:0}
}
module.exports={roles,signer,aggregate,derive,allowed,validateSample,copy}
