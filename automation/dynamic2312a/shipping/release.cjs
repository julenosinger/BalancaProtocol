'use strict'
// Offline assembly, only tracked source and the immutable PUBLIC ledger
// projection. No account tokens, private bundles, signing or upload client.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict')
const {execFileSync:exec}=require('node:child_process')
const {createHash}=require('node:crypto')
const hash=data=>createHash('sha256').update(data).digest('hex')
const git=(...args)=>exec('git',args,{encoding:'utf8'}).trim()
const {PIN}=require('../audit/seal.cjs'),{TOPOLOGY}=require('../audit/plan.cjs')
const {source,fields}=require('../private-vector.cjs')
const actual=git('rev-parse','HEAD')
const base='8d62e1d9fe7e919c473017aeaa96c58c17205630'
const branch='feature/prommx-2.3.12a-shared-infrastructure-reliability'
const preview='https://prommx-2312a-preview.julenosinger.workers.dev'
async function assemble(root){
 a(p.isAbsolute(root))
 if(process.env.GITHUB_SHA)a.equal(actual,process.env.GITHUB_SHA)
 if(process.env.GITHUB_REF_NAME)a.equal(branch,process.env.GITHUB_REF_NAME)
 git('merge-base','--is-ancestor',base,actual)
 a.equal(git('diff','--name-only',base,actual,'--','.',':!automation/dynamic2312a',':!.github/workflows/dynamic2312a.yml',':!.github/workflows/review-regression2312a.yml'),'')
 const write=(name,x)=>fs.writeFileSync(p.join(root,name),typeof x==='string'?x:JSON.stringify(x,null,2)+'\n',{flag:'wx',mode:0o600})
 const read=name=>fs.readFileSync(p.join(root,name))
 const readers=JSON.parse(read('readers/manifest.json'))
 a.equal(readers.readers.length,14)
 a.equal(readers.controller.sharedBy,14)
 a.equal(readers.publicRoutes.length,0)
 a.equal(readers.deploymentAllowed,false)
 for(const [name,value] of Object.entries(readers.sha256))a.equal(hash(read('readers/'+name)),value)
 const mainnetGraph=await require('./mainnet-bundle.cjs').stage(root,readers)
 const stages=source()
 a(stages.exercise.includes('const reviewedPin=null')&&stages.exercise.includes('const referencePin=null'))
 fs.mkdirSync(p.join(root,'offline'))
 // Only export the bound read-only entry, never the generic fixture mount.
 const bundle=require('../../../vault/node_modules/esbuild').buildSync({
  stdin:{contents:"import {attachLiquidity} from './economy-panel.cjs';export {attachLiquidity}",resolveDir:__dirname},
  format:'esm',platform:'browser',target:'es2022',bundle:true,write:false,minify:true,metafile:true})
 const panel=bundle.outputFiles[0].text
 a.deepEqual(Object.values(bundle.metafile.outputs)[0].exports,['attachLiquidity'])
 a.ok(!/eth_sendTransaction|eth_sign|personal_sign|fetch\s*\(|\/intent\/fees/.test(panel))
 write('mainnet/pmx-ui.mjs',panel)
 for(const file of ['stage-preview11.cjs','mainnet-session.md','liquidity-mainnet.md','independent-inputs.cjs'])
  write('offline/'+file,git('show',actual+':automation/dynamic2312a/shipping/'+file)+'\n')
 console.log('PMX_UI_2312A MAINNET=99901 HANDOFF=0 SHA256='+hash(panel))
 for(const [name,data] of Object.entries(stages)){
  a(name==='audit.test'||/^[a-zA-Z0-9_-]+$/.test(name))
  write('offline/'+name+'.cjs',data)
 }
 write('README.md',git('show',actual+':automation/dynamic2312a/shipping/README.md')+'\n')
 const scope=require('./isolated-scope.cjs')
 fs.mkdirSync(p.join(root,'shipping'))
 write(scope.name,scope.source())
 write('offline/capacity.md',git('show',actual+':automation/dynamic2312a/shipping/capacity.md')+'\n')
 write('offline/private-handoff.cjs',git('show',actual+':automation/dynamic2312a/shipping/private-handoff.cjs')+'\n')
 const profiles=Object.fromEntries(readers.readers.map(({file,id})=>['readers/'+file,{
  RPC_CAPACITY:scope.name+'#'+scope.entrypoint(id),descriptor:'readers/manifest.json'}]))
 a.equal(Object.keys(profiles).length,14)
 write('offline/economy-settlement.md',git('show',actual+':automation/dynamic2312a/shipping/economy-settlement.md')+'\n')
 const ref=[
 'automation/v5/runtime234.cjs','automation/v5/releases234.cjs','automation/controlled/post-config.cjs',
 'automation/v5/tokens23.cjs','automation/live239/release.json',
 'automation/dynamic2312a/shipping/mainnet-session.cjs','automation/dynamic2312a/shipping/independent-inputs.cjs',
 'automation/dynamic2312a/shipping/draft-mainnet.cjs','automation/dynamic2312a/audit/budget.cjs',
 'automation/dynamic2312a/shipping/coverage-close.cjs','automation/dynamic2312a/shipping/inventory-cycle.cjs',
 'automation/dynamic2312a/shipping/signed-maximum.cjs','automation/dynamic2312a/shipping/launch-check.cjs',
 'automation/dynamic2312a/shipping/economy-receipts.cjs',
 'automation/dynamic2312a/shipping/economy-settlement.cjs',
 'automation/dynamic2312a/shipping/economy-settlement.md',
 'automation/dynamic2312a/shipping/history-link.cjs',
 'automation/dynamic2312a/shipping/history-link.mjs',
 'automation/dynamic2312a/shipping/private-handoff.cjs',
 'automation/group.cjs','automation/dynamic2312a/shipping/frame-views.cjs',
 'automation/dynamic2312a/shipping/readers-state.cjs','automation/dynamic2312a/shipping/readers-price.cjs',
 'automation/dynamic2312a/published-depth.cjs',
 'automation/dynamic2312a/shipping/economy-stress.cjs',
 'automation/dynamic2312a/shipping/economy-margin.cjs',
 'automation/dynamic2312a/shipping/history-provider.mjs',
 'automation/dynamic2312a/shipping/isolated-scope.cjs',
 'automation/dynamic2312a/shipping/capacity-wire.cjs',
 'automation/dynamic2312a/shipping/capacity-live.cjs',
 'automation/dynamic2312a/shipping/capacity-native.cjs',
 'automation/dynamic2312a/shipping/book-bound.cjs',
 'automation/dynamic2312a/shipping/pool-rpc.mjs','automation/dynamic2312a/shipping/pool-build.cjs',
 'automation/dynamic2312a/shipping/paired-gas.cjs','automation/dynamic2312a/shipping/fee-buffer.cjs',
 'automation/dynamic2312a/shipping/pacing.cjs','automation/dynamic2312a/shipping/review-pair.cjs','automation/dynamic2312a/shipping/readers-refresh.cjs',
 'automation/live239/market-frame.cjs','automation/live239/network.cjs','automation/live239/policy.cjs','automation/live239/execution-price.cjs',
 'automation/dynamic2312a/shipping/readers-vector.cjs','automation/dynamic2312a/audit/seal.cjs','automation/dynamic2312a/audit/plan.cjs','automation/dynamic2312a/private-reference.cjs','automation/dynamic2312a/private-vector.cjs',
 'automation/lab/role-oracle.cjs','automation/lab/archive-oracle.cjs','automation/lab/continuity02.cjs',
 'automation/dynamic2312a/paired-entry.cjs','automation/live2312a/policy.cjs','automation/v5/testnet-history233.json',
 'vault/package-lock.json','worker/parallel2312a.mjs']
 const pins=Object.fromEntries(ref.map(name=>[name,hash(exec('git',['show',actual+':'+name],{maxBuffer:8*1024*1024}))]))
 a.equal(pins['automation/live2312a/policy.cjs'],'b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03')
 write('offline/requirements.json',{expectedModulesSha256:PIN,topologySha256:TOPOLOGY,
  inputs:['expected-modules.json','topology.json','sealed','lab/prepared','lab/prepared/originals','exec-spec.json','reference-2312a.json'],
  reviewedSpecSha256:null,independentlyReviewedReferenceSha256:null,
  requiredMode:'independent-read-only',cases:readers.readers.map((v,i)=>({id:v.id,chain:v.chain,role:v.role,fields:fields(i)})),
  physicalMeterRequired:true,publicExamplesAccepted:false,ready:false})
 const shape=require('./independent-inputs.cjs').bind(read('offline/requirements.json'),read('mainnet/graph.json'))
 a.equal(shape.graphSha256,mainnetGraph)
 a.equal(shape.selectedFields,66);a.equal(shape.selected,8)
 const selected=JSON.parse(read('offline/requirements.json')).cases.filter(x=>x.chain===99901)
 a.deepEqual(selected.map(x=>x.id),[1,2,3,5,7,9,11,13])
 a.deepEqual(selected.map(x=>x.fields.length),[7,5,5,5,11,11,11,11])
 a.deepEqual(selected.map(x=>x.role),['reader','executor','automation','oracle','reporter','witness','reconciler','verifier'])
 write('offline/mainnet-inputs.json',{...shape,selected,commit:actual,
   stageSha256:hash(read('offline/independent-inputs.cjs')),sessionSha256:pins['automation/dynamic2312a/shipping/mainnet-session.cjs']})
 console.log('MAINNET_INPUTS_2312A REQUIREMENTS='+shape.requirementsSha256+' SHAPE='+shape.selectedShapeSha256+
  ' GRAPH='+shape.graphSha256+' INPUTS='+hash(read('offline/mainnet-inputs.json'))+' CERTIFIED=0')
 write('release.json',{phase:'2.3.12A',commit:actual,branch,base,preview,pins,toolchain:{node:process.versions.node,
  esbuild:require('../../../vault/node_modules/esbuild').version},
  bindings:{'site/index.mjs':{PUBLIC_READ:'infrastructure/history-reader.mjs',PRICE_2312A:'unchanged:Price2312A',EXECUTOR:'unchanged'},
   'infrastructure/history-reader.mjs':{ARCHIVE_TRUST:null,ARCHIVE_CAPACITY:'infrastructure/archive-capacity.mjs',ARCHIVE_EGRESS:'infrastructure/history-archive.mjs',LEGACY_READ:'prommx-237-preview',RISK_SUMMARY:'infrastructure/risk.mjs#RiskSummary2312A',RPC_CAPACITY:'infrastructure/capacity.mjs',descriptor:'capacity.json'},
   'infrastructure/history-archive.mjs':{ARCHIVE_UPSTREAM:'closed',ARCHIVE_TRUST:null},
   [scope.name]:{COMMON:'infrastructure/capacity.mjs'},...profiles,
   'infrastructure/risk.mjs':{entrypoint:'Risk2312A',summaryEntrypoint:'RiskSummary2312A',cron:'* * * * *',RISK_WINDOWS:'RiskWindows',READER_SET:'readers/router.mjs#ReaderSet2312A',network:'testnet',utcSeconds:[50,2]}},
  liquidity:{module:'mainnet/pmx-ui.mjs',sha256:hash(panel),service:'private/economy.cjs',route:null,enabled:false},
  mainnetGraph:{file:'mainnet/graph.json',sha256:mainnetGraph,operational:false},
  archive02:readers.archive,publicRoutesAddedToFinancialServices:0,signedOrCertified:0,
  privateInputsIncluded:false,operationalApproval:false,automaticDeployment:false})
 const session=require('./mainnet-session.cjs')
 const graph=JSON.parse(read('mainnet/graph.json')),rel=JSON.parse(read('release.json'))
 session.verifySources(graph,rel,name=>fs.readFileSync(p.resolve(name)),read)
 session.verifyReceipt(JSON.parse(read('offline/requirements.json')),graph,rel,read)
 console.log('MAINNET_SEAL_2312A FIELD_RECEIPT=66 CERTIFIED=0')
 const names=fs.readdirSync(root,{recursive:true}).sort().filter(k=>{
  a(/^[A-Za-z0-9_.\/-]+$/.test(k))
  const item=fs.lstatSync(p.join(root,k))
  a(item.isFile()||item.isDirectory())
  return item.isFile()
 })
 for(const item of ['mainnet/graph.json','mainnet/common.mjs','mainnet/profiles.mjs','mainnet/readset.mjs','private/history-link.cjs','infrastructure/history-link.mjs','site/index.mjs','site/candidate.mjs','infrastructure/risk.mjs','infrastructure/history-reader.mjs',
 'infrastructure/capacity.mjs','infrastructure/history-archive.mjs','infrastructure/archive-capacity.mjs',
 'readers/router.mjs','readers/02.mjs','private/economy.cjs','private/history-provider.mjs'])a(names.includes(item),item)
 write('SHA256SUMS',names.map(k=>hash(read(k))+'  '+k+'\n').join(''))
 const handoff=require('./private-handoff.cjs').inspect(root,hash(read('SHA256SUMS')))
 a(handoff.profiles===14&&handoff.r0===8&&!handoff.reviewedInputsBound)
 console.log('OFFLINE_2312A PROFILES=14 R0=8 REVIEWED_INPUTS=0 PRIVATE=0 CERTIFIED=0')
 console.log('CANDIDATE_2312A SHA256SUMS='+hash(read('SHA256SUMS'))+' FILES='+names.length+' PRIVATE_INPUTS=0 PUBLISHED=0')
}
if(require.main===module)assemble(process.argv[2])
