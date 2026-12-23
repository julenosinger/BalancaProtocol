'use strict'
// Publish only the 0.8.30 Standard JSON inputs of a canonical, deployed V5
// contract. No transaction signing, API key or blockchain mutation.
const {standard}=require('./release23.cjs'),{pack}=require('./pack232.cjs')
const {compiler}=require('./portable232.cjs')
const {audit}=require('./audit232.cjs'),{check}=require('./finality.cjs')
const fs=require('node:fs')
async function verify(p,hashes,name,send){
 const key=({AtomicAMM:'amm',AtomicProofs:'proofs',AtomicMandate:'mandate'})[name]
 check(['amm','proofs','mandate'].includes(key),'NAME')
 const head=await audit(p,hashes)
 const step=head.steps[key==='mandate'?1:0]
 check(step&&step.canonical&&head.runtime[key]===p.expectedRuntime[key]&&head.runtime[key],'NOT_DEPLOYED')
 const userAgent='BalancaProtocol/2.3.2 (+https://github.com/julenosinger/BalancaProtocol)'
 const origin='https://sourcify.dev/server/v2/',scope=p.chain+'/'+p[key]
 const opts={headers:{'User-Agent':userAgent},redirect:'error',signal:AbortSignal.timeout(30000)}
 const r=await fetch(origin+'contract/'+scope,opts)
 if(r.ok)return r.json()
 check(r.status===404,'DIRECTORY_UNAVAILABLE')
 const stdJsonInput=standard()
 const build=structuredClone(stdJsonInput)
 build.settings.outputSelection={'*':{'':['ast'],'*':['evm.bytecode.object','evm.deployedBytecode']}}
 const compiled=JSON.parse(require('../../vault/node_modules/solc').compile(JSON.stringify(build)))
 compiler(JSON.stringify(pack(compiled))+'\n')
 const body={stdJsonInput,compilerVersion:'0.8.30+commit.73712a01',contractIdentifier:'src/'+name+'.sol:'+name,creationTransactionHash:step.hash}
 if(!send)return {scope,compiled:true,canonical:true,submitted:false}
 const result=await fetch(origin+'verify/'+scope,{...opts,method:'POST',headers:{...opts.headers,'Content-Type':'application/json'},
  signal:AbortSignal.timeout(35000),body:JSON.stringify(body)})
 const x=await result.json()
 return {scope,status:result.status,verificationId:x.verificationId,customCode:x.customCode,message:x.message?.slice(0,240)}
}
if(require.main===module){
 const [network,name,mode,...hashes]=process.argv.slice(2)
 const p=network==='testnet'?require('./manifest23.json'):JSON.parse(fs.readFileSync(network))
 verify(p,hashes,name,mode==='--submit-source').then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.message.slice(0,220));process.exitCode=1})
}
module.exports={verify}
