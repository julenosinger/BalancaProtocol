'use strict'
// CI-only integration of PUBLIC read functions. Never a replacement for the
// sealed A7 modules or the identity / health check in V5Coordinator.check.
const {build}=require('../../vault/node_modules/esbuild')
const {readFileSync}=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {profile,check}=require('./audit/seal.cjs')
const {isDeepStrictEqual:same}=require('node:util')
const {plans}=require('../v5/runtime234.cjs')
const {pinned}=require('../v5/releases234.cjs')
const all=plans()
function route(i){
 const p=profile(i)
 const network=p.chain===99901?'mainnet':'testnet'
 const lane=i>=6?p.role:i===1?'executor':[0,3].includes(i)?'public':'coordinator'
 return {id:i+1,network,lane,...p}
}
function selection(file){
 const name=path.basename(file),s=readFileSync(file,'utf8')
 function span(a,b){
  check(s.split(a).length===2&&s.split(b).length===2&&s.indexOf(a)<s.indexOf(b),'BUILD_DRIFT')
  return s.slice(s.indexOf(a),s.indexOf(b))
 }
 if(name==='manual234a.cjs'){
  check(file===require.resolve('../v5/manual234a.cjs')&&
   createHash('sha256').update(s).digest('hex')==='955f849f64035e9fd4d77329114a174a38251e4f427e8252011d0f79d367084d','BUILD_DRIFT')
  return span('const {check,hash,fresh}','const {access}')+span('const S=require(','const all=roles(')+
   span('function direct(','async function manage(')+'\nmodule.exports={state}'
 }
 if(name==='guards.cjs'){
  check(file===require.resolve('../activation21/guards.cjs')&&
   createHash('sha256').update(s).digest('hex')==='8636ae0e9408a6fb946668d10baee539632d06f25cc5e472c1bd717214e581cf','BUILD_DRIFT')
  return span('const {check}','const lanes=Object.freeze')+span('function inspectTape(','function checkIdentity(')+'\nmodule.exports={inspectTape}'
 }
 // Restrict the market observer to the reviewed tape function. Exclude
 // inspections and identity logic. Git blob ID checks source membership.
 check(name==='collect.cjs'&&file===require.resolve('../activation21/collect.cjs')&&
  createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex')==='3d3af180d768b899d4bc6c1a0ae9b03d523789f2','BUILD_DRIFT')
 return span('const {profiles}', 'async function headers(')+'\nmodule.exports={tape}'
}
const code={
 live:"const L=require('../live.cjs');const tape=await L.observe(NETWORK,fetch,L.external,INDEX===0?p:undefined);if(!tape.book||!tape.context||!tape.external||Object.keys(tape.errors).length)throw Error('SOURCE');return {tape}",
 market:"const market=await require('../activation21/collect.cjs').tape(NETWORK);if(market.error||!market.sample?.ready||!market.prices?.agree||!market.prices.validSpread||Object.keys(market.errors).length)throw Error('SOURCE');return {market}",
 state:"const s=await require('../v5/manual234a.cjs').state(p,CHECKPOINT,p.roles.treasury);if(!s.verified||s.status!=='VERIFIED_V5'||s.planHash!==p.planHash)throw Error('ANCHOR');return {contract:s.status,paused:s.paused,block:s.block.number,blockHash:s.block.hash,revision:String(s.revision),sequence:String(s.sequence),operatorAddress:s.operator,position:String(s.position),inventory:String(s.economicExposure),maxResidual:String(s.maxResidual),minMargin:String(s.minMargin),marketId:s.marketId,signerHealth:'UNTESTED'}"
}
async function compile(i){
 const {network,lane,chain}=route(i)
 if(i>=6)return require('./read-lanes.cjs').compile(network,lane)
 check([0,2,3,4,5].includes(i),'READER')
 const {actions,rpc,...p}=all[network]
 const defs={PUBLIC23:p,CHECKPOINT:pinned(chain,{...p,actions}).finalized,INDEX:i,NETWORK:network,
  MONITORED_V5:true,READS_ONLY_2312A:true,LANE:lane}
 const select={name:'unsigned-only',setup(b){
  b.onLoad({filter:/[\\/]v5[\\/]manual234a\.cjs$|[\\/]activation21[\\/](guards|collect)\.cjs$/},
   ({path:file})=>({loader:'js',contents:selection(file)}))
  if(network==='testnet')b.onResolve({filter:/^\.\/config\.cjs$/},a=>{
    if(path.basename(a.importer)!=='receipts.cjs')return {path:require.resolve('../controlled/post-config.cjs')}
  })
 }}
 const body=code[i===4?'market':[0,3].includes(i)?'live':'state']
 const src=[
 "import {pipeline} from '../infra2312a/pipeline.mjs'",
 "import {WorkerEntrypoint} from 'cloudflare:workers'",
 "const deny=()=>new Response(null,{status:404})",
 "const p=PUBLIC23",
 "async function read(){"+body+"}",
 "export class Review2312A extends WorkerEntrypoint {",
 " fetch(){return deny()}",
 " async inspect(...args){",
 "  if(args.length||!this.env.RPC_CAPACITY||Object.keys(this.env).length!==1||p.network!==NETWORK)throw Error('SCOPE')",
 "  const gate=pipeline({network:NETWORK,role:LANE,capacity:this.env.RPC_CAPACITY,send:(...a)=>globalThis.fetch(...a)})",
 "  return active.run(gate.read,async()=>{",
 "   try{const value=await read();gate.finish(200,'OK');return {scope:'UNSIGNED',chain:p.chain,id:INDEX+1,maySign:false,writes:0,certified:0,executable:false,value}}",
 "   catch(e){gate.finish(409,e.message);return {error:['STALE_BLOCK','GENESIS_REORG','ARBSYS_FORK','BYTECODE_MISMATCH','LIMIT_CHANGED','SOURCE'].includes(e.message)?e.message:'UNVERIFIED'}}",
 "  })",
 " }",
 "}",
 "export default {fetch:deny}"
 ].join('\n')
 const result=await build({stdin:{contents:src,resolveDir:__dirname},external:['cloudflare:workers','node:async_hooks'],
   alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},platform:'browser',bundle:true,minify:true,
   write:false,format:'esm',target:'es2022',plugins:[select],
   define:{...Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,JSON.stringify(v)])),fetch:'scopedFetch'},
   banner:{js:"import {AsyncLocalStorage} from 'node:async_hooks';const active=new AsyncLocalStorage();const scopedFetch=(...a)=>active.getStore()(...a);"}})
 const out=result.outputFiles[0].text
 const scan=out.replaceAll('/PRIVATE_KEY|MNEMONIC|SEED|SECRET|PASSWORD|TOKEN/i','')
 check(!/eth_sign|wallet_send|signTransaction|signMessage|\.signTypedData\(|PRIVATE_KEY|PILOT_GRANT/.test(scan)&&
   out.includes('Review2312A')&&out.includes('RPC_CAPACITY')&&out.includes('scopedFetch'),'BUILD_SCOPE')
 return out
}
// A separate, immutable archive is used ONLY to reach the transport boundary
// of the executor's real read-only endpoint under a forced budget refusal.
async function negative02(meter){
 const {records}=require('../lab/read02.cjs').reference()
 const {sha}=require('./audit/seal.cjs')
 const {pipeline}=await import('../infra2312a/pipeline.mjs')
 let attempts=0,leaks=0
 const pipe=pipeline({network:'mainnet',role:'executor',capacity:{fetch:async(url,o)=>{
  check(url==='https://capacity.invalid/read','TRANSPORT')
  return Response.json(meter(JSON.parse(o.body)))
 }},send:async()=>{leaks++;throw Error('EGRESS')}})
 const callback=(origin,method,params,signal)=>{
  check(['PUBLICNODE','DRPC'].includes(origin)&&method==='eth_getBlockByNumber'&&same(params,['finalized',false]),'SCOPE')
  const url=require('./audit/meter.cjs').providers[origin]
  return pipe.read(url,{method:'POST',signal,body:JSON.stringify({jsonrpc:'2.0',method,params,id:++attempts})})
 }
 const read=require('../live2312a/read-entry.cjs').bind02(records,'0x'+sha(JSON.stringify(records)),callback)
 const r=await read(new Request('https://private.invalid/intent/fees',{credentials:'omit'}))
 check(r.status===409&&attempts===2&&leaks===0&&(await r.json()).error==='UNVERIFIED','EXECUTOR')
}
module.exports={compile,negative02,route}
