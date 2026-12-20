'use strict'
// Emit to a separate directory. No modification of the original Worker or its assets.
const esbuild=require('../vault/node_modules/esbuild'),fs=require('node:fs'),path=require('node:path')
const {vars}=require('./config.cjs')
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8')
const style=source.split('<style>')[1].split('html{scroll-behavior')[0]
const tokens=style.match(/body\.light\{([^}]+)\}/)[1]
const logo=source.match(/<header>.*?(<svg.*?<\/svg>)/)[1]
const out=process.argv[2]
const after=process.argv[3]==='--post-rotation-readonly'
if(process.argv.length>4||process.argv[3]&&!after)throw Error('Unknown build profile')
// Never change the historical role check in receipts.cjs. Both builds retain the
// same zero-write environment and omit the controlled signing implementation.
const profiles=after?[{name:'post-rotation-readonly',setup(build){
 build.onResolve({filter:/^\.\/config\.cjs$/},args=>{
  if(path.basename(args.importer)!=='receipts.cjs')return {path:path.join(__dirname,'controlled/post-config.cjs')}
 })
}}]:[]
if(!out||path.resolve(out).startsWith(path.resolve(__dirname,'..')+path.sep))throw Error('Pass an output directory outside this checkout')
fs.mkdirSync(out,{recursive:true})
const names=['witness','reconciler','coordinator']
async function buildAll(){
for(const role of names){
 const main=role==='coordinator',entry=main?'runtime.mjs':'private.mjs'
 const define={ROLE:JSON.stringify(role),BASE_CSS:JSON.stringify(style),LOGO:JSON.stringify(logo),LIGHT_TOKENS:JSON.stringify(tokens)}
 const result=await esbuild.build({entryPoints:[path.join(__dirname,entry)],platform:'browser',format:'esm',target:'es2022',plugins:profiles,
  external:['cloudflare:workers'],define,bundle:true,write:false,minify:true,legalComments:'inline',
  alias:{ethers:path.join(__dirname,'readonly-ethers.mjs')}})
 const code=result.outputFiles[0].text
 if(/eth_send|eth_sign|wallet_send|sendRawTransaction|\.signTransaction\(/.test(code))throw Error('Unexpected signing or broadcast transport in bundle')
 if(main&&/WITNESS_PRIVATE_KEY|RECONCILER_PRIVATE_KEY|MISSING_OR_INVALID_KEY/.test(code))throw Error('Identity code in coordinator')
 if(after&&!code.includes('phase11-post-rotation-readonly-1'))throw Error('Wrong profile')
 fs.writeFileSync(path.join(out,role+'.mjs'),code)
}
fs.writeFileSync(path.join(out,'vars.json'),JSON.stringify(vars,null,2))
}
buildAll().catch(e=>{console.error(e.message);process.exitCode=1})
