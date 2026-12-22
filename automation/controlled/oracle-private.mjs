// Staged private release. One role, one preinstalled grant, no HTTP actions.
import {WorkerEntrypoint} from 'cloudflare:workers'
import cfg from '../config.cjs'
import chain from '../chain.cjs'
import net from '../networks.cjs'
import fleet from '../fleet.cjs'
import feed from '../live.cjs'
import oracle from '../../market/oracle.cjs'
import executor from './oracle20.cjs'
const role=ORACLE_ROLE,p={...ORACLE_PROFILE,minMargin:BigInt(ORACLE_PROFILE.minMargin)}
const spec=net.profile(p)
export default class extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async update(...args){
  try{
   const env=this.env,grant=JSON.parse(env.ORACLE_GRANT||'null')
   cfg.check(!args.length&&grant&&env.CHAIN_ID===String(p.chain)&&env.AUTOMATION_ENABLED==='true'&&
    env.DRY_RUN==='false'&&env.MAX_DAILY_WRITES==='1'&&env.AUTO_HEDGE_ENABLED==='false','DENIED_TASK')
   const signal=AbortSignal.timeout(19500)
   const call=chain.clients(signal,undefined,spec.network.env).call
   const log=executor.journal(env.DB,p,grant,role)
   const load=async()=>{
    // Separate independent retrieval in each private service, including HyperEVM's canonical header.
    const [g,tape,candles]=await Promise.all([chain.monitorSnapshot(call,p),feed.observe(spec.network.env),feed.candles(spec.network.env)])
    const view=k=>chain.read(call,p.amm,chain.a,k,g.block.number)
    const [ledger,referencePrice,referenceTime,cap,raw]=await Promise.all([fleet.inventory(call,g,p),view('referencePrice'),
     view('referenceTime'),view('maxSize'),call('eth_call',[{to:p.amm,data:chain.a.encodeFunctionData('market')},g.block.number])])
    const size=BigInt(grant.size),m=chain.a.decodeFunctionResult('market',raw)
    cfg.check(size>0n&&size<=cap&&ledger.rows.some(x=>x.available>0n),'BAD_AMOUNT')
    const proposal=oracle.propose(tape,candles,spec,size)
    cfg.check(proposal.ready&&BigInt(proposal.market.time)>m.time&&
     (role==='reporter'||BigInt(proposal.reference.time)>referenceTime),'OBSERVATION_BLOCKED')
    return {g:{...g,referencePrice,referenceTime},proposal}
   }
   return await executor.run({role,p,grant,log,call,load,secret:()=>env[ORACLE_SECRET],
    broadcast:async raw=>{
     const res=await fetch(spec.network.rpcURL,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},
      signal,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_sendRawTransaction',params:[raw]})})
     const row=res.ok?await res.json():null
     if(row?.id===1&&row.jsonrpc==='2.0'&&!row.error)return row.result
    }})
  }catch(e){return {state:'BLOCKED',reason:cfg.reason(e)}}
 }
}
