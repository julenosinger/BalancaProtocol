// Private entrypoints only. Existing read-only deployments do not export these capabilities.
import {WorkerEntrypoint,RpcTarget} from 'cloudflare:workers'
import C from '../chain.cjs'
import P from './private23.cjs'
import S from './state23.cjs'
import O from './operations232.cjs'
import Quorum from './quorum23.cjs'
import Journal from './challenge232.cjs'
import F from './finality.cjs'
import {SigningKey,computeAddress,TypedDataEncoder} from './typed-ethers23.mjs'
import M from './manual234a.cjs'
import Pub from './public235.cjs'
import Continuous from './continuous235a.cjs'
const continuous=typeof CONTINUOUS235A!=='undefined'&&CONTINUOUS235A===true
import Analytics from '../activation21/analytics236.cjs'
import D from './failure235.cjs'
const plan=S.release
const cp=typeof MANUAL234A==='undefined'?null:MANUAL234A
function anchors(block,samples,g){
 const signal=AbortSignal.timeout(7200),io=C.clients(signal,undefined,plan.network)
 return P.anchors({...io,live235:true,direct:M.direct(plan,true,signal)},plan,block,samples,g)
}
const desk=env=>(continuous?Continuous:Pub).desk(env.DB,plan,cp)
function manual(env,role){
 const {store,identity}=M.lane(env,plan,role,cp)
 const state=(trader,publicSwap=false)=>M.state(plan,cp,trader,publicSwap)
 if(role==='coordinator')return {store,state}
 F.check(identity==='MATCH','WRONG_SIGNER')
 const wallet={address:plan.roles[role],signTypedData:(domain,types,value)=>{
  // Only called inside roleService after grant, identity, chain, evidence
  // commitments and the conditional D1 lease have each passed.
  const key=new SigningKey(env[role.toUpperCase()+'_PRIVATE_KEY'])
  F.check(computeAddress(key.publicKey)===plan.roles[role],'WRONG_SIGNER')
  return key.sign(TypedDataEncoder.hash(domain,types,value)).serialized
 }}
 return O.roleService({plan,role,control:store.get,ownRead:()=>S.collect(plan,true,ROLE23),readState:state,store,wallet,
  publicDesk:desk(env),canonical:anchors})
}
function context(env,role){
 const {check}=F
 if(cp){check(role===ROLE23,'WRONG_ROLE');return manual(env,role)}
 check(role===ROLE23&&plan.schema==='balanca.atomic/5'&&env.CHAIN_ID===String(plan.chain)&&env.ENVIRONMENT===plan.network&&
  env.AUTOMATION_ENABLED==='true'&&env.DRY_RUN==='false'&&env.V5_PLAN===plan.planHash&&
  env.V5_ROLE===role&&env.DB,'DISABLED')
 const name=role.toUpperCase()+'_PRIVATE_KEY'
 check(Object.keys(env).every(k=>!/(PRIVATE_KEY|PASSWORD|SEED|MNEMONIC)/i.test(k)||(role!=='coordinator'&&k===name)),'ROLE_ISOLATION')
 const store=P.store(env.DB,plan,role)
 const state=trader=>S.state(plan,undefined,trader)
 if(role==='coordinator')return {store,state}
 const key=new SigningKey(env[name])
 const wallet={address:computeAddress(key.publicKey),signTypedData:(domain,types,value)=>key.sign(TypedDataEncoder.hash(domain,types,value)).serialized}
 return O.roleService({plan,role,control:store.get,ownRead:()=>S.collect(plan,false,ROLE23),readState:state,store,wallet,
  canonical:(block,samples,g)=>P.anchors(C.clients(AbortSignal.timeout(8000),undefined,plan.network),plan,block,samples,g)})
}
class Session extends RpcTarget {
 #service
 constructor(s){super();this.#service=s}
 async observe(req){try{return await this.#service.observe(req)}catch(e){return D.failure(e,ROLE23,'evidence')}}
 async seal(req){try{return await this.#service.seal(req)}catch(e){return D.failure(e,ROLE23,'signature')}}
}
export class V5Operational extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async probe(){
  try{F.check(cp,'DISABLED');return await M.probe(this.env,plan,ROLE23,cp)}catch{return {error:'NOT_READY'}}
 }
 // Read-only preflight. No wallet/lease, signature, arbitrary target or transaction.
 async sample235(){
  try{
   F.check(cp&&M.lane(this.env,plan,ROLE23,cp).identity==='MATCH','WRONG_SIGNER')
   const {t,c}=await S.collect(plan,true,ROLE23)
   return Quorum.copy({t,c})
  }catch(e){return D.failure(e,ROLE23,'evidence')}
 }
 async verify235({v,samples,block}){
  try{
   F.check(cp&&v.trader===plan.roles.treasury&&((v.purpose==='RECONCILE_ATOMIC'&&v.size==='0'&&!v.buy)||(v.purpose==='SWAP_ATOMIC'&&v.size==='500000000000000')),'SCOPE')
   const g={finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)}
   const {d}=await O.verifyLane({p:plan,v,role:ROLE23,readState:trader=>M.state(plan,cp,trader),canonical:anchors,g,block,samples})
   return {digest:d.typed[ROLE23].digest}
  }catch(e){return D.failure(e,ROLE23,'assembly')}
 }
 begin(){
  try{return new Session(context(this.env,ROLE23))}catch{throw Error('SIGNER_DISABLED')}
 }
}
export class V5Coordinator extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async preflight(mode='position'){
  const start=Date.now()
  let phase='gate'
  try{
   F.check(cp&&ROLE23==='coordinator','DENIED')
   const {state,store}=context(this.env,'coordinator')
   await store.status()
   const slot=await this.env.DB.prepare('INSERT INTO v5_probe VALUES(?,?) ON CONFLICT(plan) DO UPDATE SET checked=excluded.checked WHERE checked<?')
    .bind(plan.planHash,start,start-20000).run()
   F.check(slot.meta.changes===1,'BUSY')
   F.check(['position','buy','sell'].includes(mode),'SCOPE')
   const swap=mode!=='position',lanes=swap?Quorum.roles:['witness','reconciler'],samples={},trader=plan.roles.treasury
   const service=k=>this.env['V5_'+k.toUpperCase()]
   const services=Object.fromEntries(lanes.map(k=>[k,{observe:()=>service(k).sample235()}]))
   phase='evidence'
   const s=await O.collectState(lanes,services,{},samples,ms=>new Promise(r=>setTimeout(r,ms)),
    ()=>D.at(ROLE23,'state',()=>state(trader)))
   const collected=Date.now()-start,block=s.block
   phase='state'
   F.check(!s.paused,'MARKET_PAUSED')
   const v={purpose:'RECONCILE_ATOMIC',buy:false,size:'0',maxIn:'0',minOut:'0',trader,revision:String(s.revision),
    sequence:String(s.sequence+1n),nonce:String(s.nonce),end:Date.now()+30000}
   if(swap)Object.assign(v,{purpose:'SWAP_ATOMIC',buy:mode==='buy',size:'500000000000000',minOut:'1',maxIn:String((1n<<128n)-1n)})
   phase='assembly'
   const d=O.derive(plan,v,s,samples,block,Date.now()),prepared=Date.now()-start
   const observed=await Promise.all(lanes.map(k=>D.at(k,'anchor',()=>service(k).verify235({v,samples,block}))))
   F.check(observed.every((x,i)=>x.digest===d.typed[lanes[i]].digest)&&Date.now()+1000<d.until,'EXPIRED')
   return {mode,lanes:lanes.length,input:String(d.quote?.input??0),output:String(d.quote?.output??0),chain:plan.chain,block:block.number,hash:block.hash,collected,prepared,elapsed:Date.now()-start,
    remaining:d.until-Date.now(),witnessHeight:d.pair.firstHeight,reconcilerHeight:d.pair.nextHeight,
    sequence:v.sequence,revision:v.revision,position:d.pair.info.size,infoMargin:d.pair.info.freeMargin,
    readMargin:d.pair.read.freeMargin,sourceChain:d.pair.sourceChain,signatures:0,broadcast:false}
  }catch(e){return {...D.failure(e,ROLE23,phase),elapsed:Date.now()-start}}
 }
 async health(){
  try{F.check(cp&&ROLE23==='coordinator','DENIED')
   const h=await M.health(this.env,plan,cp)
   if(continuous)return {...h,marketPolicy:await desk(this.env).status(),mode:'CONTINUOUS_PUBLIC'}
   return {...h,marketPolicy:await desk(this.env).status().catch(()=>null)}
  }
  catch(e){return {error:M.safe(e)}}
 }
 async check(){
  try{
   F.check(cp&&ROLE23==='coordinator','DENIED')
   const [h,s]=await Promise.all([this.health(),M.state(plan,cp,plan.roles.treasury)])
   return {...h,contract:s.status,paused:s.paused,block:s.block.number,blockHash:s.block.hash,
    revision:String(s.revision),sequence:String(s.sequence),operatorAddress:s.operator,checked:Date.now()}
  }catch(e){return {error:M.safe(e)}}
 }
 async manage(input){
  try{
   F.check(cp&&ROLE23==='coordinator'&&input.chain===plan.chain&&input.planHash===plan.planHash,'WRONG_RELEASE')
   if(['openPublic','closePublic','resumePublic'].includes(input.action)){
    return await desk(this.env).manage(input.action,input.data,async()=>{
     const [h,s]=await Promise.all([M.health(this.env,plan,cp),M.state(plan,cp,plan.roles.treasury)])
     F.check(h.ready,'SIGNER_UNAVAILABLE')
     return s
    })
   }
   if(continuous&&input.action==='permit')F.check(input.data?.request?.purpose==='RECONCILE_ATOMIC','RECONCILE_ONLY')
   return await M.manage(this.env,plan,cp,input,M.state)
  }catch(e){return {error:M.safe(e)}}
 }
 async pausedProof(){
  if(cp)return {error:'PAUSED_PROOF_DENIED'}
  const sessions={}
  try{
   const {store}=context(this.env,'coordinator')
   F.check(this.env.PILOT_MODE==='ONE_PAUSED_PROOF'&&this.env.AUTO_HEDGE_ENABLED==='false'&&this.env.MAX_DAILY_WRITES==='0','MODE')
   const g=await store.get()
   const allowed=x=>x.grant_id===g.grant_id&&x.generation===g.generation&&x.stopped===0&&x.emergency_stop===0&&
    x.begin_ms<=Date.now()&&x.end_ms>Date.now()&&x.end_ms-x.begin_ms<=300000
   F.check(allowed(g),'STOP')
   await Promise.all(Quorum.roles.map(async k=>sessions[k]=await this.env['PILOT_'+k.toUpperCase()].begin()))
   const j=Journal.journal(this.env.DB,plan,{grant:g.grant_id,generation:g.generation,end:g.end_ms})
   const readState=async()=>{
    const [s,current]=await Promise.all([S.state(plan),store.get()])
    F.check(allowed(current),'STOP')
    return {...s,stop:!!current.stopped,breaker:!!current.emergency_stop}
   }
   const resume=await j.resume(await readState())
   const bundle=await Quorum.aggregate({plan,grant:g.grant_id,services:sessions,readState,resume,save:j.save,
    isolateSurplus:this.env.PILOT_SURPLUS==='ISOLATE'})
   F.check(allowed(await store.get())&&bundle.expiresAt>Date.now()+1500,'STOP')
   return Quorum.copy(bundle)
  }catch{return {error:'PAUSED_PROOF_DENIED'}}
  finally{for(const s of Object.values(sessions))s[Symbol.dispose]?.()}
 }
 async analytics(){
  F.check(continuous&&this.env.ENVIRONMENT===plan.network&&+this.env.CHAIN_ID===plan.chain,'WRONG_CHAIN')
  return Analytics.history(this.env.DB,plan)
 }
 async quote(req){
  const started=Date.now(),value=await this.#collect(req)
  if(continuous&&req?.publicGrant&&this.ctx?.waitUntil)
   this.ctx.waitUntil(Analytics.metric(this.env.DB,plan.chain,started,value).catch(()=>{}))
  return value
 }
 async #collect(req){
  try{
   const {store,state}=context(this.env,'coordinator')
   const pub=req.publicGrant,market=pub&&desk(this.env)
   let v,currentState
   F.check(req.chain===plan.chain&&req.planHash===plan.planHash,'SCOPE')
   if(pub){
    F.check(cp&&req.intent.purpose==='SWAP_ATOMIC','SCOPE')
    const a=await market.current()
    F.check(a.grant===pub,'SCOPE_CHANGED')
    currentState=await D.at(ROLE23,'state',()=>state(req.intent.trader,true))
    v=Pub.scope(plan,a,{...req.intent,publicGrant:pub,nonce:String(currentState.nonce),
     revision:String(currentState.revision),sequence:String(currentState.sequence+1n)})
   }else{
    if(continuous)F.check(req.intent.purpose==='RECONCILE_ATOMIC','SCOPE')
    const g=await store.get()
    v=O.validate(plan,g,await store.policy(g.grant_id),Date.now())
    F.check(g.role==='coordinator'&&JSON.stringify(O.intent(v))===JSON.stringify(req.intent)&&v.purpose!=='HEDGE_IOC','SCOPE')
   }
   const services={},list=['witness','reconciler',...(v.purpose==='SWAP_ATOMIC'?['reporter','verifier']:[])]
   try{
    await Promise.all(list.map(async k=>services[k]=await this.env['V5_'+k.toUpperCase()].begin()))
    const journal=Journal.journal(this.env.DB,plan,v)
    currentState??=await D.at(ROLE23,'state',()=>state(v.trader))
    F.check(!currentState.paused,'MARKET_PAUSED')
    let resume=await journal.resume(currentState)
    if(resume){
     const oldest=Math.min(...Object.values(resume.samples).flatMap(({t})=>[t.started,t.external.time,t.account.time]))
     if(Date.now()+5000>=oldest+15000){
      const wait=+resume.block.timestamp*1000+18000-Date.now()+1050
      F.check(wait<15000&&(v.continuous||Date.now()+wait+1500<v.end),'BUSY')
      if(wait>0)await new Promise(r=>setTimeout(r,wait))
      resume=await journal.resume(await state(v.trader))
      F.check(!resume,'BUSY')
     }
    }
    const bundle=await O.aggregate({plan,permit:v,services,readState:state,resume,save:journal.save,overlap:!!cp})
    // Re-read the grant and state after the partial-signature recovery window.
    const [current,end]=await Promise.all([pub?market.current():store.get(),D.at(ROLE23,'state',()=>state(v.trader))])
    F.check(end.verified&&!end.paused&&String(end.revision)===String(v.revision)&&String(end.nonce)===String(v.nonce)&&
     end.sequence+1n===BigInt(v.sequence)&&end.planHash===v.plan&&end.roleEpoch===end.epoch,'STATE_CHANGED')
    if(pub){
     F.check(current.grant===v.publicGrant&&String(end.roleEpoch)===v.roleEpoch&&Date.now()+1000<bundle.expires,'STOPPED')
     return bundle
    }
    const allowed=O.validate(plan,current,await store.policy(current.grant_id),Date.now())
    F.check(current.role==='coordinator'&&JSON.stringify(allowed)===JSON.stringify(v)&&Date.now()+1000<bundle.expires,'STOPPED')
    return bundle
   }finally{for(const s of Object.values(services))s[Symbol.dispose]?.()}
  }catch(e){return D.failure(e,ROLE23,'gate')}
 }
}
