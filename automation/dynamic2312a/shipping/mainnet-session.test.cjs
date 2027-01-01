'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {bound,summarize}=require('./mainnet-session.cjs')
const {fields}=require('../private-vector.cjs')
const seal=require('../audit/seal.cjs')
const {matrix}=require('./mainnet-budget.cjs')
const {sha}=seal
test('consolidated output binds each Mainnet closure to the actual reader and meter, without approval',()=>{
 const cases=Array.from({length:14},(_,i)=>({id:i+1,...seal.profile(i),fields:fields(i)}))
 const req={cases,reviewedSpecSha256:null,independentlyReviewedReferenceSha256:null,
  expectedModulesSha256:seal.PIN,topologySha256:require('../audit/plan.cjs').TOPOLOGY}
 const routes={WINDOW_02:{name:'common',entrypoint:'Window02'},ROOM_01:{name:'common',entrypoint:'Window01'}}
 const topology=[{name:'readset',serviceBindings:routes},{name:'profiles',serviceBindings:{COMMON:'common'}},
  {name:'common',durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}]
 const g={chain:99901,topology,selected:matrix().map(x=>x.id),target:'prommx-239-executor-mainnet',
  deploymentAllowed:false,maySign:false,writes:0,certified:0,executable:false,privateInputs:0,
  entry:'ReaderSet2312A.reviewCost',owner:'Window02',activeBindingChanged:false,
  policy:'b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03'}
 a.throws(()=>bound(req,g),/REVIEW_REQUIRED/)
 const profiles=cases.map(({id,chain,role})=>{
  const n=String(id).padStart(2,'0'),binding='READER_'+n,name='reader'+n
  if(chain===99901){
   routes[binding]={name,entrypoint:id<7?'Review2312A':'Observation2312A'}
   topology.push({name,file:'readers/'+n+'.mjs',sha256:sha(n),serviceBindings:{RPC_CAPACITY:{name:'profiles',entrypoint:'Meter'+n}}})
  }
  return {id,chain,role,binding,meter:'shipping/reader-scope.mjs#Meter'+n,readerSha256:sha(n),elapsedMs:1,closed:1,denied:0}
 })
 const out={profiles,code:'PRIVATE_LOCAL_VECTOR_MATCH',matched:14,commit:'unit',releaseSumsSha256:sha('test'),
  specSha256:req.reviewedSpecSha256=sha('invalid-a'),referenceSha256:req.independentlyReviewedReferenceSha256=sha('invalid-b'),
  expectedModulesSha256:seal.PIN,topologySha256:req.topologySha256,writes:0,certified:0,deploymentAllowed:false,
  maySign:false,executable:false,liveProviderVerification:false}
 const run=()=>summarize(req,g,out,sha('test'),'unit')
 a.equal(run().certified,0)
 a.deepEqual(run().results.map(x=>x.id),[1,2,3,5,7,9,11,13])
 profiles[1].closed=0;a.throws(run,/PROFILE/);profiles[1].closed=1
 routes.READER_13.name='reader11';a.throws(run,/PROFILE/)
})

test('session verifies pinned projection bytes and every Mainnet graph node before replay',()=>{
 const {disjoint,verifySources}=require('./mainnet-session.cjs')
 const path=require('node:path'),dir=k=>path.resolve('local-session-test',k)
 disjoint(['kit','checkout','lab'].map(dir))
 a.throws(()=>disjoint(['kit','checkout','kit/lab'].map(dir)),/LAYOUT/)
 a.throws(()=>disjoint(['kit','checkout','checkout'].map(dir)),/LAYOUT/)
 const names=['common','profiles','readset',...'01 02 03 05 07 09 11 13'.split(' ').map(n=>'reader'+n)]
 const topology=names.map(name=>{
  const file=name.startsWith('reader')?'readers/'+name.slice(-2)+'.mjs':'mainnet/'+name+'.mjs'
  return {file,name,sha256:sha(file)}
 })
 const policy=sha('automation/live2312a/policy.cjs')
 const rel={pins:new Proxy({},{get:(_,k)=>sha(k)}),automaticDeployment:false,operationalApproval:false,
  mainnetGraph:{operational:false}}
 const run=(local=x=>x,read=x=>x)=>verifySources({policy,publicRoutes:[],topology},rel,local,read)
 run()
 a.throws(()=>run(x=>x+' '),/CHECKOUT/)
 a.throws(()=>run(undefined,x=>x==='mainnet/common.mjs'?'changed':x),/GRAPH_BYTES/)
 topology.pop();a.throws(()=>run(),/GRAPH_BYTES/)
})

test('the private runner forwards only enumerated stop causes, never payloads',()=>{
 const {stopped}=require('./mainnet-session.cjs')
 const wrap=patch=>stopped({status:1,stderr:Buffer.alloc(0),stdout:Buffer.from(JSON.stringify({
  code:'STOP',stage:'RESTART_AND_REPLAY',reason:'CLOSURE',writes:0,certified:0,maySign:false,
  deploymentAllowed:false,executable:false,...patch}))})
 a.deepEqual(wrap({details:'ignored'}),{stage:'RESTART_AND_REPLAY',reason:'CLOSURE'})
 for(const p of [{stage:'bad'},{reason:'bad'},{writes:1},{maySign:true}])a.equal(wrap(p),undefined)
})
