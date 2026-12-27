'use strict'
// Pure private RPC protocol. Clients can request a narrowly scoped operation, never calldata.
const E=require('./typed-ethers23.mjs'),{check,hash,fresh}=require('./finality.cjs')
const {roles,copy}=require('./quorum23.cjs'),{candidate}=require('./prepare.cjs')
const {price,assess}=require('./economics232.cjs')
const {profiles}=require('../networks.cjs'),{inspectTape}=require('../activation21/guards.cjs')
const {at}=require('./failure235.cjs')
const {permit,validate}=require('./permit234a.cjs')
const lanes=v=>v.purpose==='SWAP_ATOMIC'?roles:roles.slice(0,2)
const fingerprint=x=>E.id(JSON.stringify(copy(x)))
function intent(v){
 const {purpose,trader,buy,size}=v
 return {purpose,trader,buy,size:String(size),...(v.publicGrant?{publicGrant:v.publicGrant,nonce:v.nonce,sequence:v.sequence,revision:v.revision}:{})}
}
function derive(p,v,state,samples,b,now){
 const swap=v.purpose==='SWAP_ATOMIC'
 check((swap||v.purpose==='RECONCILE_ATOMIC')&&state.verified&&state.planHash===p.planHash&&
  state.marketId===p.genesis.marketId&&state.epoch===state.roleEpoch&&state.paused===false&&
  BigInt(state.nonce)===BigInt(v.nonce)&&BigInt(state.revision)===BigInt(v.revision)&&
  BigInt(state.sequence)+1n===BigInt(v.sequence),'STATE_CHANGED')
 if(v.publicGrant)check(swap&&String(state.roleEpoch)===v.roleEpoch,'SCOPE_CHANGED')
 fresh(b,now)
 const {witness,reconciler,reporter}=samples,second=reconciler.t.external
 for(const k of lanes(v)){
  const t=samples[k].t
  check(t.orders?.all===0,'OPEN_ORDERS')
  check([t.started,t.account?.time,t.external?.time,t.orders?.at].every(n=>Number.isSafeInteger(n)&&n<=now&&now-n<15000),'STALE_READING')
  check(t.account?.user===p.roles.account&&t.external?.account===p.roles.account&&t.orders?.user===p.roles.account&&
   !t.stale&&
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
  height:+b.number-1,anchor:b.parentHash,deadline:v.continuous?+b.timestamp+18:Math.min(+b.timestamp+18,Math.floor(v.end/1000)),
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
// This is also the entire verification path used by the unsigned preflight.
// It has no wallet, database mutation, or ability to issue a signature.
async function verifyLane({p,v,role,readState,canonical,g,block,samples,clock=Date.now}){
 const [s,ok]=await Promise.all([
  at(role,'state',()=>readState(v.trader)),
  at(role,'anchor',()=>canonical(block,samples,g))
 ])
 fresh(s.block,clock())
 check(+s.block.number>=+block.number&&ok,'REORG')
 const d=await at(role,'assembly',()=>derive(p,v,s,samples,block,clock()))
 return {s,d}
}
function roleService({plan:p,role,control,ownRead,readState,canonical,store,wallet,publicDesk,clock=Date.now}){
 let held
 const gate=async req=>{
  const {g,v}=await at(role,'gate',async()=>{
   if(req.publicGrant){
    check(publicDesk,'SCOPE_DENIED')
    const grant=await publicDesk.permit(req)
    grant.g.role=role
    return grant
   }
   if(publicDesk?.continuous)check(req.purpose==='RECONCILE_ATOMIC','SCOPE_DENIED')
   const g=await control()
   return {g,v:validate(p,g,await store.policy(g.grant_id),clock())}
  })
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
   // Pin every peer's original evidence independently of the coordinator.
   // A later L1Read is a veto, never a replacement for that commitment.
   const [{s,d},heldByPeers]=await Promise.all([verifyLane({p,v,role,readState,canonical,g,block,samples,clock}),
    publicDesk?Promise.all(lanes(v).map(k=>store.seen(fingerprint(v),fingerprint(samples[k]),k))):[]])
   check(heldByPeers.every(Boolean),'SUBSTITUTED_SOURCE')
   const x=d.typed[role],deadline=d.order.deadline*1000
   if(held)check(held.permit===fingerprint(v)&&held.evidence===evidence,'SUBSTITUTED_SOURCE')
   else{
    const prior=await store.lookup(scope)
    check((prior?.grant_id===v.grant&&prior.evidence===evidence&&prior.digest===x.digest)||
     await store.seen(fingerprint(v),evidence),'OBSERVE_FIRST')
   }
   const ledger=v.publicGrant?publicDesk:store
   check(await at(role,'lease',()=>ledger.reserve(scope,v.grant,x.digest,{deadline,evidence,generation:v.generation,blockTime:+s.block.timestamp*1000})),'BUSY')
   check(fingerprint((await gate(req)).v)===fingerprint(v)&&clock()+1500<d.until,'GRANT_CHANGED')
   const signature=await at(role,'signature',()=>wallet.signTypedData(x.domain,x.types,x.value))
   check(fingerprint((await gate(req)).v)===fingerprint(v)&&clock()+1000<d.until,'GRANT_CHANGED')
   return {role,digest:x.digest,signature,expiry:d.until}
  }
 })
}
// A journal may retain the unsigned challenge. Only an identical request can
// recover an interrupted signature round, never a partially signed transaction.
async function aggregate({plan:p,permit:v,services,readState,clock=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),resume,save,overlap=false,pipeline2311=false}){
 const req=intent(v),list=lanes(v),samples=resume?.samples||{}
 const state=()=>at('coordinator','state',()=>readState(v.trader))
 // Operator opt-in for fresh swaps only. Never take scheduling hints from an intent.
 const pipeline=pipeline2311===true&&v.purpose==='SWAP_ATOMIC'
 const s=resume?await state():await collectState(list,services,req,samples,wait,state,overlap||pipeline,pipeline)
 const block=resume?.block||s.block,challenge=copy({req,block,samples})
 if(resume)check(fingerprint(challenge)===fingerprint(resume),'CHANGED_ROUND')
 const d=await at('coordinator','assembly',()=>derive(p,v,s,samples,block,clock()))
 if(save)await save(challenge)
 // Drain all lanes before releasing the private sessions. A timed-out
 // peer may have already reserved a digest. Only that round can resume.
 const sealed=await Promise.allSettled(list.map(k=>at(k,'signature',()=>services[k].seal(challenge))))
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
async function collectState(list,services,req,samples,wait,state,overlap=true,pipeline2311=false){
 const work=gather(list,services,req,samples,wait,pipeline2311)
 if(!overlap){await work;return state()}
 // Start the tagged state read alongside the second source. No state is
 // trusted across proposals. Each signer and the coordinator read it again.
 const tagged=pipeline2311===true?Promise.resolve().then(()=>wait(1550)):wait(1550)
 const both=await Promise.allSettled([work,tagged.then(state)])
 if(pipeline2311===true)return require('./source239.cjs').unwrap(both)[1]
 const failed=both.find(x=>x.status==='rejected')
 if(failed)throw failed.reason
 return both[1].value
}
async function gather(list,services,req,samples,wait,pipeline2311=false){
 const read=k=>at(k,'evidence',()=>services[k].observe(req))
 // Start the second independent request in parallel with the tail of the first.
 // Still require a strictly later source timestamp AND HyperEVM block.
 const start=read('witness')
 const stagger=Promise.resolve().then(()=>wait(1550))
 // Overlap independent price reads with the witness. Keep the ordered
 // observation pair intact, including the single conditional read below.
 const pipeline=pipeline2311===true&&req.purpose==='SWAP_ATOMIC'
 const launch=k=>{
  if(pipeline&&(k==='reporter'||k==='verifier')){
   return Promise.resolve().then(()=>wait(k==='reporter'?450:900)).then(()=>read(k))
  }
  return stagger.then(()=>read(k))
 }
 const results=await Promise.allSettled([start,...list.slice(1).map(launch)])
 const [first,...rest]=require('./source239.cjs').unwrap(results)
 samples.witness=first
 list.slice(1).forEach((k,i)=>{samples[k]=rest[i]})
 const second=samples.reconciler.t.external
 if(BigInt(second.height)<=BigInt(first.t.external.height)||Math.floor(second.time/1000)<=Math.floor(first.t.account.time/1000)){
  await wait(1100)
  samples.reconciler=await read('reconciler')
 }
}
module.exports={permit,validate,roleService,aggregate,intent,derive,verifyLane,gather,collectState}
