'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'), os=require('node:os'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {sha,PIN,read,profile,manifest,fingerprint,route}=require('./seal.cjs')
const {meter,describe,providers,limits}=require('./meter.cjs')
const {validate,verify,topology,consume}=require('./plan.cjs')
const {bridge,gate14}=require('./exercise.cjs')
const {parent}=require('./driver.cjs')
const id=()=>randomUUID()
function sample(){
  const cases=Array.from({length:14},(_,i)=>{
    const p=profile(i)
    return {...p,deadlineMs:8500,service:'case-'+i,plain:{CHAIN_ID:String(p.chain),DRY_RUN:'true'},
      argument:p.method==='fetch'?{path:({0:'/api/v5/live?network=mainnet',1:'/intent/fees',3:'/live?network=testnet'})[i],method:'GET',body:null}:[],
      expect:{fields:['mid','size'],digest:sha('[["mid","9"],["size",1]]')},
      tape:[{requestHash:sha('request'+i),source:p.chain===99901?'HYPER_INFO':'HYPER_INFO_TEST',
        ordinal:0,rank:0,status:200,retryAfter:null,body:{}}]}
  })
  return {cases,manifest:PIN,mode:'read-only'}
}
const m={consumers:sample().cases.map(({service})=>({service}))}
const t=sample().cases.map(c=>({plain:Object.keys(c.plain)}))
test('no report, manifest replacement or topology is accepted as an execution',()=>{
  assert.throws(()=>manifest(Buffer.from(JSON.stringify(m))),/MANIFEST/)
  assert.throws(()=>topology(Buffer.from(JSON.stringify(t))),/TOPOLOGY/)
  assert.throws(()=>parent('PASS_OFFLINE'),/INPUT/)
  assert.throws(()=>validate({status:'PASS_OFFLINE',cases:[]},m,t),/SCHEMA/)
})
test('all slots and both sets of proof roles are distinct',()=>{
  const rows=validate(sample(),m,t)
  for(const chain of [99901,99801]){
    assert.deepEqual(rows.slice(6).filter(p=>p.chain===chain).map(p=>p.role),
      ['reporter','witness','reconciler','verifier'])
  }
  assert.equal(bridge(1,'2026-01-01').entry,'Price2312A')
  assert.equal(bridge(13,'2026-01-01').entry,'V5Read')
})
for(const [name,edit] of Object.entries({
  empty:p=>p.cases.length=0,swap:p=>p.cases.reverse(),duplicate:p=>p.cases[12]=p.cases[6],
  foreign:p=>p.cases[1].service='other',wrongRole:p=>p.cases[4].role='verifier',
  write:p=>p.cases[2].method='prepareMarket',authority:p=>p.cases[1].argument.path='/sign/quote',
  extra:p=>p.cases[4].plain.SECRET='x',enabled:p=>p.cases[7].plain.DRY_RUN='false',
  expired:p=>p.cases[0].deadlineMs=0,exhausted:p=>p.cases[3].deadlineMs=53000,
  mixed:p=>p.cases[5].tape[0].source='HYPER_EVM',unbound:p=>p.cases[7].tape=[],
  invented:p=>p.manifest='a'.repeat(64),report:p=>p.status='PASS_OFFLINE',
  argument:p=>p.cases[7].argument=[{privateKey:'none'}],fake:p=>p.cases[8].expect.fields=['http','status']
})){
  test('plan refuses '+name,()=>{const p=sample();edit(p);assert.throws(()=>validate(p,m,t))})
}
test('business projection is exact and rejects a bare HTTP success',()=>{
  const expected=sample().cases[1].expect
  verify({mid:'9',size:1},expected)
  for(const v of [{ok:true,status:200},{mid:'9',size:2},{error:'busy',mid:'9',size:1}])
    assert.throws(()=>verify(v,expected))
})
test('gateway keeps its index, private relative import, auxiliary and library paths',()=>{
  const c={service:'case',entry:'index.js',transform:'core.js',candidateMainSha256:sha('core'),
    originals:{'index.js':sha('entry'),'core.js':sha('old'),'extra.js':sha('extra')}}
  const e=route(c,sha('lib'))
  assert.deepEqual(e.modules.map(x=>x.diskPath),['consumers/case/index.js','consumers/case/main.mjs','consumers/case/extra.js','library.mjs'])
  assert.equal(e.modules[1].virtualPath,'case/core.js')
  const pairs=e.modules.map(x=>[x.diskPath.split('/').pop(),x.sha256])
  const a=fingerprint('case',pairs)
  assert.equal(a,fingerprint('case',pairs.reverse()))
  assert.notEqual(a,fingerprint('different',pairs))
  for(const pair of pairs){
    const before=pair[1]
    pair[1]=sha('modified')
    assert.notEqual(a,fingerprint('case',pairs))
    pair[1]=before
  }
  assert.throws(()=>fingerprint('case',[pairs[0],pairs[0]]))
})
test('reject intermediate aliases, links, replacement and traversal',()=>{
  const dir=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'offline-check-')))
  try{
    const sub=path.join(dir,'sub'),f=path.join(sub,'blob')
    fs.mkdirSync(sub);fs.writeFileSync(f,'ok')
    const good=read(dir,'sub/blob',sha('ok'))
    fs.symlinkSync(sub,path.join(dir,'indirect'),'junction')
    assert.throws(()=>read(dir,'indirect/blob'),/PATH/)
    assert.throws(()=>read(dir,'../blob'),/PATH/)
    fs.linkSync(f,path.join(dir,'second'))
    assert.throws(()=>read(dir,'sub/blob'),/PATH/)
    fs.unlinkSync(path.join(dir,'second'))
    fs.writeFileSync(f,'other')
    assert.throws(()=>read(dir,'sub/blob',sha('ok')),/HASH/)
    assert.equal(good.toString(),'ok')
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
const book={type:'l2Book',coin:'HYPE'}
const request=()=>({op:'start',source:'HYPER_INFO',id:id(),rank:0,weight:1,units:2,candle:false})
const grant=async()=>({admit:true}),close=async()=>({closed:true})
test('no cross-role credit, no release without read, no duplicate UUID',async()=>{
  const ids=new Set(),a=meter(6,ids),b=meter(8,ids),x=request()
  await a.gate(x,grant)
  await assert.rejects(()=>b.physical(providers.HYPER_INFO,book,()=>{}),/UNMETERED/)
  await assert.rejects(()=>b.gate(x,grant),/START/)
  await assert.rejects(()=>a.gate({...x,op:'release'},close),/RELEASE/)
  assert.throws(()=>b.finish(),/INCOMPLETE/)
})
test('one unique financial read, admission and release per proof',async()=>{
  const ids=new Set()
  await Promise.all(Array.from({length:8},async(_,n)=>{
    const a=meter(n+6,ids),x=request()
    if(n%2)x.source+='_TEST'
    await a.gate(x,grant)
    await a.physical(providers[x.source],book,e=>assert.equal(e.units,2))
    await a.gate({...x,op:'release'},close)
    assert.equal(a.finish().closed,1)
  }))
  assert.equal(ids.size,8)
})
test('a lease is consumed once and wrong networks or methods stop',async()=>{
  const a=meter(6,new Set()),x=request()
  await a.gate(x,grant)
  await a.physical(providers.HYPER_INFO,book,()=>{})
  await assert.rejects(()=>a.physical(providers.HYPER_INFO,book,()=>{}),/UNMETERED/)
  assert.throws(()=>describe(7,providers.HYPER_INFO,book),/NETWORK_SCOPE/)
  assert.throws(()=>describe(6,providers.DRPC,{method:'write',jsonrpc:'2.0'}),/METHOD/)
})
test('batches cost all members, even if the RPC method is repeated',()=>{
  const batch=[1,2].map(id=>({jsonrpc:'2.0',method:'eth_call',params:[],id}))
  const d=describe(0,providers.HYPER_EVM,batch)
  assert.equal(d.units,2)
  assert.equal(limits.HYPER_EVM.unitsPerMinute,100)
  assert.equal(limits.HYPER_EVM_TEST.review,20)
  assert.equal(limits.HYPER_EVM.critical,40)
  assert.throws(()=>describe(0,providers.HYPER_EVM,[batch[0],batch[0]]))
})
test('reject stale candle window',()=>{
  assert.throws(()=>describe(0,providers.HYPER_INFO,{type:'candleSnapshot',
    req:{coin:'HYPE',interval:'1m',startTime:0,endTime:359999}}),/CANDLE_TIME/)
})
test('boundary of evidence is one exact response per request',()=>{
  const b={jsonrpc:'2.0',id:8,method:'eth_chainId'}
  const d={...describe(0,providers.DRPC,b),ordinal:0,rank:0}
  const q={...d,status:200,body:{jsonrpc:'2.0',result:'0x1863d'}}
  assert.equal(consume([q],d,b).body.id,8)
  assert.throws(()=>consume([],d,b),/UNEXPECTED/)
  assert.throws(()=>consume([{...q,body:{...q.body,result:'0x1'}}],d,b),/REPLAY_CHAIN/)
})
test('barrier requires 14 distinct service slots',async()=>{
  const a=gate14()
  await Promise.all(Array.from({length:14},(_,i)=>a.arrive(i)))
  a.end()
  const b=gate14()
  const waiting=b.arrive(1)
  assert.throws(()=>b.end(),/NO_OVERLAP/)
  await waiting
})

test('only the reviewed read path is available on each entrypoint',()=>{
  const src=i=>bridge(i,'2026-07-30').modules[0].contents
  assert.match(src(1),/https:\/\/private\.invalid\/intent\/fees"/)
  assert.doesNotMatch(src(1),/a\.path|a\.method|a\.body|x-internal|POST/)
  for(const i of [2,5])assert.match(src(i),/env\.SUBJECT\.check\(/)
  for(let i=0;i<14;i++)assert.doesNotMatch(src(i),/\.quote\(|\.begin\(|\.seal\(|prepareMarket|\/quote/)
  for(const [i,key,v] of [[0,'path','/quote'],[3,'path','/live?network=mainnet'],[1,'path','/intent/fees?a=1'],
    [1,'path','/intent'],[1,'method','POST'],[1,'body',{}]]){
    const a=sample();a.cases[i].argument[key]=v
    assert.throws(()=>validate(a,m,t),/ROUTE/)
  }
})
test('role-specific read schedule cannot pass with a pre-expired deadline or arguments',()=>{
  for(const [i,ms] of [[12,4350],[13,4350],[6,2900],[10,1450]]){
    const a=sample();a.cases[i].deadlineMs=ms
    assert.throws(()=>validate(a,m,t),/DEADLINE/)
  }
  for(const i of [2,4,5,6,12]){
    const a=sample();a.cases[i].argument=['input']
    assert.throws(()=>validate(a,m,t),/ARGS/)
  }
})
test('cross-role or unsafe replies cannot count even with a matching digest',()=>{
  const a=sample().cases[6],response={chain:99901,role:'reporter',writes:0,maySign:false,authorizedOnChain:true,mid:'9',size:1,
    identity:'NOT_CONFIGURED',contract:'VERIFIED_V5',issues:[],prices:{hyperChain:999,agree:true,validSpread:true}}
  verify(response,a.expect,6)
  for(const edit of [{identity:'MATCH'},{identity:undefined},{ready:false},{paused:true},
    {contract:'PAUSED_GENESIS'},{contract:undefined},{issues:undefined},{prices:{...response.prices,agree:false}},
    {prices:{...response.prices,hyperChain:998}},{chain:99801},{role:'witness'},{writes:1},{maySign:true},{issues:['missing']},{authorizedOnChain:false}])
    assert.throws(()=>verify({...response,...edit},a.expect,6))
})

test('an alternate runtime is opt-in and an unsigned archive is never executed',()=>{
  const c=require('./compat.cjs')
  assert.throws(()=>c.authenticate(Buffer.from('invalid')),/RUNTIME_HASH|WORKERD/)
  assert.equal(c.release,'2026-12-27')
  assert.equal(new Set(Object.values(c.assets).map(row=>row[2])).size,2)
})

test('workerd CLI release must match exactly with or without the build line',()=>{
  const {versionMatches}=require('./compat.cjs')
  const v='workerd 2026-12-27'
  for(const s of [v,v+'\nv8 15.1.2\n',v+'\r\nv8 15.1.2.3\r\n'])assert.equal(versionMatches(s),true)
  for(const s of ['',v+'x',v+'\nv8 ',v+'\nwarn',v+'\nv8 15.1.2\nextra','workerd 2026-07-30\nv8 15.1.2'])
    assert.equal(versionMatches(s),false)
})

test('each proof role needs its own Elysium, HyperEVM and Info observations',()=>{
  const {evidencePaths}=require('./exercise.cjs')
  for(let i=6;i<14;i++){
    const suffix=i%2?'_TEST':''
    const events=[
      {source:'HYPER_INFO'+suffix,types:['clearinghouseState'],rank:0},
      {source:'HYPER_EVM'+suffix,types:['eth_call'],rank:0},
      {source:'KINETIQ'+suffix,types:['eth_call'],rank:0}]
    evidencePaths(i,events)
    assert.throws(()=>evidencePaths(i^1,events),/PROOF/)
    for(let j=0;j<3;j++){
      assert.throws(()=>evidencePaths(i,events.filter((_,k)=>k!==j)),/PROOF/)
      assert.throws(()=>evidencePaths(i,events.map((e,k)=>k===j?{...e,rank:1}:e)),/PROOF/)
    }
  }
})
test('a paused or unhealthy coordinator cannot prove an active check',()=>{
  for(const i of [2,5]){
    const check={mid:'9',size:1,contract:'VERIFIED_V5',paused:false}
    const expected=sample().cases[i].expect
    verify(check,expected,i)
    for(const edit of [{paused:true},{healthy:false},{ready:false},{contract:'PAUSED_GENESIS'}])
      assert.throws(()=>verify({...check,...edit},expected,i),/PROOF/)
  }
})
