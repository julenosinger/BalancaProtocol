'use strict'
// Optional, private, unsigned read entrypoints for the existing proof roles.
// No listener, signer, DB or open URL argument. Does not replace sample235,
// its signer identity gate, verify235 or the canonical settlement path.
const {build}=require('../../vault/node_modules/esbuild')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {roles}=require('../v5/quorum23.cjs')
const valid=x=>{if(!x)throw Error('BUILD_SCOPE')}
// The original CJS files also export signing and DB code. A named import
// cannot tree-shake those exports. Select only sealed, unmodified read functions.
const pins={
 "guards.cjs":"8636ae0e9408a6fb946668d10baee539632d06f25cc5e472c1bd717214e581cf",
 "private23.cjs": "f0614a460712939eb5c5fa48980e0dc78b7dcbcc1531d4d9a4052ce50c7b731d",
 "operations232.cjs": "8e38cd80f39a834e13a63fe9cd9b7781f2a96a3a65bc6ba147cc1e82da0b4d79",
 "manual234a.cjs": "955f849f64035e9fd4d77329114a174a38251e4f427e8252011d0f79d367084d",
 "quorum23.cjs": "9a785c51c2f685c74b210ac746cce549c64b6a3be93590b9ee1c1081a70ecab9"
}
function subset(name,src){
 valid(createHash('sha256').update(src).digest('hex')===pins[name])
 const between=(a,b)=>{
  valid(src.split(a).length===2&&src.split(b).length===2&&src.indexOf(a)<src.indexOf(b))
  return src.slice(src.indexOf(a),src.indexOf(b))
 }
 switch(name){
  case 'guards.cjs':
   return between("const {check}","const lanes=Object.freeze")+between("function inspectTape(","function checkIdentity(")+"\nmodule.exports={inspectTape}"
  case 'private23.cjs':
   return between("const {pricesForIndex}","const {SigningKey,")+between("async function anchors(","function privateRole(")+"\nmodule.exports={anchors}"
  case 'manual234a.cjs':
   return between("const {check,hash,fresh}","const {access}")+between("const S=require(","const all=roles(")+
     between("function direct(","async function manage(")+"\nmodule.exports={direct,state}"
  case 'operations232.cjs':
   return between("const E=require(","const {permit,validate}")+between("const lanes=v=>","function roleService(")+"\nmodule.exports={verifyLane}"
  case 'quorum23.cjs':
   return between("const roles=[","const fingerprint=")+"\nmodule.exports={roles,copy}"
  default:throw Error('UNKNOWN_INPUT')
 }
}
const subsetPlugin={name:'only-read-paths',setup(b){
 b.onLoad({filter:/[\\/]activation21[\\/]guards\.cjs$/},({path:file})=>{
  valid(file===path.resolve(__dirname,'../activation21/guards.cjs'))
  return {loader:'js',contents:subset('guards.cjs',require('node:fs').readFileSync(file,'utf8'))}
 })
 b.onLoad({filter:/[\\/]v5[\\/](private23|manual234a|operations232|quorum23)\.cjs$/},({path:file})=>{
  valid(path.dirname(file)===path.resolve(__dirname,'../v5'))
  return {loader:'js',contents:subset(path.basename(file),require('node:fs').readFileSync(file,'utf8'))}
 })
}}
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
 if(plan.network!==NETWORK||plan.chain!==CHAIN||!Q.roles.includes(ROLE23)||!env.RPC_CAPACITY||Object.keys(env).some(k=>k!=='RPC_CAPACITY'))throw Error('SCOPE')
 const pipe=pipeline({network:NETWORK,role:ROLE23,capacity:env.RPC_CAPACITY,
   send:(u,o)=>globalThis.fetch(u,o),emit:event=>console.log(JSON.stringify(event))})
 return activeRead.run(pipe.read,async()=>{
  try{
   const value=await op()
   pipe.finish(200,'OK')
   return {role:ROLE23,chain:CHAIN,scope:'UNSIGNED',maySign:false,writes:0,certified:0,value}
  }catch(e){
   pipe.finish(409,e?.message)
   throw Error(["SOURCE_IDENTITY","WRONG_CHAIN","REORG","INVALID_CONTEXT","INVALID_PRICE","UNVERIFIED_ACCOUNT","STALE_ACCOUNT","STALE_SOURCE","BYTECODE_MISMATCH","HYPER_RPC_UNAVAILABLE","CONTEXT_UNAVAILABLE","ORDERS_UNAVAILABLE","ACCOUNT_UNAVAILABLE","TIMEOUT","RPC_THROTTLED","BOOK","SPREAD","MARK_DISAGREEMENT","BAD_UNITS","SOURCE","IDENTITY","STALE","ACCOUNT","BAND","UNVERIFIED"].includes(e?.message)?e.message:'UNVERIFIED')
  }
 })
}
export class Observation2312A extends WorkerEntrypoint{
 fetch(){return deny()}
 async point(){
  if(NETWORK!=='testnet'||CHAIN!==99801)throw Error('SCOPE')
  return run(this.env,async()=>{
   const L=require('../live.cjs'),H=require('../v5/hyper235.cjs')
   const spec=require('../networks.cjs').profiles.testnet
   const t=await L.observe(NETWORK,fetch,(_,signal)=>H.snapshot(C.clients(signal,undefined,NETWORK).l1,plan),plan,{atomic:true})
   const issue=require('../v5/source239.cjs').sourceIssue(t,spec,plan.roles.account)
   if(issue)throw Error(issue)
   if(!t.book||t.errors.book)throw Error('BOOK')
   if(t.stale||Object.keys(t.errors).length)throw Error('SOURCE')
   const guard=require('../activation21/guards.cjs').inspectTape(t,spec)
   if(!guard.agree)throw Error('MARK_DISAGREEMENT')
   if(!guard.validSpread)throw Error('SPREAD')
   return Q.copy({t,kind:'INDEX_POINT',executable:false})
  })
 }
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
 opts.plugins.push(subsetPlugin)
 const out=(await build(opts)).outputFiles[0].text
 valid(out.includes('scopedFetch2312a')&&out.includes('RPC_CAPACITY')&&out.includes('Observation2312A'))
 // The guard contains text rejecting eth_sendRawTransaction on scoped routes.
 // The literal in config.validate is a prohibition, not a credential lookup.
 const scanned=out.replaceAll('/PRIVATE_KEY|MNEMONIC|SEED|SECRET|PASSWORD|TOKEN/i','')
 for(const [i,re] of [/eth_sign/,/wallet_send/,/signTransaction/,/signMessage/,/\.signTypedData\(/,/PRIVATE_KEY/,/PILOT_GRANT/].entries()){
  if(re.test(scanned))throw Error('FORBIDDEN_'+i)
 }
 return out
}
async function check(){
 for(const network of ['testnet','mainnet'])for(const role of roles){
  const out=await compile(network,role)
  valid(await compile(network,role)===out)
  console.log('READ_LANE',network,role,createHash('sha256').update(out).digest('hex'),'UNSIGNED_ONLY')
 }
}
if(require.main===module)check().catch(e=>{console.error('BUILD_REJECTED',/^FORBIDDEN_\d$/.test(e.message)?e.message:'SCOPE');process.exitCode=1})
module.exports={compile}
