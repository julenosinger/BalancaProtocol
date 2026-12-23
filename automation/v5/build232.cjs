'use strict'
// Opt-in builds are separate from the installed (diagnostic) workers. The
// manifest is rebuilt from public inputs and a pinned compiler, never trusted.
const path=require('node:path'),fs=require('node:fs'),{build}=require('../../vault/node_modules/esbuild')
const {check}=require('./finality.cjs')
const {compiler,generate}=require('./portable232.cjs')
const {roles}=require('./build23.cjs')
async function bundle(out,plan){
 check(out&&!path.resolve(out).startsWith(path.resolve(__dirname,'../..')+'/'),'OUTSIDE_REPO_ONLY')
 const art=compiler(fs.readFileSync(__dirname+'/compiler232.json','utf8'))
 const p=generate(plan.network,{chain:plan.chain,...plan.roles,...plan.limits},art,plan.priceCapWei)
 check(plan.planHash===p.planHash&&Object.keys(p.expectedRuntime).every(k=>plan.expectedRuntime[k]===p.expectedRuntime[k]),'DIFFERENT_RELEASE')
 const {actions,rpc,...publicPlan}=p
 fs.mkdirSync(out,{recursive:true})
 for(const role of [...roles,'coordinator','operator']){
  const entry=role==='operator'?"export {V5Operator} from './operator-service232.mjs'":
   role==='coordinator'?"export {V5Coordinator} from './service232.mjs'":
   "export {V5Read} from './readout23.mjs'; export {V5Operational} from './service232.mjs'; export {V5PrivatePilot} from './authorized23.mjs'"
  const contents=entry+"; export default {fetch(){return new Response(null,{status:404})}}"
  const b=await build({stdin:{contents,resolveDir:__dirname},format:'esm',target:'es2022',platform:'browser',write:false,
   bundle:true,minify:true,external:['cloudflare:workers'],alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},
   define:{PUBLIC23:JSON.stringify(publicPlan),ROLE23:JSON.stringify(role),SECRET23:JSON.stringify(role.toUpperCase()+'_PRIVATE_KEY'),VERIFIED_MAINNET:'null'}})
  const code=b.outputFiles[0].text
  check(role==='operator'||!code.includes('eth_sendRawTransaction'),'SENDER_LEAK')
  fs.writeFileSync(path.join(out,role+'.mjs'),code)
 }
}
if(require.main===module)bundle(process.argv[2],JSON.parse(fs.readFileSync(process.argv[3],'utf8'))).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={bundle}
