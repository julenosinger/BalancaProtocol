'use strict'
// Only the readout and the previous V4 entrypoint are bundled. No signing code or grant on Cloudflare.
const fs=require('node:fs'),path=require('node:path'),{build}=require('../../vault/node_modules/esbuild')
const {check}=require('../config.cjs')
const roles=['witness','reconciler','reporter','verifier']
async function bundle(out){
 check(out&&!path.resolve(out).startsWith(path.resolve(__dirname,'../..')+'/'),'OUTSIDE_REPO_ONLY')
 fs.mkdirSync(out,{recursive:true})
 for(const role of roles){
  const secret=role.toUpperCase()+'_PRIVATE_KEY',old=['reporter','verifier'].includes(role)?'activation21/role.mjs':'private.mjs'
  const {actions,rpc,...publicPlan}=require('./manifest23.json')
  const define={PUBLIC23:JSON.stringify(publicPlan),ROLE:JSON.stringify(role),ROLE23:JSON.stringify(role),LANE:JSON.stringify(role),SECRET23:JSON.stringify(secret),
   ROLE_BINDING:JSON.stringify(secret),ENVIRONMENT21:'"testnet"',VERIFIED_MAINNET:'null'}
  const result=await build({stdin:{contents:"export {default} from '../"+old+"'; export {V5Read} from './readout23.mjs'",resolveDir:__dirname},
   platform:'browser',format:'esm',target:'es2022',external:['cloudflare:workers'],define,bundle:true,write:false,minify:true,
   alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},plugins:[{name:'post-rotation',setup(b){
    b.onResolve({filter:/^\.\/config\.cjs$/},x=>{
     if(path.basename(x.importer)!=='receipts.cjs')return {path:path.resolve(__dirname,'../controlled/post-config.cjs')}
    })
   }}]})
  const source=result.outputFiles[0].text
  check(!/eth_send|eth_sign|wallet_send|signTransaction|signTypedData|signMessage|PILOT_GRANT/.test(source),'FINANCIAL_CAPABILITY')
  for(const r of roles)check((r===role)===source.includes(r.toUpperCase()+'_PRIVATE_KEY'),'ROLE_ISOLATION')
  fs.writeFileSync(path.join(out,role+'.mjs'),source)
 }
}
if(require.main===module)bundle(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={bundle,roles}
