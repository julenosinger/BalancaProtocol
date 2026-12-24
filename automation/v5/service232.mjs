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
const plan=S.release
const cp=typeof MANUAL234A==='undefined'?null:MANUAL234A
function manual(env,role){
 const {store,identity}=M.lane(env,plan,role,cp)
 const state=trader=>M.state(plan,cp,trader)
 if(role==='coordinator')return {store,state}
 F.check(identity==='MATCH','WRONG_SIGNER')
 const wallet={address:plan.roles[role],signTypedData:(domain,types,value)=>{
  // Only called inside roleService after grant, identity, chain, evidence
  // commitments and the conditional D1 lease have each passed.
  const key=new SigningKey(env[role.toUpperCase()+'_PRIVATE_KEY'])
  F.check(computeAddress(key.publicKey)===plan.roles[role],'WRONG_SIGNER')
  return key.sign(TypedDataEncoder.hash(domain,types,value)).serialized
 }}
 return O.roleService({plan,role,control:store.get,ownRead:()=>S.collect(plan),readState:state,store,wallet,
  canonical:(block,samples,g)=>{
   const signal=AbortSignal.timeout(7200),io=C.clients(signal,undefined,plan.network)
   return P.anchors({...io,direct:M.direct(plan,true,signal)},plan,block,samples,g)
  }})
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
 return O.roleService({plan,role,control:store.get,ownRead:()=>S.collect(plan),readState:state,store,wallet,
  canonical:(block,samples,g)=>P.anchors(C.clients(AbortSignal.timeout(8000),undefined,plan.network),plan,block,samples,g)})
}
class Session extends RpcTarget {
 #service
 constructor(s){super();this.#service=s}
 async observe(req){try{return await this.#service.observe(req)}catch{throw Error('OBSERVATION_DENIED')}}
 async seal(req){try{return await this.#service.seal(req)}catch{throw Error('PROOF_DENIED')}}
}
export class V5Operational extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async probe(){
  try{F.check(cp,'DISABLED');return await M.probe(this.env,plan,ROLE23,cp)}catch{return {error:'NOT_READY'}}
 }
 begin(){
  try{return new Session(context(this.env,ROLE23))}catch{throw Error('SIGNER_DISABLED')}
 }
}
export class V5Coordinator extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async health(){
  try{F.check(cp&&ROLE23==='coordinator','DENIED');return await M.health(this.env,plan,cp)}
  catch(e){return {error:M.safe(e)}}
 }
 async check(){
  try{
   F.check(cp&&ROLE23==='coordinator','DENIED')
   const [h,s]=await Promise.all([M.health(this.env,plan,cp),M.state(plan,cp,plan.roles.treasury)])
   return {...h,contract:s.status,paused:s.paused,block:s.block.number,blockHash:s.block.hash,
    revision:String(s.revision),sequence:String(s.sequence),operatorAddress:s.operator,checked:Date.now()}
  }catch(e){return {error:M.safe(e)}}
 }
 async manage(input){
  try{
   F.check(cp&&ROLE23==='coordinator'&&input.chain===plan.chain&&input.planHash===plan.planHash,'WRONG_RELEASE')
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
 async quote(req){
  try{
   const {store,state}=context(this.env,'coordinator')
   // Verify the Treasury-scoped permit before opening sessions or querying price feeds.
   const g=await store.get(),v=O.validate(plan,g,await store.policy(g.grant_id),Date.now())
   const match=()=>req.chain===plan.chain&&req.planHash===plan.planHash&&JSON.stringify(O.intent(v))===JSON.stringify(req.intent)
   F.check(g.role==='coordinator'&&match()&&v.purpose!=='HEDGE_IOC','SCOPE')
   const services={},list=['witness','reconciler',...(v.purpose==='SWAP_ATOMIC'?['reporter','verifier']:[])]
   try{
    await Promise.all(list.map(async k=>services[k]=await this.env['V5_'+k.toUpperCase()].begin()))
    const journal=Journal.journal(this.env.DB,plan,v)
    const currentState=await state(v.trader)
    F.check(!currentState.paused,'MARKET_PAUSED')
    const resume=await journal.resume(currentState)
    const bundle=await O.aggregate({plan,permit:v,services,readState:state,resume,save:journal.save})
    // Re-read the grant and state after the partial-signature recovery window.
    const [current,end]=await Promise.all([store.get(),state(v.trader)])
    F.check(end.verified&&!end.paused&&String(end.revision)===String(v.revision)&&String(end.nonce)===String(v.nonce)&&
     end.sequence+1n===BigInt(v.sequence)&&end.planHash===v.plan&&end.roleEpoch===end.epoch,'STATE_CHANGED')
    const allowed=O.validate(plan,current,await store.policy(current.grant_id),Date.now())
    F.check(current.role==='coordinator'&&JSON.stringify(allowed)===JSON.stringify(v)&&Date.now()+1000<bundle.expires,'STOPPED')
    return bundle
   }finally{for(const s of Object.values(services))s[Symbol.dispose]?.()}
  }catch(e){return {error:['OWNER_AUTHORIZATION_REQUIRED','EMERGENCY_STOP','SCOPE_CHANGED','MARKET_PAUSED','STOP_OR_EXPIRED','INVENTORY','GROSS_LIMIT','REDUCTION_ONLY','RESIDUAL_LIMIT','STATE_CHANGED','EXPIRED','STOPPED','PRICE_DIVERGENCE','INSUFFICIENT_MARGIN','LIQUIDITY','DAILY_VOLUME','SCOPE','MISSING_GRANT','UNORDERED','SUBSTITUTED_SOURCE','STALE_SOURCE','ACCOUNT_CHANGED','RISK_EDGE','PRICE_DISAGREEMENT','REORG','TREASURY_BOUNDS','SIGNER_DISABLED'].includes(e.message)?e.message:'PROOF_UNAVAILABLE'}}
 }
}
