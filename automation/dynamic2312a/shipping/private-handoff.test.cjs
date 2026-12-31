'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {inventory,reviewed,reconcile}=require('./private-handoff.cjs')
const seal=require('../audit/seal.cjs'),plan=require('../audit/plan.cjs')
const vector=require('../private-vector.cjs')
const digits=i=>String(i).padStart(2,'0')
// Structural negative controls only. No tape, expected economic output,
// Worker module, financial credentials or external connection.
function fixture(){
 const adapter='shipping/reader-scope.mjs'
 const bindings={
  [adapter]:{COMMON:'infrastructure/capacity.mjs'},
  'site/index.mjs':{PRICE_2312A:'unchanged:Price2312A'},
  'infrastructure/history-archive.mjs':{ARCHIVE_UPSTREAM:'closed'}
 }
 const readers=Array.from({length:14},(_,i)=>{
  const {chain,role}=seal.profile(i),id=i+1,n=digits(id)
  bindings['readers/'+n+'.mjs']={RPC_CAPACITY:adapter+'#Meter'+n,descriptor:'readers/manifest.json'}
  return {id,chain,role,network:chain===99901?'mainnet':'testnet',binding:'READER_'+n,file:n+'.mjs',
   method:i>=6?'observe':'inspect',entrypoint:i>=6?'Observation2312A':'Review2312A',
   lane:i>=6?role:i===1?'executor':[0,3].includes(i)?'public':'coordinator'}
 })
 const req={expectedModulesSha256:seal.PIN,topologySha256:plan.TOPOLOGY,
  physicalMeterRequired:true,publicExamplesAccepted:false,ready:false,requiredMode:'independent-read-only',
  cases:readers.map(({id,chain,role},i)=>({id,chain,role,fields:vector.fields(i)}))}
 const files=['router.mjs','archive02.json',...readers.map(x=>x.file)]
 const sha256=Object.fromEntries(files.map(n=>[n,seal.sha(n)]))
 const m={format:'PROMMX_2312A_READ_SERVICES_V1',certified:0,writes:0,privateModules:0,publicRoutes:[],readers,sha256,
  controller:{binding:'RPC_CAPACITY',mandatory:true,sharedBy:14},deploymentAllowed:false,
  router:{file:'router.mjs',entrypoint:'ReaderSet2312A',bindings:readers.map(x=>x.binding)},
  archive:{scope:'HISTORICAL_FEE_RECONCILIATION_ONLY',file:'archive02.json',sha256:sha256['archive02.json']}}
 const release={phase:'2.3.12A',commit:'1'.repeat(40),branch:'feature/prommx-2.3.12a-shared-infrastructure-reliability',
  operationalApproval:false,automaticDeployment:false,privateInputsIncluded:false,signedOrCertified:0,
  publicRoutesAddedToFinancialServices:0,bindings,archive02:m.archive,
  pins:{'automation/live2312a/policy.cjs':'b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03'}}
 const pins=new Map(files.map(n=>['readers/'+n,sha256[n]]))
 for(const k of [adapter,'infrastructure/capacity.mjs'])pins.set(k,seal.sha(k))
 return {release,m,req,pins,check:()=>inventory(release,m,req,pins,seal,plan)}
}
test('sealed profile and public service binding agree for each of fourteen identities',()=>{
 const f=fixture(),rows=f.check()
 a.equal(rows.length,14)
 a.equal(rows.filter(r=>r.entry==='V5Read').length,8)
 a.equal(rows[1].entry,'Price2312A')
 a.equal(rows[1].method,'fetch')
 a.equal(rows[5].chain,99801)
 for(const id of Array.from({length:14},(_,i)=>i+1)){
  const g=fixture()
  g.release.bindings['readers/'+digits(id)+'.mjs'].RPC_CAPACITY='shipping/reader-scope.mjs#Meter'+digits(id%14+1)
  a.throws(g.check,/PROFILE/)
 }
 for(const change of [
  g=>g.m.readers[3].chain=99901,
  g=>g.req.cases[11].id=13,
  g=>g.release.bindings['readers/*']={},
  g=>g.req.publicExamplesAccepted=true,
  g=>g.pins.delete('readers/02.mjs'),
  g=>g.m.readers[8].lane='coordinator',
  g=>g.release.operationalApproval=true]){
  const g=fixture();change(g)
  a.throws(g.check)
 }
})
test('the actual offline public exercise refuses missing and substituted independent approvals',()=>{
 const s=vector.source(),absent={reviewedSpecSha256:null,independentlyReviewedReferenceSha256:null}
 a.equal(reviewed(absent,s.exercise),false)
 const spec=seal.sha('spec'),reference=seal.sha('reference')
 for(const [p,q] of [[spec,null],[null,reference],[spec,spec],[spec,reference]])
  a.throws(()=>reviewed({reviewedSpecSha256:p,independentlyReviewedReferenceSha256:q},s.exercise),/REVIEW_BINDING/)
 a.throws(()=>reviewed(absent,s.exercise+'\nconst referencePin=null\n'),/REVIEW_BINDING/)
})
test('private closure requires all exact counts after audit and prohibits certification by local replay',()=>{
 const rows=fixture().check(),cases=rows.map(()=>({deadlineMs:5000})),counts=rows.map(x=>x.id+1)
 const result={code:'LOCAL_VECTOR_MATCH',matched:14,certified:0,deploymentAllowed:false,datesChanged:0,
  elapsed:rows.map(()=>100),completedReads:[...counts],denied:rows.map(()=>0)}
 const out=reconcile(rows,cases,counts,result)
 a.equal(out.length,14)
 for(const mutate of [r=>r.completedReads[8]--,r=>r.completedReads.pop(),r=>r.matched=13,r=>r.elapsed[1]=5000,
  r=>r.denied[0]=-1,r=>r.certified=1,r=>r.datesChanged=1,r=>r.deploymentAllowed=true]){
  const r=structuredClone(result)
  mutate(r)
  a.throws(()=>reconcile(rows,cases,counts,r),/RESULT|CLOSURE/)
 }
})
