'use strict'
// Private development directory only. Produces drafts for a separate
// review. Does not edit a kit, install Workers, approve inputs or sign.
const fs=require('node:fs'),path=require('node:path')
const {read,sha,json,check,ancestry}=require('../audit/seal.cjs')
const {verifySources,verifyReceipt,disjoint}=require('./mainnet-session.cjs')
const {assemble,authors}=require('./independent-inputs.cjs')
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x)
function stage(){
 require('../audit/budget.cjs').offline()
 const [kit,sums,commit,primary,independent]=process.argv.slice(2)
 const root=process.cwd(),checkout=path.resolve(__dirname,'../../..')
 check(process.argv.length===7&&!process.execArgv.length&&[sums,primary,independent].every(digest)&&
  primary!==independent&&/^[a-f0-9]{40}$/.test(commit),'INPUT')
 disjoint([kit,checkout,root])
 for(const p of [kit,checkout,root])ancestry(p)
 const distribution=require('./private-handoff.cjs').inspect(kit,sums)
 check(distribution.commit===commit&&!distribution.reviewedInputsBound,'DISTRIBUTION')
 const sealed=k=>read(kit,k)
 const req=sealed('offline/requirements.json'),graph=sealed('mainnet/graph.json')
 const receipt=json(sealed('offline/mainnet-inputs.json')),rel=json(sealed('release.json'))
 verifySources(json(graph),rel,k=>read(checkout,k),sealed)
 verifyReceipt(json(req),json(graph),rel,sealed)
 const a=read(root,'primary.json',primary),b=read(root,'independent.json',independent)
 const rows=authors(a,b)
 const x=assemble(req,graph,rows.primary,rows.independent,receipt)
 const archive=read(kit,'readers/archive02.json',rel.archive02.sha256)
 const v=require('./readers-vector.cjs').project(root,archive,x.specification,x.reference)
 check(v.cases===14&&v.fields===122&&!v.approved&&v.certified===0&&v.privateHandlersExecuted===0,'PROJECTION')
 // Require the same distribution, operator inputs and isolated environment
 // after the in-memory projection. No existing destination is ever opened.
 require('./private-handoff.cjs').inspect(kit,sums)
 read(root,'primary.json',primary);read(root,'independent.json',independent)
 require('../audit/budget.cjs').offline()
 const receiptBytes=Buffer.from(JSON.stringify({...x.receipt,commit,releaseSumsSha256:sums,
  originalPrimarySha256:primary,originalIndependentSha256:independent,archiveSha256:sha(archive),
  matchedFields:v.fields,privateHandlersExecuted:0,approved:false})+'\n')
 const dest=path.join(root,'draft-2312a')
 fs.mkdirSync(dest,{mode:0o700})
 // Write completion receipt last. An incomplete directory is unusable.
 for(const [name,bytes] of [['exec-spec.json',x.specification],['reference-2312a.json',x.reference],['receipt.json',receiptBytes]]){
  fs.writeFileSync(path.join(dest,name),bytes,{flag:'wx',mode:0o600,flush:true})
  read(dest,name,sha(bytes))
 }
 return {status:'DRAFT_ONLY',receiptSha256:sha(receiptBytes),certified:0,deploymentAllowed:false}
}
if(require.main===module){
 process.umask(0o077)
 try{console.log(JSON.stringify(stage()))}
 catch(e){
  const allowed=['ISOLATION','NODE','INPUT','LAYOUT','DISTRIBUTION','HASH','SOURCE','EVENT','CLOCK','CASE',
   'OUTPUT','AUTHOR_FIELDS','NONCANONICAL_INPUT','ARCHIVE','INDEPENDENT_PROJECTION','HISTORY_PROFILE','PROJECTION','EEXIST']
  const reason=e?.code==='EEXIST'?'EEXIST':allowed.includes(e?.message)?e.message:'INTEGRITY'
  console.log(JSON.stringify({status:'STOP',reason,certified:0,deploymentAllowed:false}))
  process.exitCode=1
 }
}
