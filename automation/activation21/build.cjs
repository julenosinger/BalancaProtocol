'use strict'
// Production of unsigned monitoring artifacts is separate from controlled signing releases.
const fs=require('node:fs'),path=require('node:path')
const {build}=require('../../vault/node_modules/esbuild')
const {check,postRotation}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const {lanes}=require('./guards.cjs')
const codeHashes={wrap:'0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353',usdc:'0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694'}
const dbNames={mainnet:'balanca-automation-mainnet-db',testnet:'balanca-oracle-testnet-db'}
function plan(key){
 const spec=profiles[key],main=key==='mainnet'
 check(main||key==='testnet','WRONG_NETWORK')
 const roles=['reporter','verifier',...(main?['witness','reconciler']:[]),'oracle',...(main?['automation']:[])]
 const name=r=>'balanca-'+r+'-'+key
 return roles.map(role=>{
  const monitor=role===(main?'automation':'oracle')
  const services=role==='automation'?['oracle','witness','reconciler']:role==='oracle'?['reporter','verifier']:[]
  return {role,name:name(role),key,monitor,chain:spec.network.chain,db:dbNames[key],
   bindings:services.map(n=>({name:n.toUpperCase(),type:'service',service:name(n),environment:'production'})),
   flags:{ENVIRONMENT:key,CHAIN_ID:String(spec.network.chain),AUTOMATION_ENABLED:'false',AUTO_HEDGE_ENABLED:'false',DRY_RUN:'true',MAX_DAILY_WRITES:'0'},
   workers_dev:false,preview_urls:false,routes:[],cron:monitor?(main?'1-59/5 * * * *':'3-59/5 * * * *'):null}
 })
}
async function bundle(dest,input=null){
 check(!path.resolve(dest).startsWith(path.resolve(__dirname,'../..')+'/'),'OUTPUT_DIRECTORY')
 const p=input?require('../readiness.cjs').hydrate(input):null
 check(!p||p.chain===99901,'WRONG_CHAIN')
 fs.mkdirSync(dest,{recursive:true})
 const tasks=['mainnet','testnet'].flatMap(plan)
 for(const row of tasks){
  const {role,key,monitor,name}=row
  const file=monitor?'monitor':Object.hasOwn(lanes,role)?'role':'oracle'
  const define={ENVIRONMENT21:JSON.stringify(key),LANE:JSON.stringify(role),ROLE_BINDING:JSON.stringify(role.toUpperCase()+'_PRIVATE_KEY'),
   WRAP_RUNTIME21:JSON.stringify(codeHashes.wrap),USDC_RUNTIME21:JSON.stringify(codeHashes.usdc),
   VERIFIED_MAINNET:JSON.stringify(key==='mainnet'?p:null,(_,v)=>typeof v==='bigint'?String(v):v)}
  const output=await build({entryPoints:[path.join(__dirname,file+'.mjs')],bundle:true,platform:'browser',format:'esm',
   write:false,minify:true,target:'es2022',external:['cloudflare:workers'],alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},define,
   plugins:[{name:'post-rotation',setup(b){
    b.onResolve({filter:/^\.\/config\.cjs$/},a=>{
     if(key==='testnet'&&path.basename(a.importer)!=='receipts.cjs')return {path:path.resolve(__dirname,'../controlled/post-config.cjs')}
    })
   }}]})
  const source=output.outputFiles[0].text
  check(!/eth_send|eth_sign|wallet_send|\.signTransaction\(|ORACLE_GRANT|APPROVED_PAIR_DIGEST/.test(source),'FINANCIAL_CAPABILITY')
  for(const r of Object.keys(lanes))check((role===r)===source.includes(r.toUpperCase()+'_PRIVATE_KEY'),'ROLE_ISOLATION')
  fs.writeFileSync(path.join(dest,name+'.mjs'),source)
 }
 fs.writeFileSync(path.join(dest,'plan.json'),JSON.stringify(tasks,null,2))
 return tasks
}
if(require.main===module)bundle(process.argv[2],process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):null)
 .catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={plan,bundle}
