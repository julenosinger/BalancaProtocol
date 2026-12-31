'use strict'
// Optional, private, unsigned read entrypoints for the existing proof roles.
// No listener, signer, DB or open URL argument. Does not replace sample235,
// its signer identity gate, verify235 or the canonical settlement path.
const {build}=require('../../vault/node_modules/esbuild')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {roles}=require('../v5/quorum23.cjs')
const valid=x=>{if(!x)throw Error('BUILD_SCOPE')}
const entry=`
import {WorkerEntrypoint} from 'cloudflare:workers'
import {pipeline} from '../infra2312a/pipeline.mjs'
import S from '../v5/state23.cjs'
import Q from '../v5/quorum23.cjs'
import C from '../chain.cjs'
import O from '../v5/operations232.cjs'
import P from '../v5/private23.cjs'
import M from '../v5/manual234a.cjs'
const plan=S.release,cp=MANUAL234A
const deny=()=>new Response(null,{status:404})
async function run(env,op){
 if(plan.network!==NETWORK||plan.chain!==CHAIN||!Q.roles.includes(ROLE23)||!env.RPC_CAPACITY)throw Error('SCOPE')
 const pipe=pipeline({network:NETWORK,role:ROLE23,capacity:env.RPC_CAPACITY,
   send:(u,o)=>globalThis.fetch(u,o),emit:event=>console.log(JSON.stringify(event))})
 return activeRead.run(pipe.read,async()=>{
  try{
   const value=await op()
   pipe.finish(200,'OK')
   return {role:ROLE23,chain:CHAIN,scope:'UNSIGNED',maySign:false,writes:0,certified:0,value}
  }catch(e){
   pipe.finish(409,e?.message)
   throw Error('UNVERIFIED')
  }
 })
}
export class Observation2312A extends WorkerEntrypoint{
 fetch(){return deny()}
 async observe(){
  return run(this.env,async()=>{
   const {t,c}=await S.collect(plan,true,ROLE23)
   if(!c||c.count!==6||c.key!==NETWORK||c.end!==Math.floor(Date.now()/60000)*60000)
    throw Error('INCOMPLETE_CANDLES')
   return Q.copy({t,c})
  })
 }
 async verify({v,samples,block}){
  if(v?.trader!==plan.roles.treasury||v.purpose!=='SWAP_ATOMIC'||typeof v.buy!=='boolean'||
     v.size!=='500000000000000'||!Q.roles.every(k=>samples?.[k]?.t?.key===NETWORK&&
     samples[k].c?.key===NETWORK&&samples[k].c.count===6&&samples[k].c.end===Math.floor(Date.now()/60000)*60000))
   throw Error('SCOPE')
  return run(this.env,async()=>{
   const g={finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)}
   const canonical=async(b,ss,guard)=>{
    const signal=AbortSignal.timeout(7200)
    return P.anchors({...C.clients(signal,undefined,NETWORK),live235:true,direct:M.direct(plan,true,signal)},plan,b,ss,guard)
   }
   const {d}=await O.verifyLane({p:plan,v,role:ROLE23,readState:trader=>M.state(plan,cp,trader),
      canonical,g,block,samples})
   if(d.maySign!==false||d.writes!==0||!Q.roles.every(k=>samples[k].c.end===Math.floor(Date.now()/60000)*60000))
    throw Error('STALE_BLOCK')
   return {digest:d.typed[ROLE23].digest}
  })
 }
}
export default {fetch:deny}
`
async function compile(network,role){
 valid(['mainnet','testnet'].includes(network)&&roles.includes(role))
 const {actions,rpc,...p}=require('../v5/runtime234.cjs').plans()[network]
 valid(p.chain===(network==='mainnet'?99901:99801))
 const defs={NETWORK:network,CHAIN:p.chain,PUBLIC23:p,ROLE23:role,CONTINUOUS235A:true,
  MANUAL234A:require('../v5/releases234.cjs').pinned(p.chain,{...p,actions}).finalized,READS_ONLY_2312A:true}
 const opts={stdin:{contents:entry,resolveDir:__dirname},platform:'browser',format:'esm',target:'es2022',
  bundle:true,minify:true,write:false,external:['cloudflare:workers','node:async_hooks'],
  alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},
  banner:{js:"import {AsyncLocalStorage} from 'node:async_hooks';const activeRead=new AsyncLocalStorage();const scopedFetch2312a=(...a)=>activeRead.getStore()(...a);"},
  plugins:network==='testnet'?[{name:'post-rotation',setup(b){
    b.onResolve({filter:/^\.\/config\.cjs$/},a=>{
     if(path.basename(a.importer)!=='receipts.cjs')return {path:path.resolve(__dirname,'../controlled/post-config.cjs')}
    })
  }}]:[],define:{...Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,JSON.stringify(v)])),fetch:'scopedFetch2312a'}}
 const out=(await build(opts)).outputFiles[0].text
 valid(out.includes('scopedFetch2312a')&&out.includes('RPC_CAPACITY')&&out.includes('Observation2312A'))
 // The guard contains text rejecting eth_sendRawTransaction on scoped routes.
 valid(!/eth_sign|wallet_send|signTransaction|signMessage|\.signTypedData\(|PRIVATE_KEY|PILOT_GRANT/.test(out))
 return out
}
async function check(){
 for(const network of ['testnet','mainnet'])for(const role of roles){
  const out=await compile(network,role)
  valid(await compile(network,role)===out)
  console.log('READ_LANE',network,role,createHash('sha256').update(out).digest('hex'),'UNSIGNED_ONLY')
 }
}
if(require.main===module)check().catch(()=>{console.error('BUILD_REJECTED');process.exitCode=1})
module.exports={compile}
