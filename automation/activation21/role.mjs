// Private, no HTTP or external signing path in the installed release.
import {WorkerEntrypoint} from 'cloudflare:workers'
import chain from '../chain.cjs'
import monitor from './v5-monitor.cjs'
import cfg from '../config.cjs'
import guard from './guards.cjs'
import {computeAddress} from '../identity-ethers.mjs'
import {keccak256} from '../readonly-ethers.mjs'
import {profiles} from '../networks.cjs'
const role=LANE,key=ENVIRONMENT21,p=typeof MONITORED_V5==='undefined'?profiles[key].deployment:MONITORED_V5
export default class extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async inspect(...args){
  const base={role,chain:profiles[key].network.chain,method:typeof MONITORED_V5==='undefined'?guard.lanes[role]:'V5_TYPED_PROOF',writes:0,maySign:false}
  try{
   cfg.check(!args.length,'DENIED_TASK')
   guard.locked(this.env,key,role)
   const db=this.env.DB
   const control=await db.prepare('SELECT stopped,emergency_stop,generation FROM release21 WHERE singleton=1 AND chain=?').bind(base.chain).first()
   cfg.check(control&&control.stopped===1&&control.emergency_stop===0,'EMERGENCY_STOP')
   if(!p)return {...base,state:'NO_VERIFIED_DEPLOYMENT',authorized:null,identity:'UNBOUND'}
   const target=['reporter','verifier'].includes(role)?'amm':'mandate'
   const abi=target==='amm'?chain.a:chain.h
   const snapshot=async call=>{
   const b=await chain.head(call,p)
   const from=p[role],tag=b.number
   const [address,code,nonce,pending,balance,gasPrice]=await Promise.all([
    chain.read(call,p[target],abi,role,tag),call('eth_getCode',[p[target],tag]),
    call('eth_getTransactionCount',[from,tag]),call('eth_getTransactionCount',[from,'pending']),
    call('eth_getBalance',[from,tag]),call('eth_gasPrice',[])])
   cfg.check(keccak256(code)===p.code[target],'BYTECODE_MISMATCH')
   await chain.canonical(call,b)
   return {from,address,b,nonce,pending,balance,gasPrice,tag}
   }
   const {from,address,b,nonce,pending,balance,gasPrice,tag}=typeof MONITORED_V5==='undefined'?
    await snapshot(chain.clients(AbortSignal.timeout(14500),undefined,key).call):
    await monitor.gateway(key)(send=>snapshot(monitor.reader(key,send)))
   const identity=guard.checkIdentity(this.env[ROLE_BINDING],role,p,address,computeAddress)
   const result={...base,identity,expected:from,authorized:from===address,block:b,account:address,
    nonce:String(chain.quantity(nonce)),pendingNonce:String(chain.quantity(pending)),
    gasPrice:String(chain.quantity(gasPrice)),balance:String(chain.quantity(balance))}
   await db.prepare('INSERT OR IGNORE INTO role_observations VALUES(?,?,?,?,?,?,?)')
    .bind(p.chain,role,Number(tag),b.hash,result.nonce,result.pendingNonce,result.balance).run()
   const unresolved=await db.prepare("SELECT tx FROM oracle_attempts WHERE signer=? AND state!='FINALIZED' LIMIT 1").bind(from).first()
   return {...result,state:unresolved?'RECOVERY_REQUIRED':!result.authorized?'ROLE_MISMATCH':
    result.nonce!==result.pendingNonce?'NONCE_BUSY':identity!=='MATCH'?identity:'DRY_RUN'}
  }catch(e){return {...base,state:cfg.reason(e)}}
 }
}
