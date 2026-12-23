'use strict'
// Pure private RPC protocol. Clients can request a narrowly scoped operation, never calldata.
const E=require('./typed-ethers23.mjs'),{check,hash,fresh}=require('./finality.cjs')
const {roles,copy}=require('./quorum23.cjs'),{candidate}=require('./prepare.cjs')
const {price,assess}=require('./economics232.cjs')
const {profiles}=require('../networks.cjs'),{inspectTape}=require('../activation21/guards.cjs')
const issueTypes={Permit:['bytes32 plan','bytes32 grant','uint64 generation','uint64 begin','uint64 end',
 'bytes32 checkpoint','uint64 height','string purpose','address trader','bool buy','uint128 size','uint128 maxIn',
 'uint128 minOut','uint256 nonce','uint256 sequence','uint256 revision'].map(k=>{
  const [type,name]=k.split(' ');return {type,name}
 })}
function permit(p,g,row){
 const domain={name:'Balanca.Operations',version:'5',chainId:p.chain,verifyingContract:p.amm}
 const value={plan:p.planHash,grant:g.grant_id,generation:g.generation,begin:g.begin_ms,end:g.end_ms,
  checkpoint:g.finalized_hash,height:g.finalized_number,purpose:row.purpose,trader:row.trader,buy:!!row.buy,
  size:row.size,maxIn:row.max_in,minOut:row.min_out,nonce:row.nonce,sequence:row.sequence,revision:row.revision}
 return {domain,types:issueTypes,value}
}
function validate(p,g,r,now){
 check(g&&r&&g.chain===p.chain&&g.plan===p.planHash&&g.stopped===0&&g.emergency_stop===0&&hash(g.grant_id)&&
  g.generation>0&&hash(g.finalized_hash)&&Number.isSafeInteger(g.begin_ms)&&Number.isSafeInteger(g.end_ms)&&
  now>=g.begin_ms&&now<g.end_ms&&g.end_ms-g.begin_ms<=300000,'STOP_OR_EXPIRED')
 const {domain,types,value:v}=permit(p,g,r)
 check(E.verifyTypedData(domain,types,v,r.signature)===p.roles.treasury,'TREASURY_REQUIRED')
 check(E.getAddress(v.trader)===v.trader&&v.trader!==E.ZeroAddress&&typeof r.buy==='number'&&[0,1].includes(r.buy),'TRADER')
 const n=BigInt(v.size)
 if(v.purpose==='SWAP_ATOMIC')check(n>0n&&n<=BigInt(p.limits.maxSize)&&BigInt(v.maxIn)>0n&&BigInt(v.minOut)>0n,'SIZE_LIMIT')
 else if(v.purpose==='RECONCILE_ATOMIC')check(!v.buy&&n===0n&&BigInt(v.maxIn)===0n&&BigInt(v.minOut)===0n,'RECONCILE_ONLY')
 else check(v.purpose==='HEDGE_IOC'&&v.trader===p.roles.operator&&n>0n&&BigInt(v.maxIn)>0n&&BigInt(v.minOut)>0n,'HEDGE_ONLY')
 return v
}
const lanes=v=>v.purpose==='SWAP_ATOMIC'?roles:roles.slice(0,2)
const fingerprint=x=>E.id(JSON.stringify(copy(x)))
function intent(v){
 const {purpose,trader,buy,size}=v
 return {purpose,trader,buy,size:String(size)}
}
function derive(p,v,state,samples,b,now){
 const swap=v.purpose==='SWAP_ATOMIC'
 check((swap||v.purpose==='RECONCILE_ATOMIC')&&state.verified&&state.planHash===p.planHash&&
  state.marketId===p.genesis.marketId&&state.epoch===state.roleEpoch&&state.paused===false&&
  BigInt(state.nonce)===BigInt(v.nonce)&&BigInt(state.revision)===BigInt(v.revision)&&
  BigInt(state.sequence)+1n===BigInt(v.sequence),'STATE_CHANGED')
 fresh(b,now)
 const {witness,reconciler,reporter}=samples,second=reconciler.t.external
 for(const k of lanes(v)){
  const t=samples[k].t
  check(t.account?.user===p.roles.account&&t.external?.account===p.roles.account&&t.orders?.user===p.roles.account&&
   t.orders.all===0&&!t.stale&&[t.started,t.account.time,t.external.time,t.orders.at].every(n=>Number.isSafeInteger(n)&&n<=now&&now-n<15000)&&
   [t.account,t.external].every(x=>BigInt(x.position)===BigInt(second.position)),'ACCOUNT_CHANGED')
  check(t.key===p.network&&t.index===p.source.asset&&t.chain===p.chain&&t.external.chain===p.source.chain&&
   t.external.index===p.source.asset&&t.coin==='HYPE'&&hash(t.external.hash),'WRONG_OBSERVATION')
  if(swap){
   // Each role validates its own order book and volatility as well as the
   // proposed market. Never accept an absent local book from a price signer.
   const own=require('../../market/oracle.cjs').propose(t,samples[k].c,profiles[p.network],BigInt(v.size),null,now)
   check(own.ready,own.issues[0])
   const x=inspectTape(t,profiles[p.network],now)
   check(x.validSpread&&x.agree,'PRICE_DIVERGENCE')
   for(const attr of ['oracle','mark']){
    const a=BigInt(t.context[attr]),d=BigInt(second[attr])
    check((a>d?a-d:d-a)*100n<=d,'PRICE_DISAGREEMENT')
   }
  }
 }
 const tape={...(swap?reporter:reconciler).t,external:second}
 const o={trader:v.trader,buy:v.buy,size:v.size,nonce:v.nonce,sequence:v.sequence,version:v.revision,
  height:+b.number-1,anchor:b.parentHash,deadline:Math.min(+b.timestamp+18,Math.floor(v.end/1000)),
  maxIn:v.maxIn,minOut:v.minOut}
 const build=()=>candidate(p,o,{...state,block:b,stop:false,breaker:false},witness.t,tape,reporter?.c,now)
 let prepared=build(),quote=null
 if(swap){
  quote=price(state,v.buy,v.size,prepared.prices.feed)
  check(quote.input<=BigInt(v.maxIn)&&quote.output>=BigInt(v.minOut),'TREASURY_BOUNDS')
  o.maxIn=String(quote.input);o.minOut=String(quote.output)
  prepared=build()
  assess(state,o,prepared.pair,prepared.prices)
 }
 const until=Math.min(o.deadline*1000,...lanes(v).flatMap(k=>{
  const t=samples[k].t
  return [t.started,t.account.time,t.external.time,t.orders.at,...(swap?[t.book.time]:[])].map(x=>x+15000)
 }),Number(prepared.pair.info.observedAt)*1000+15000)
 check(Number.isSafeInteger(until)&&now+1800<until,'EXPIRED')
 return {...prepared,order:o,quote,until}
}
function roleService({plan:p,role,control,ownRead,readState,canonical,store,wallet,clock=Date.now}){
 let held
 const gate=async req=>{
  const g=await control(),v=validate(p,g,await store.policy(g.grant_id),clock())
  check(g.role===role&&lanes(v).includes(role)&&v.purpose!=='HEDGE_IOC'&&wallet.address===p.roles[role]&&
   fingerprint(intent(v))===fingerprint(req),'SCOPE_DENIED')
  return {g,v}
 }
 return Object.freeze({
  async observe(req){
   const {v}=await gate(req),{t,c}=await ownRead()
   const sample=copy({t,c})
   held={permit:fingerprint(v),evidence:fingerprint(sample)}
   await store.record(held.permit,held.evidence)
   return sample
  },
  async seal(request){
   const {req,block,samples}=copy(request),{g,v}=await gate(req)
   const evidence=fingerprint(samples[role]),scope=[p.chain,p.planHash,role,v.trader,v.nonce,v.sequence].join('/')
   const s=await readState(v.trader)
   fresh(s.block,clock())
   check(+s.block.number>=+block.number&&await canonical(block,samples,g),'REORG')
   const d=derive(p,v,s,samples,block,clock()),x=d.typed[role],deadline=d.order.deadline*1000
   if(held)check(held.permit===fingerprint(v)&&held.evidence===evidence,'SUBSTITUTED_SOURCE')
   else{
    const prior=await store.lookup(scope)
    check((prior?.grant_id===v.grant&&prior.evidence===evidence&&prior.digest===x.digest)||
     await store.seen(fingerprint(v),evidence),'OBSERVE_FIRST')
   }
   check(await store.reserve(scope,v.grant,x.digest,{deadline,evidence,generation:v.generation,blockTime:+s.block.timestamp*1000}),'BUSY')
   check(fingerprint((await gate(req)).v)===fingerprint(v)&&clock()+1500<d.until,'GRANT_CHANGED')
   const signature=await wallet.signTypedData(x.domain,x.types,x.value)
   check(fingerprint((await gate(req)).v)===fingerprint(v)&&clock()+1000<d.until,'GRANT_CHANGED')
   return {role,digest:x.digest,signature,expiry:d.until}
  }
 })
}
// A journal may retain the unsigned challenge. Only an identical request can
// recover an interrupted signature round, never a partially signed transaction.
async function aggregate({plan:p,permit:v,services,readState,clock=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),resume,save}){
 const req=intent(v),list=lanes(v),samples=resume?.samples||{}
 if(!resume){
  samples.witness=await services.witness.observe(req)
  await wait(1550)
  await Promise.all(list.slice(1).map(async k=>{samples[k]=await services[k].observe(req)}))
 }
 const s=await readState(v.trader),block=resume?.block||s.block,challenge=copy({req,block,samples})
 if(resume)check(fingerprint(challenge)===fingerprint(resume),'CHANGED_ROUND')
 const d=derive(p,v,s,samples,block,clock())
 if(save)await save(challenge)
 // Drain all lanes before releasing the private sessions. A timed-out
 // peer may have already reserved a digest. Only that round can resume.
 const sealed=await Promise.allSettled(list.map(async k=>services[k].seal(challenge)))
 const failed=sealed.find(x=>x.status==='rejected')
 if(failed)throw failed.reason
 const results=sealed.map(x=>x.value)
 const signatures=results.map(({role,digest,signature,expiry},i)=>{
  const x=d.typed[list[i]]
  check(role===list[i]&&x.digest===digest&&E.verifyTypedData(x.domain,x.types,x.value,signature)===p.roles[role]&&
   clock()+1000<expiry&&expiry===d.until,'INVALID_PROOF')
  return signature
 })
 return copy({method:v.purpose==='SWAP_ATOMIC'?'swapAtomic':'reconcileAtomic',chain:p.chain,planHash:p.planHash,
  order:d.order,pair:d.pair,prices:d.prices,signatures,expires:d.until,block,writes:0})
}
module.exports={permit,validate,roleService,aggregate,intent,derive}
