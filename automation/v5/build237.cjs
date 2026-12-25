'use strict'
const fs=require('node:fs'),path=require('node:path')
const {buildSync}=require('../../vault/node_modules/esbuild')
const {reader}=require('./runtime234.cjs')
const {check}=require('./finality.cjs')
function compile(p,role){
 const name={executor:'V5Executor',finality:'V5Finality'}[role]
 check(name&&Object.hasOwn({executor:1,finality:1},role),'INVALID_PORT')
 const result=buildSync({stdin:{resolveDir:__dirname,contents:
   'export {'+name+'} from "./operator-ports237.mjs";export default {fetch(){return new Response(null,{status:404})}}'},
  define:{PUBLIC23:JSON.stringify(p),PORT237:JSON.stringify(role),ROLE23:'"operator"',VERIFIED_MAINNET:'null'},
  external:['cloudflare:workers'],bundle:true,minify:true,write:false,target:'es2022',platform:'browser',format:'esm',
  alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')}})
 return result.outputFiles[0].text
}
if(require.main===module){
 const out=path.resolve(process.argv[2])
 check(!out.startsWith(path.resolve(__dirname,'../..')+'/'),'OUTSIDE_REPO_ONLY')
 fs.mkdirSync(out,{recursive:true})
 for(const p of Object.values(reader().plans))for(const k of ['executor','finality'])
  fs.writeFileSync(path.join(out,p.network+'-'+k+'.mjs'),compile(p,k))
}
module.exports={compile}
