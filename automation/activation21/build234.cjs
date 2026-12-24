'use strict'
// Reuse all six private services, bindings, D1 and ActivationCycle. Financial
// builds are separate artifacts. Never provision a secret or grant here.
const fs=require('node:fs'),path=require('node:path')
const {build}=require('../../vault/node_modules/esbuild')
const {check}=require('../config.cjs')
const {plan}=require('./build.cjs')
const {roles}=require('../v5/build23.cjs')
const {profile}=require('./v5-monitor.cjs')
async function bundle(out,{manual=false,continuous=false}={}){
 if(continuous){
  await networkBundle(out,true,true,'testnet')
  return networkBundle(out,true,true,'mainnet')
 }
 return networkBundle(out,manual,false,'mainnet')
}
async function networkBundle(out,manual,continuous,key){
 check(!path.resolve(out).startsWith(path.resolve(__dirname,'../..')+'/'),'OUTPUT_DIRECTORY')
 const {actions,rpc,...p}=require('../v5/runtime234.cjs').plans()[key]
 const net=profile(p)
 const test=key==='testnet'
 if(!test)require('../networks.cjs').profile(net)
 fs.mkdirSync(out,{recursive:true})
 const workers=plan(key)
 if(test)for(const role of ['witness','reconciler'])workers.push({name:'balanca-'+role+'-testnet',role})
 for(const {name,role,monitor} of workers){
  if(manual&&!monitor&&role==='oracle')continue
  const secret=role.toUpperCase()+'_PRIVATE_KEY'
  let entry=roles.includes(role)?"export {default} from './role.mjs'; export {V5Read} from '../v5/readout23.mjs'":
   !monitor&&role==='oracle'?"export {default} from './oracle.mjs'":"export {default,ActivationCycle} from './monitor.mjs'"
  const defs={ENVIRONMENT21:key,PUBLIC23:p,MONITORED_V5:net,VERIFIED_MAINNET:null,
   LANE:role,ROLE23:role,ROLE_BINDING:secret,SECRET23:secret}
  if(continuous)defs.CONTINUOUS235A=true
  if(test&&['witness','reconciler'].includes(role)){
   defs.ROLE=role
   entry=entry.replace('./role.mjs','../private.mjs')
  }
  if(manual){
   const controller=monitor
   defs.ROLE23=controller?'coordinator':role
   defs.MANUAL234A=require('../v5/releases234.cjs').pinned(p.chain,{...p,actions}).finalized
   entry+=";export {"+(controller?"V5Coordinator":"V5Operational")+"} from '../v5/service232.mjs'"
  }
  const result=await build({stdin:{contents:entry,resolveDir:__dirname},platform:'browser',format:'esm',target:'es2022',
   bundle:true,minify:true,write:false,external:['cloudflare:workers'],alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},
   plugins:test?[{name:'post-rotation',setup(b){
    b.onResolve({filter:/^\.\/config\.cjs$/},a=>{
     if(path.basename(a.importer)!=='receipts.cjs')return {path:path.resolve(__dirname,'../controlled/post-config.cjs')}
    })
   }}]:[],
   define:Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,JSON.stringify(v)]))})
  const code=result.outputFiles[0].text
  if(manual)check(!/eth_send|eth_sign|wallet_send|signTransaction|signMessage/.test(code),'TRANSPORT_LEAK')
  else check(!/eth_send|eth_sign|wallet_send|signTransaction|signTypedData|signMessage|PILOT_GRANT/.test(code),'FINANCIAL_CAPABILITY')
  for(const r of roles)check((role===r)===code.includes(r.toUpperCase()+'_PRIVATE_KEY'),'ROLE_ISOLATION')
  fs.writeFileSync(path.join(out,name+'.mjs'),code)
 }
}
if(require.main===module)bundle(process.argv[2],{manual:process.argv[3]==='--manual',continuous:process.argv[3]==='--continuous'}).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={bundle}
