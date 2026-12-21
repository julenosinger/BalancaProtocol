// Separate release only. This entry point is never bundled into the read-only monitor.
import {WorkerEntrypoint} from 'cloudflare:workers'
import cfg from '../config.cjs'
import chain from '../chain.cjs'
import identity from '../key-preflight.cjs'
import policy from '../policy.cjs'
import nets from '../networks.cjs'
import gate from './activation.cjs'
import bridge from './bridge.cjs'
import once from './one-cycle.cjs'
import {Transaction} from '../../vault/node_modules/ethers/lib.esm/index.js'
const p=cfg.postRotation,a=Object.freeze({...PAIR,limits:Object.freeze({...PAIR.limits})})
import prices from './prices.cjs'
import positions from '../../vault/positions.cjs'
async function importNative(own,p){
 const sample=await positions.native(nets.profile(p).network,own.l1,p.account)
 return {sample,quotes:await bridge.quotes(own,sample,p)}
}
const role=ROLE
const net=nets.profile(p).network
export default class extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async perform(readPort,...extra){
  try{
   cfg.check(!extra.length&&typeof readPort?.batch==='function','DENIED_TASK')
   const key=gate.environment(this.env,p,a,role)
   const db=this.env.DB
   await gate.control(db,a)
   const prior=await gate.entry(db,a,role)
   cfg.check(!prior,'SLOT_SPENT')
   const witness=role==='reconciler'?await gate.entry(db,a,'witness'):null
   if(role==='reconciler')cfg.check(witness?.state==='FINALIZED'&&witness.grant===a.id,'NO_SESSION_WITNESS')
   const signal=AbortSignal.timeout(65000)
   const own=chain.clients(signal,undefined,net.env)
   const live=await chain.snapshot(own.call,p)
   identity.checkIdentity(role,this.env[key],live,p)
   const io=bridge.ports(readPort,p,signal),managed=io.call
   // The receipt and transaction are fetched directly. Contract reads are separately anchored.
   io.call=(m,args=[])=>['eth_getTransactionReceipt','eth_getTransactionByHash'].includes(m)?
    own.direct(m,args):managed(m,args)
   const map=new Map()
   let quoteTime
   const step=once.privateRole(role,a,p,{
    kv:{get:k=>map.get(k),put:(k,v)=>map.set(k,v)},rpcSeconds:10,
    checkpoint:r=>gate.checkpoint(db,a,r),control:async()=>{const c=await gate.control(db,a);if(quoteTime)cfg.check(positions.fresh(quoteTime),'STALE_OBSERVATION');return c},witnessProof:async()=>witness,
    reads:()=>io,privateValue:()=>this.env[key],
    sources:async(io,g)=>{
     cfg.check(chain.fingerprint(g)===chain.fingerprint(live),'STATE_CHANGED')
     const [sample,independent,context]=await Promise.all([policy.sources(io,p),
      importNative(own,p),prices.context(p,signal)])
     cfg.check(independent.sample.position===sample.native.position,'DIVERGENT_POSITION')
     cfg.check(independent.sample.free===sample.native.free,'DIVERGENT_MARGIN')
     prices.agree(context,independent.quotes)
     quoteTime=Math.min(context.started,independent.sample.time)
     return {...sample,context}
    },
    async independent(g,tx,sim,native){
     const [raw,nonce,id]=await Promise.all([own.direct('eth_call',[tx,g.block.number]),
      own.direct('eth_getTransactionCount',[p[role],'pending']),own.l1('eth_chainId'),
      chain.canonical(own.call,g.block),chain.canonical(own.l1,{number:native.height,hash:native.hash,
       timestamp:'0x'+Math.floor(native.time/1000).toString(16)})])
     cfg.check(raw==='0x'&&chain.quantity(nonce)===sim.nonce&&chain.quantity(id)===BigInt(p.hyper),'STATE_CHANGED')
    },
    async submit(raw){
     cfg.check(positions.fresh(quoteTime),'STALE_OBSERVATION')
     const t=Transaction.from(raw)
     cfg.check(t.from===p[role]&&t.to===p.mandate&&t.chainId===BigInt(p.chain)&&t.value===0n&&
      t.data.startsWith(policy.selectors[role])&&t.gasLimit<=p.gasCeiling&&t.gasPrice<=BigInt(a.maxPrice)&&
      t.gasPrice*t.gasLimit<=BigInt(a.limits[role]),'INVALID_INTENT')
     const res=await fetch(net.rpcURL,{method:'POST',headers:{'Content-Type':'application/json'},redirect:'manual',
      signal:AbortSignal.timeout(7500),body:JSON.stringify({id:1,jsonrpc:'2.0',method:'eth_sendRawTransaction',params:[raw]})})
     const reply=res.ok?await res.json():null
     cfg.check(reply?.jsonrpc==='2.0'&&reply.id===1&&!reply.error&&reply.result===t.hash,'UNCERTAIN')
     return t.hash
    }
   })
   return await step(witness?.tx)
  }catch(e){return {state:'BLOCKED',reason:cfg.reason(e)}}
 }
}
