'use strict'
// Private Node distribution only. Keep this bundle away from public assets.
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto'),a=require('node:assert/strict')
const build=require('../../../vault/node_modules/esbuild').build
const sha=b=>createHash('sha256').update(b).digest('hex')
const pin='b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03'
function rateOnly(file){
 a.equal(file,require.resolve('../../live2312a/policy.cjs'))
 const code=fs.readFileSync(file,'utf8')
 a.equal(sha(code),pin)
 // Keep the original sample and rate functions exactly. Do not pull in
 // the unrelated queue, relay, grants and legacy executor entry points.
 const section=(x,y)=>{
  const i=code.indexOf(x),j=code.indexOf(y)
  a.ok(i>=0&&j>i&&i===code.lastIndexOf(x)&&j===code.lastIndexOf(y))
  return code.slice(i,j)
 }
 return ["'use strict'",section('const {cap,','const Legacy='),section('const c=require(','const key='),
   section('function sample(','function table('),'module.exports={rate}'].join('\n')
}
async function compile(){
 const result=await build({entryPoints:[path.join(__dirname,'economy.cjs')],platform:'node',bundle:true,
  format:'cjs',target:'node24',legalComments:'inline',write:false,metafile:true,logLevel:'silent',
  absWorkingDir:path.join(__dirname,'../../..'),plugins:[{name:'price-only',setup(b){
   b.onLoad({filter:/[\\/]live2312a[\\/]policy\.cjs$/},a=>({contents:rateOnly(a.path),loader:'js'}))
  }}]})
 const paths=Object.keys(result.metafile.inputs)
 a.ok(paths.includes('automation/live2312a/policy.cjs'))
 a.ok(paths.every(p=>!/(executor2311a|local\.cjs|\.test\.cjs|private23\.cjs|\/lab\/)/.test(p)))
 return result.outputFiles[0].contents
}
async function write(root){
 fs.mkdirSync(root,{recursive:true})
 const dest=path.join(fs.realpathSync(root),'economy.cjs')
 const first=await compile(),second=await compile()
 a.equal(sha(first),sha(second))
 fs.writeFileSync(dest,first,{mode:0o600,flag:'wx'})
 a.equal(sha(fs.readFileSync(dest)),sha(first))
 a.deepEqual(Object.keys(require(dest)).sort(),['economy','finalized','reconcileCycle'])
 console.log('ECONOMY_BUILD SHA256='+sha(first),'PRICE_SOURCE='+pin,'SUBMISSION=0')
}
module.exports={compile,rateOnly}
if(require.main===module)write(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
