'use strict'
// Integration build. Preserve the original modules byte for byte behind a lexical
// transport binding. This does not replace Service Binding or wallet .fetch methods.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {transformSync}=require('../../vault/node_modules/esbuild')
const sha=s=>crypto.createHash('sha256').update(s).digest('hex')
function wrap(role,network){
 if(!['reporter','witness','verifier','reconciler','coordinator','public'].includes(role))throw Error('ROLE')
 return "import {env as budgetEnv2312a} from 'cloudflare:workers'\n"+
  "import {guarded as transport2312a} from './guarded.mjs'\n"+
  "const fetch=transport2312a(()=>budgetEnv2312a.RPC_CAPACITY,'"+role+"',undefined,undefined,true,"+JSON.stringify(network)+")\n"
}
// Deterministic source format for validation without disclosing installed private code.
// The installed Price2312A module is not rebuilt. Only the read governor is linked.
function library(guard,history,controller){
 const hook="import candles from '../../market/candles238.cjs'"
 if(!guard.startsWith(hook)||!history.includes('module.exports={normalize,boundary,engine}')||
    !controller.includes('function proofFailure('))throw Error('LIBRARY_DRIFT')
 const pure=controller.slice(controller.indexOf('function retry('),controller.indexOf('function proofFailure('))
 return guard.replace(hook,()=>"const READS_ONLY_2312A=true\nconst candles=(()=>{\n"+history.replace('module.exports=','return ')+"\n})()")
  .replace("if(!network&&(typeof READS_ONLY_2312A==='undefined'||!READS_ONLY_2312A)&&list.length===1&&list[0]?.method==='eth_sendRawTransaction')return",'')
  +"\nexport const readControl=(()=>{\n"+pure+"\nreturn control\n})()\n"
}
function compose(input,output){
 if(path.resolve(output).startsWith(path.resolve(__dirname,'../..')+'/'))throw Error('OUTPUT_DIRECTORY')
 fs.mkdirSync(output,{recursive:true})
 for(const name of ['guarded','capacity']){
  const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8')
  const code=name==='capacity'?read('capacity.mjs'):library(read('guarded.mjs'),read('../../market/candles238.cjs'),read('reliability.cjs'))
  transformSync(code,{format:'esm',target:'es2022'})
  if(/eth_send|eth_sign|wallet_send|signTransaction|signMessage/.test(code))throw Error('TRANSPORT_LEAK')
  fs.writeFileSync(path.join(output,name+'.mjs'),code)
  console.log('READ_BUILD',name,sha(code))
 }
 const files=fs.readdirSync(input).filter(n=>n.endsWith('.mjs')).sort()
 if(files.length!==10)throw Error('ROLE_MATRIX')
 for(const file of files){
  const key=file.split('-')[1]
  const role=['automation','oracle'].includes(key)?'coordinator':key
  const base=fs.readFileSync(path.join(input,file),'utf8')
  if(/eth_send|eth_sign|wallet_send|signTransaction|signMessage|globalThis\.fetch|RPC_CAPACITY/.test(base))throw Error('BASE_DRIFT')
  const code=wrap(role,file.endsWith('-mainnet.mjs')?'mainnet':'testnet')+base
  transformSync(code,{target:'es2022',format:'esm'})
  fs.writeFileSync(path.join(output,file),code)
  console.log('PROOF_BUILD',file,sha(base),sha(code))
 }
}
if(require.main===module)compose(...process.argv.slice(2))
module.exports={wrap,compose,library}
