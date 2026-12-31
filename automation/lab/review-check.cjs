'use strict'
// CI exercises the build and rejects bad inputs. No handler or secret is loaded.
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {test,after}=require('node:test')
const a=require('node:assert/strict')
const dir=require('./review-build.cjs').build()
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const lib=k=>require(path.join(dir,k+'.cjs'))
const {review,approved,exercise}=lib('exercise')
const {profile,sha,PIN}=lib('seal')
const {validate}=lib('plan')
const {negativePlan}=lib('c5')
const legacy=['ENVIRONMENT','CHAIN_ID','AMM_ADDRESS','HEDGE_MANDATE_ADDRESS','MARKET_ID',
  'DEDICATED_ACCOUNT','AUTOMATION_ENABLED','DRY_RUN','AUTO_HEDGE_ENABLED','GAS_CEILING','MAX_DAILY_WRITES']
const t=Array.from({length:14},(_,i)=>({plain:[3,9,11].includes(i)?legacy:['CHAIN_ID','DRY_RUN']}))
const m={consumers:t.map((_,i)=>({service:'public-test-'+i}))}
function sample(){
 const rows=negativePlan({...lib('seal'),...lib('plan')},t)
 const cases=rows.map(({plain,arg},i)=>{
  const suffix=profile(i).chain===99801?'_TEST':''
  const tape=['KINETIQ','HYPER_EVM','HYPER_INFO'].map(s=>({source:s+suffix,
    requestHash:sha(i+'-'+s),ordinal:0,rank:0,status:200,retryAfter:null,body:{}}))
  return {...profile(i),service:m.consumers[i].service,deadlineMs:10000,plain:{...plain},argument:arg,
     tape,expect:{fields:['mid','size'],digest:sha('structural test only '+i)}}
 })
 return {cases,manifest:PIN,mode:'read-only'}
}
const attempt=p=>review(validate(p,m,t),t)
test('all original audit assertions also pass with the candidate modules',()=>{
 // A child inheriting NODE_TEST_CONTEXT may exit 0 without running --test.
 // Start from a small explicit environment and require every TAP counter.
 const env={}
 for(const k of ['PATH','SystemRoot','WINDIR','COMSPEC','USERPROFILE','HOME','TEMP','TMP','TMPDIR','SystemDrive','PATHEXT'])
   if(process.env[k])env[k]=process.env[k]
 const r=spawnSync(process.execPath,['--test','--test-reporter=tap','audit.test.cjs'],{env,cwd:dir,encoding:'utf8',timeout:30000})
 a.equal(r.status,0,r.stdout.slice(-1300))
 a.match(r.stdout,/# tests 36\b/);a.match(r.stdout,/# fail 0\b/);a.match(r.stdout,/# cancelled 0\b/)
 a.match(r.stdout,/# pass 36\b/);a.match(r.stdout,/# skipped 0\b/)
 console.log('ORIGINAL_GUARDS 36')
})
test('04 before and after. Strict historical selector, schema only',()=>{
 const p=sample()
 a.throws(()=>require('../dynamic2312a/audit/plan.cjs').validate(p,m,t),/ENVIRONMENT/)
 attempt(p)
 for(const i of [3,9,11])for(const key of legacy){
    const q=sample();q.cases[i].plain[key]+='x'
    a.throws(()=>attempt(q))
 }
 for(const i of [3,9,11]){
    const q=sample();q.cases[i].plain.ENVIRONMENT='testnet'
    a.throws(()=>attempt(q),/ENVIRONMENT/)
 }
})
test('rank-3 observation or missing evidence for any role on either network cannot pass',()=>{
 for(let i=6;i<14;i++){
  for(let j=0;j<3;j++){
    const p=sample()
    p.cases[i].tape[j].rank=3
    a.throws(()=>attempt(p),/PROOF/)
    p.cases[i].tape[j].rank=0;p.cases[i].tape[j].status=503
    a.throws(()=>attempt(p),/PROOF/)
    p.cases[i].tape.splice(j,1)
    a.throws(()=>attempt(p),/PROOF/)
  }
 }
})
test('refuse an ordinal gap, unapproved settings, or borrowing a network',()=>{
 const p=sample()
 p.cases[0].tape[0].ordinal=1
 a.throws(()=>attempt(p),/ORDINAL/)
 const q=sample();q.cases[1].plain.MODE='LIVE'
 a.throws(()=>attempt(q))
 const r=sample();r.cases[8].tape=r.cases[9].tape
 a.throws(()=>attempt(r),/NETWORK_SCOPE/)
})
test('no inputs arm the candidate, including a self-generated SHA or the original manifest',async()=>{
 for(const hash of [null,'',PIN,'0'.repeat(64),sha(JSON.stringify(sample()))]){
   a.equal(approved(hash),false)
   await a.rejects(exercise(dir,dir,hash,false),/SPEC_PIN/)
 }
})
test('reproducible public staging, no rewrite of signed inputs',()=>{
 const {source}=require('./review-build.cjs')
 const files=source()
 for(const [n,s] of Object.entries(files)){
   a.equal(sha(fs.readFileSync(path.join(dir,n+'.cjs'))),sha(s))
   if(['plan','exercise','driver','reservation'].includes(n))console.log('REVIEW_ONLY',n,sha(s))
 }
})
