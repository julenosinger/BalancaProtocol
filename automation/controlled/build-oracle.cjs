'use strict'
// Offline packaging only. Service endpoints and workers.dev remain disabled.
const esbuild=require('../../vault/node_modules/esbuild'),fs=require('node:fs'),path=require('node:path')
const {check,postRotation}=require('../config.cjs')
function build(out,profile=postRotation){
 check(!path.resolve(out).startsWith(path.resolve(__dirname,'../..')+'/'),'OUTPUT_DIRECTORY')
 const p=profile===postRotation?profile:require('../readiness.cjs').hydrate(profile)
 const env=require('../networks.cjs').profile(p).network.env
 const name=r=>'balanca-'+r+'-'+env
 fs.mkdirSync(out,{recursive:true})
 for(const role of ['verifier','reporter','oracle']){
  const coordinator=role==='oracle',binding=role.toUpperCase()+'_PRIVATE_KEY'
  const s=esbuild.buildSync({entryPoints:[path.join(__dirname,coordinator?'oracle-pair.mjs':'oracle-private.mjs')],
   external:['cloudflare:workers'],format:'esm',platform:'browser',target:'es2022',bundle:true,write:false,minify:true,
   alias:{ethers:path.join(__dirname,'../readonly-ethers.mjs')},
   define:{ORACLE_ROLE:JSON.stringify(role),ORACLE_PROFILE:JSON.stringify(p,(_,v)=>typeof v==='bigint'?String(v):v),ORACLE_SECRET:JSON.stringify(binding)}})
  const code=s.outputFiles[0].text
  if(coordinator)check(!/PRIVATE_KEY|eth_send/.test(code),'KEY_IN_COORDINATOR')
  else check(code.includes(binding)&&!code.includes(role==='verifier'?'REPORTER_PRIVATE_KEY':'VERIFIER_PRIVATE_KEY'),'KEY_ISOLATION')
  fs.writeFileSync(path.join(out,role+'.mjs'),code)
  const config={name:name(role),main:role+'.mjs',compatibility_date:'2026-01-01',workers_dev:false,preview_urls:false,routes:[],
   vars:{CHAIN_ID:String(p.chain),AUTOMATION_ENABLED:'false',DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',MAX_DAILY_WRITES:'0'},
   ...(coordinator?{services:['verifier','reporter'].map(r=>({binding:r.toUpperCase(),service:name(r)}))}:
    {d1_databases:[{binding:'DB',database_name:name('automation')+'-db',database_id:'REQUIRE_ISOLATED_BINDING'}]})}
  fs.writeFileSync(path.join(out,role+'.json'),JSON.stringify(config,null,2))
 }
}
if(require.main===module)build(process.argv[2],process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):undefined)
module.exports={build}
