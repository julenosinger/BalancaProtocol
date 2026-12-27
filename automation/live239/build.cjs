'use strict'
const fs=require('node:fs'),z=require('node:zlib'),{createHash}=require('node:crypto')
const {build}=require('../../vault/node_modules/esbuild')
const {Miniflare}=require('miniflare'),E=require('../../vault/node_modules/ethers')
const strict=require('node:assert/strict')
const c=require('./release.json')
const digest=code=>createHash('sha256').update(code).digest('hex')
async function bundle(key,file){
 const x=await build({entryPoints:[file],target:'es2022',platform:'browser',format:'esm',minify:true,legalComments:'inline',
  bundle:true,write:false,external:['cloudflare:workers'],plugins:[{name:'edge',setup(app){
   app.onResolve({filter:/^node:sqlite$/},()=>({path:'sqlite',namespace:'stub'}))
   app.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'throw Error("Durable SQLite required")'}))
   app.onLoad({filter:/compiler232\.json$/},args=>({contents:JSON.stringify({AtomicAMM:{abi:JSON.parse(fs.readFileSync(args.path)).AtomicAMM.abi}}),loader:'json'}))
   app.onLoad({filter:/IntentSettlement239\.json$/},args=>({contents:JSON.stringify({abi:JSON.parse(fs.readFileSync(args.path)).abi}),loader:'json'}))
  }}]})
 const code=x.outputFiles[0].text
 fs.writeFileSync(process.env.RUNNER_TEMP+'/'+key+'.mjs',code)
 return code
}
async function run(){
 const val=await bundle('accept','automation/live239/acceptance-wallet.mjs')
 const app=await bundle('lane','automation/live239/executor.mjs')
 const publicCode=fs.readFileSync('worker/live239.mjs','utf8')
 const key=E.Wallet.createRandom()
 const bindings={EXECUTOR_239_GAS_KEY:key.privateKey,EXECUTOR_239_ADDRESS:key.address,MODE:'CHECK'}
 const mock=app.replaceAll(c.executor,key.address)
 strict.notEqual(app===mock,true)
 const mf=new Miniflare({compatibilityDate:'2026-07-01',modules:true,script:mock,bindings,durableObjects:{LANE:{className:'SettlementLane',useSQLite:true}}})
 try{
  const response=await mf.dispatchFetch('https://private.invalid/diagnostic')
  strict.equal(response.status,200)
  const j=await response.json()
  strict.equal(j.chain,99901)
  strict.equal(j.mode,'CHECK')
  strict.equal(j.enabled,false)
  strict.equal(j.passed,null)
  strict.equal(j.actions.length,0)
  strict(!JSON.stringify(j).includes(key.privateKey))
  for(const path of ['/intent','/intent/fees','/start'])strict.equal((await mf.dispatchFetch('https://private.invalid'+path,{method:'POST'})).status,503)
  strict.equal((await mf.dispatchFetch('https://outside.invalid/diagnostic')).status,404)
  console.log('PASS_LIVE SQLite single lane, no unsigned or external access')
 }finally{await mf.dispose()}
 for(const manifest of [undefined,E.ZeroHash,E.id('not evidence')]){
  const trial=new Miniflare({compatibilityDate:'2026-07-01',modules:true,script:mock,bindings:{...bindings,MODE:'LIVE',...(manifest?{ACCEPTED_MANIFEST:manifest}:{})},durableObjects:{LANE:{className:'SettlementLane',useSQLite:true}}})
  try{
   const r=await trial.dispatchFetch('https://private.invalid/diagnostic')
   strict.equal(r.status,404)
   // The production facade exposes no diagnostics. Exercise both financial
   // routes and verify that neither is admitted without the matching proof.
   const failed=await trial.dispatchFetch('https://private.invalid/intent',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({intent:{owner:key.address},signature:'0x'})})
   strict.equal(failed.status,409)
   strict.equal((await failed.json()).error,'DISABLED')
   strict.equal((await trial.dispatchFetch('https://private.invalid/intent/fees')).status,503)
   console.log('PASS_LIVE absent, zero or unmatched manifest cannot authorize swaps')
  }finally{await trial.dispose()}
 }
 const m=new Miniflare({compatibilityDate:'2026-07-01',modules:true,script:val,bindings})
 try{
  for(const method of ['GET','POST','OPTIONS'])strict.equal((await m.dispatchFetch('https://untrusted.invalid/',{method})).status,404)
  console.log('PASS_LIVE validation wallets have no HTTP signing method')
 }finally{await m.dispose()}
 strict(!publicCode.includes('EXECUTOR_239_GAS_KEY'))
 for(const [name,code] of [['accept',val],['lane',app]]){
  const data=z.gzipSync(Buffer.from(code),{level:9}).toString('base64')
  console.log('PUBLIC_MODULE',name,digest(code),data.length)
  for(let i=0;i<data.length;i+=3400)console.log('MODULE239',name,i,data.slice(i,i+3400))
 }
}
run().catch(e=>{console.error(e.message.slice(0,280),e.stack.split('\n').slice(1,4).map(x=>x.slice(0,150)));process.exitCode=1})
