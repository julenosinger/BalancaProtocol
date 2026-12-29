// Read-only acceptance check. Run the two exact modules from the authorized build.
// No secret, key, URL, signer, provider, mock price or financial queue is needed.
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const {library}=createRequire(import.meta.url)('../infra2312a/compose.cjs')
const read=n=>readFileSync(n,'utf8'),out=mkdtempSync(join(tmpdir(),'meter-'))
const f='automation/infra2312a/'
const guard=library(read(f+'guarded.mjs'),read('market/candles238.cjs'),read(f+'reliability.cjs'))
async function exact(name,source,digest){
 assert.equal(createHash('sha256').update(source).digest('hex'),digest)
 const file=join(out,name+'.mjs')
 writeFileSync(file,source,{flag:'wx'})
 return import(pathToFileURL(file))
}
const {infoUnits}=await exact('guarded',guard,'25566ab3f50bfd3a91614d8540b1f9be2b710d81c3023cc291c2f7aa9237a47d')
const {decide}=await exact('capacity',read(f+'capacity.mjs'),'48484a10f0307fd30d9705e5afe1357e9680b9a245177425db060188b74e0093')
const summaries=[]
for(const network of ['testnet','mainnet'])for(const scenario of ['diagnostics','funding','proof-only']){
 const state={starts:[],busy:[],q:[],until:0,errors:0},calls=[]
 const limits={starts:10,slots:2,unitsPerMinute:1200}
 const source=network==='testnet'?'HYPER_INFO_TEST':'HYPER_INFO'
 function sample(at,type,rank,role){
  const id=randomUUID()
  const request={op:'start',source,id,rank,units:infoUnits(type),weight:1,candle:type==='candleSnapshot'}
  const result=decide(state,request,at,limits)
  calls.push({at,type,role,units:request.units,...result})
  if(result.admit)assert(decide(state,{op:'release',id,source},at+1,limits).closed)
 }
 const base=['metaAndAssetCtxs','l2Book','clearinghouseState','openOrders']
 if(scenario==='diagnostics'){
  sample(0,'candleSnapshot',2,'public')
  for(let i=0;i<4;i++)for(const [j,method] of [...base,'userFillsByTime','candleSnapshot'].entries())
   sample(1450*i+20+j*5,method,1,'diagnostic-'+i)
 }else{
  if(scenario==='funding'){
   sample(0,'userNonFundingLedgerUpdates',2,'public')
   sample(10,'userFillsByTime',2,'public')
  }
  // Give the proofs the highest rank and serialize starts to exclude burst denial.
  for(let i=0;i<4;i++)for(const [j,method] of [...base,'candleSnapshot'].entries())
   sample(2000+i*1500+j*5,method,0,'proof-'+i)
 }
 sample(7000,'candleSnapshot',0,'critical')
 const denied=calls.filter(x=>!x.admit&&x.type==='candleSnapshot')
 const summary={network,scenario,attempted:calls.length,deniedCandles:denied.length,firstDenied:denied[0]?.role,wait:denied[0]?.wait,criticalWait:calls.at(-1).wait||0}
 console.log('PRESSURE',JSON.stringify(summary))
 summaries.push({...summary,calls})
}
writeFileSync('pressure.json',JSON.stringify(summaries,null,2))
if(summaries.some(x=>x.deniedCandles))process.exitCode=1
