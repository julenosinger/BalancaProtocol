// The Operator entrypoint is private, takes no external order arguments and
// has no fetch API. A real transport for the dedicated account must be bound.
import {WorkerEntrypoint} from 'cloudflare:workers'
import {Interface} from './operator-ethers232.mjs'
import C from '../chain.cjs'
import F from './finality.cjs'
import P from './private23.cjs'
import S from './state23.cjs'
import Settlement from './settlement235.cjs'
import Margin from '../activation21/margin236.cjs'
import Op from './operator232.cjs'
import {Wallet} from './operator-ethers232.mjs'
import Networks from '../networks.cjs'
const p=S.release
function inputs(env,live){
 const {check}=F
 check(ROLE23==='operator'&&env.ENVIRONMENT===p.network&&env.CHAIN_ID===String(p.chain)&&
  env.V5_PLAN===p.planHash&&env.V5_ROLE==='operator'&&env.DB&&
  Object.keys(env).every(k=>!/(PRIVATE_KEY|PASSWORD|SEED|MNEMONIC)/i.test(k)||k==='OPERATOR_PRIVATE_KEY'),'SCOPE')
 const cap=Number(env.GAS_CEILING),daily=Number(env.MAX_DAILY_WRITES)
 check(Number.isSafeInteger(cap)&&cap>0,'GAS_LIMIT')
 if(live)check(env.AUTOMATION_ENABLED==='true'&&env.DRY_RUN==='false'&&env.AUTO_HEDGE_ENABLED==='true'&&
  Number.isSafeInteger(daily)&&daily>0&&env.V5_EXECUTOR&&env.V5_FINALITY,'DISABLED')
 const wallet=live?new Wallet(env.OPERATOR_PRIVATE_KEY):{address:p.roles.operator}
 check(wallet.address===p.roles.operator,'IDENTITY')
 const read=C.clients(AbortSignal.timeout(12000),undefined,p.network).direct
 const send=async raw=>{
  // This is the only send path. A timeout after the durable reservation
  // leaves the local signed hash as the sole recovery handle.
  const r=await fetch(Networks.profiles[p.network].network.rpcURL,{method:'POST',redirect:'manual',
   signal:AbortSignal.timeout(6500),headers:{'Content-Type':'application/json'},
   body:JSON.stringify({id:1,jsonrpc:'2.0',method:'eth_sendRawTransaction',params:[raw]})})
  check(r.ok&&!r.redirected,'UNKNOWN')
  const b=await r.json();check(b.id===1&&!b.error,'UNKNOWN');return b.result
 }
 return {plan:p,minimumNotional:Margin.minimum,wallet,gasCap:cap,mode:live?'authorized':'dry',db:env.DB,control:P.store(env.DB,p,'operator'),read,
  send,ownRead:()=>S.collect(p,true),readState:async trader=>{
   const s=await S.state(p,undefined,trader)
   if(!s.verified)throw Error('NOT_DEPLOYED')
   const abi=new Interface(['function marginFresh() view returns (bool)','function nativeAligned() view returns (bool)',
    'function marginDeficit() view returns (bool)','function positionAt() view returns (uint256)'])
   await Promise.all(['marginFresh','nativeAligned','marginDeficit','positionAt'].map(async k=>{
    const data=abi.encodeFunctionData(k)
    const result=await read('eth_call',[{to:p.mandate,data},s.block.number])
    s[k]=abi.decodeFunctionResult(k,result)[0]
   }))
   await C.canonical(read,s.block)
   return s
  },exchange:env.V5_EXECUTOR,
  views:h=>env.V5_FINALITY.pair(p.chain,h),dailyLimit:live?daily:1}
}
export class V5Operator extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async preview(){try{return await Op.execute(inputs(this.env,false))}catch{return {phase:'DENIED'}}}
 async recover(){
  try{
   // Recovery is read-only even after expiry or emergency stop. It needs no key.
   const client=C.clients(AbortSignal.timeout(9000),undefined,p.network)
   const args=inputs(this.env,false)
   const result=await Op.recoverPending({...args,exchange:Settlement.observer(p),canonical:async x=>{
    await C.canonical(client.l1,{number:x.height,hash:x.hash,timestamp:'0x'+Math.floor(x.time/1000).toString(16)})
    return true
   }})
   return result
  }catch{return {phase:'VERIFY_FILLS'}}
 }
 async propose(){try{return await Op.execute(inputs(this.env,true))}catch{return {phase:'VERIFY_JOURNAL'}}}
 async settleProposal(){try{return await Op.afterProposal(inputs(this.env,true))}catch{return {phase:'RECOVERY_REQUIRED'}}}
}
