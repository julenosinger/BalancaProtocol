'use strict'
// Public regression checks only. No operator inputs, no captured requests or private Workers.
const {test}=require('node:test')
const a=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {createRequire}=require('node:module')
const c=require('./c5.cjs')
const root=process.env.PUBLIC_ROOT
const api=c.framework(root)
const layout=Array.from({length:14},()=>({
  plain:['DRY_RUN','MAX_DAILY_WRITES','AUTOMATION_ENABLED','AUTO_HEDGE_ENABLED','CHAIN_ID','ENVIRONMENT','EXCLUDE_ME'],
  services:[['OTHER',0,null]],objects:[],d1:[]
}))
const rows=()=>Array.from({length:14},()=>({...c.zero(),lateral:0,outcome:'NON_2XX'}))
test('public controls have no operator inputs',()=>{
  for(const name of ['sealed','lab/prepared','exec-spec.json','topology.json','expected-modules.json'])
    a.equal(fs.existsSync(path.join(root,name)),false)
})
test('read-only paths, chain flags, no secrets or calls for seals',()=>{
  const p=c.negativePlan(api,layout)
  a.equal(p.length,14)
  a.throws(()=>c.negativePlan(api,layout.slice(1)))
  for(const [i,x] of p.entries()){
    a.equal(x.plain.DRY_RUN,'true')
    a.equal(x.plain.AUTOMATION_ENABLED,'false')
    a.equal(x.plain.AUTO_HEDGE_ENABLED,'false')
    a.equal(x.plain.MAX_DAILY_WRITES,'0')
    a.equal(x.plain.CHAIN_ID,String(i>1&&i%2?99801:99901))
    a.equal(x.plain.EXCLUDE_ME,undefined)
    if(x.p.method==='fetch')a.equal(x.arg.method,'GET')
    else a.deepEqual(x.arg,[])
  }
  a.equal(p[1].arg.path,'/intent/fees')
  for(const i of [2,5])a.equal(p[i].p.method,'check')
  for(const x of p.slice(6))a.equal(x.p.method,'sample')
})
test('unexpected output and unsafe results cannot be a positive result',()=>{
  a.equal(c.disposition({ok:true}),'UNVERIFIED')
  a.equal(c.disposition({error:'DONT_PRINT'}),'REFUSED')
  a.equal(c.disposition({writes:1}),'UNSAFE')
  a.equal(c.disposition({maySign:true}),'UNSAFE')
  a.equal(c.disposition(null),'UNVERIFIED')
})
test('no zero-participant, partial or unmetered match; never print caller data',()=>{
  const r={sent:14,peak:14,other:0,rows:rows()}
  a.throws(()=>c.summarize({...r,rows:[]}))
  a.throws(()=>c.summarize({...r,peak:13}))
  a.throws(()=>c.summarize({...r,other:1}))
  a.throws(()=>c.summarize({...r,sent:0}))
  a.equal(c.summarize(r).quiet.length,14)
  a.equal(c.summarize(r).bad.length,14)
  const x=r.rows[3]
  Object.assign(x,{started:1,admitted:1,blocked:1,privateField:'MUST_NOT_PRINT'})
  a.equal(c.summarize(r).hits.length,0)
  x.released=1
  a.deepEqual(c.summarize(r).hits,['04'])
  a.equal(JSON.stringify(c.summarize(r)).includes('MUST_NOT_PRINT'),false)
  x.outcome='UNVERIFIED'
  a.ok(c.summarize(r).bad.includes('04'))
  x.outcome='MUST_NOT_PRINT'
  a.throws(()=>c.summarize(r))
})
test('one closed lease per denied read, no credential headers, no off-scope or unmetered reads',async()=>{
  const mock={...api,call:async(_,x)=>x.op==='start'?{admit:true}:{closed:true}}
  const row=c.zero()
  const io=c.monitors(mock,6,new Set(),()=>null,{Response},row)
  const req=(url,body,headers)=>new Request(url,{method:'POST',body:JSON.stringify(body),headers})
  const gate=x=>io.capacity(req('https://capacity.invalid/read',x))
  const id='01234567-1234-4567-9abc-123456789012'
  const r={op:'start',id,rank:0,weight:1,source:'KINETIQ',candle:false}
  const read=()=>req('https://rpc.elysium.kinetiq.xyz/',{method:'eth_call',jsonrpc:'2.0',id:1,params:[]})
  a.equal((await gate(r)).status,200)
  const res=await io.outbound(read())
  a.equal(res.status,403)
  a.equal(await res.text(),'')
  a.equal((await gate({...r,op:'release'})).status,200)
  a.equal(row.released,1)
  a.equal(row.blocked,1)
  a.equal(row.paths,4)
  a.equal(row.invalid,0)
  a.equal((await io.outbound(read())).status,403)
  a.equal((await gate({...r,source:'KINETIQ_TEST'})).status,403)
  a.equal((await io.outbound(req('https://offline.invalid/',{},{cookie:'rejected'}))).status,403)
  a.equal((await io.outbound(req('https://offline.invalid/',{}))).status,403)
  a.equal(row.invalid,4)
})
test('public negative control only: real December runtime, 14 overlapping bridge calls, no upstream or private modules',async()=>{
  const tmp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'c5-ci-'))
  const cwd=process.cwd()
  try{
    process.chdir(tmp)
    const {configure}=require(path.join(root,'audit-2312a/compat.cjs'))
    const date=configure(root,tmp,true)
    const sdk=createRequire(path.join(root,'package.json'))('miniflare')
    const code=[
      "import {WorkerEntrypoint} from 'cloudflare:workers';",
      'export default class Test extends WorkerEntrypoint {',
      ' async sample(){return {ok:false}}',
      ' async check(){return {ok:false}}',
      ' async fetch(){return Response.json({ok:false})}',
      '}',
      'export class V5Read extends Test {}',
      'export class V5Coordinator extends Test {}',
      'export class Price2312A extends Test {}'
    ].join('\n')
    const workers=layout.map((_,i)=>({name:'example-'+i,compatibilityDate:date,modules:[
      {type:'ESModule',path:'example-'+i+'/entry.mjs',contents:code}]}))
    const empty="import {DurableObject} from 'cloudflare:workers'; export class ReadBudget extends DurableObject {} export default {fetch(){return new Response(null,{status:403})}}"
    const value=await c.probe(api,sdk,tmp,date,workers,empty,layout)
    a.equal(value.rows.length,14)
    a.deepEqual(value.rows.map(r=>r.outcome),Array(14).fill('REFUSED'))
    a.equal(c.summarize(value).quiet.length,14)
    a.equal(c.summarize(value).hits.length,0)
    // A second run uses public, intentionally failing inputs. No private code.
    const stubs=workers.map((w,i)=>{
      const suffix=i%2?'_TEST':''
      const source='HYPER_INFO'+suffix
      const addr=api.providers[source]
      const body=[
        'const id=crypto.randomUUID(),source='+JSON.stringify(source)+';',
        'const call=async op=>(await this.env.RPC_CAPACITY.fetch("https://capacity.invalid/read",{method:"POST",body:JSON.stringify({op,source,id,weight:1,units:2,candle:false,rank:0})})).json();',
        'if(!(await call("start")).admit)throw Error();',
        'const r=await fetch('+JSON.stringify(addr)+',{method:"POST",body:JSON.stringify({type:"l2Book"})});',
        'if(r.status!==403||!(await call("release")).closed)throw Error();',
        'return {ok:false}'
      ].join('')
      let src=code
      if(i>=6)src=src.replace('sample(){return {ok:false}}','sample(){'+body+'}')
      if(i===1||i===3)src=src.replace('return Response.json({ok:false})',
        'return new Response("DO_NOT_PRINT",{status:'+(i===1?409:503)+'})')
      return {...w,modules:[{...w.modules[0],contents:src}]}
    })
    const fixture=empty.replace('fetch(){return new Response(null,{status:403})}',
      'async fetch(r){return Response.json((await r.json()).op==="start"?{admit:true}:{closed:true})}')
    const run=await c.probe(api,sdk,tmp,date,stubs,fixture,layout)
    a.deepEqual(run.rows[1].notes,{HTTP_409:1})
    a.deepEqual(run.rows[3].notes,{HTTP_503:1})
    a.deepEqual(c.summarize(run).hits,['07','08','09','10','11','12','13','14'])
    a.equal(JSON.stringify(run).includes('DO_NOT_PRINT'),false)
    // Import the public Oracle sample implementation verbatim. Dependencies
    // below are public, offline test doubles with an empty local database.
    const obs=structuredClone(layout)
    obs[4].services=[['REPORTER',6,null],['VERIFIER',12,null]]
    for(const i of [6,12])obs[i].d1=['DB']
    const local=structuredClone(stubs)
    const oracle=fs.readFileSync(path.resolve(__dirname,'../activation21/oracle.mjs'),'utf8')
    const mod=(name,contents)=>({type:'ESModule',path:'oracle-test/'+name,contents})
    local[4].modules=[
      mod('a/oracle.mjs','const ENVIRONMENT21="mainnet";\n'+oracle),
      mod('config.cjs','export default {check(v){if(!v)throw Error()}}'),
      mod('a/guards.cjs','export default {locked(){return 99901}}'),
      mod('a/collect.cjs','export default {async tape(){await new Promise(r=>setTimeout(r,75));return {chain:99901,error:"DENIED"}}}')
    ]
    for(const [i,w] of local.entries()){
      if(i<6)continue
      const m=w.modules[0]
      // The historic stub reused START fields on RELEASE. The real client sends
      // only id, source, op and its bounded outcome metadata on that channel.
      m.contents=m.contents.replace('{op,source,id,weight:1,units:2,candle:false,rank:0}',
        'op==="start"?{op,source,id,weight:1,units:2,candle:false,rank:3}:{op,source,id,failed:false,limited:false,wait:0,inconclusive:false,partial:false}')
      if(i!==6&&i!==12)continue
      const inspect=[
        'async inspect(...args){if(args.length)throw Error();',
        'try{await this.env.DB.prepare("SELECT stopped FROM release21").first()}',
        'catch{return {role:'+JSON.stringify(api.profile(i).role)+',chain:99901,writes:0,maySign:false,state:"EMPTY_DB"}}',
        'throw Error() }'
      ].join('')
      m.contents=m.contents.replace('async fetch(){',inspect+' async fetch(){')
    }
    // No extra Workers for alternative roles, chains, routes or incorrect bindings.
    const wrong=structuredClone(obs)
    wrong[4].services[0][1]=7
    a.throws(()=>c.inspections(wrong,local,date,[],[],sdk,()=>a.fail()))
    const native=await c.probe(api,sdk,tmp,date,local,fixture,obs,true)
    a.equal(native.rows[4].notes.REPORTER_INSPECT,1)
    a.equal(native.rows[4].notes.VERIFIER_INSPECT,1)
    a.equal(native.rows[4].outcome,'UNVERIFIED')
    a.equal(native.rows[4].lateral,0)
    for(const r of native.rows.slice(6)){
      a.equal(r.notes.R3,1)
      a.equal(r.paths,0)
      a.equal(r.released,1)
      a.equal(r.invalid,0)
    }
    a.deepEqual(c.traceSummary(native).total,[8,8,8,0,8,8,0])
    a.throws(()=>c.summarize(native))

  }finally{
    process.chdir(cwd)
    fs.rmSync(tmp,{force:true,recursive:true})
  }
})

// Only the public reference config is read. All tests below use throwaway inputs.
test('legacy dry-run projection rejects the previous six-field config and requires all public fields',()=>{
  const cfg=require('../config.cjs')
  const old=c.negativePlan(api,layout)
  a.throws(()=>cfg.validate(old[3].plain),/INVALID_ENVIRONMENT/)
  a.throws(()=>c.checkLayout(layout))
  const t=structuredClone(layout)
  for(const i of [3,9,11])t[i].plain=Object.keys(cfg.vars)
  c.checkLayout(t)
  const now=c.negativePlan(api,t)
  for(const [i,x] of now.entries()){
    if(![3,9,11].includes(i)){a.deepEqual(x,old[i]);continue}
    a.deepEqual(x.plain,cfg.vars)
    a.doesNotThrow(()=>cfg.validate(x.plain))
    for(const k of Object.keys(cfg.vars)){
      const broken={...x.plain}
      delete broken[k]
      a.throws(()=>cfg.validate(broken),/INVALID_ENVIRONMENT/)
      const changed=structuredClone(t)
      changed[i].plain=Object.keys(broken)
      a.throws(()=>c.checkLayout(changed))
    }
  }
  a.deepEqual(now[3].arg,{path:'/live?network=testnet',method:'GET',body:null})
  a.equal(Object.values(now[1].plain).includes('LIVE'),false)
})
const infoURL='https://api.hyperliquid.xyz/info'
const post=(url,x)=>new Request(url,{method:'POST',body:JSON.stringify(x)})
const start=(n,props={})=>({id:String(n).padStart(36,'a'),op:'start',source:'HYPER_INFO',
  rank:0,weight:1,units:2,candle:false,...props})
const success=async(_,x)=>x.op==='start'?{admit:true}:{closed:true}
function fixture(call=success,i=8){
  const row=c.zero()
  const io=c.monitors({...api,call},i,new Set(),()=>null,{Response},row)
  const gate=r=>io.capacity(post('https://capacity.invalid/read',r))
  const end=r=>gate({...r,op:'release'})
  const block=(type='l2Book')=>io.outbound(post(infoURL,{type}))
  return {io,row,gate,end,block}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
test('unchanged meter rejects two indistinguishable grants, no arbitrary pairing',async()=>{
  const m=api.meter(8,new Set())
  for(const n of [1,2])await m.gate(start(n),async()=>({admit:true}))
  for(const type of ['l2Book','clearinghouseState'])
    await a.rejects(m.physical(infoURL,{type},()=>a.fail()),/UNMETERED/)
  for(const n of [1,2])await a.rejects(m.gate(start(n,{op:'release'}),()=>a.fail()),/RELEASE/)
  a.throws(()=>m.finish(),/INCOMPLETE/)
})
test('equal tuples wait until verified close; other costs never wait; no grants transferred',async()=>{
  const seen=[]
  const {io,row,gate,end,block}=fixture(async(_,x)=>{if(x.op==='start')seen.push(x.id);return success(_,x)})
  const x=start(1),y=start(2),z=start(3,{units:20})
  await gate(x)
  const waiting=gate(y)
  await tick()
  await gate(z)
  a.deepEqual(seen,[x.id,z.id])
  a.equal((await block()).status,403)
  a.equal((await block('openOrders')).status,403)
  await end(z)
  a.equal(seen.length,2)
  await end(x)
  a.equal((await waiting).status,200)
  a.deepEqual(seen,[x.id,z.id,y.id])
  await block('clearinghouseState')
  await end(y)
  io.finish()
  a.deepEqual([row.started,row.blocked,row.released,row.invalid,row.paths],[3,3,3,0,1])
  a.deepEqual(row.notes,{WAIT:1})
})
test('timeout or cancellation never unlocks the owner or fabricates a close',async()=>{
  const {io,row,gate,end,block}=fixture()
  await gate(start(1))
  const ab=new AbortController()
  const req=post('https://capacity.invalid/read',start(3))
  const wait=gate(start(2))
  const cancel=io.capacity(new Request(req,{signal:ab.signal}))
  await tick()
  ab.abort()
  a.equal((await wait).status,403)
  a.equal(row.notes.PAIR_TIMEOUT,1)
  a.equal(row.admitted,1)
  await block()
  await end(start(1))
  a.equal((await cancel).status,403)
  a.equal(row.notes.ABORT,1)
  a.equal(row.released,1)
  a.equal(row.admitted,1)
  io.finish()
})
test('unknown dispatch is quarantined, early release and duplicate outbound cannot count',async()=>{
  let calls=0
  const uncertain=fixture(async()=>{calls++;throw Error('DO_NOT_LOG')})
  await uncertain.gate(start(1))
  await uncertain.gate(start(2))
  a.equal(calls,1)
  a.equal(uncertain.row.admitted,0)
  a.equal(uncertain.row.notes.PAIR_TIMEOUT,1)
  a.ok(!JSON.stringify(uncertain.row).includes('DO_NOT_LOG'))
  const {row,io,gate,end,block}=fixture()
  await gate(start(1))
  a.equal((await end(start(1))).status,403)
  a.equal(row.notes.RELEASE,1)
  await block()
  await block()
  a.equal(row.blocked,1)
  a.equal(row.notes.UNMETERED,1)
  io.finish()
  a.equal(row.released,0)
  a.equal(row.notes.UNCLOSED,1)
})
test('distinguish a rank violation and its failed release from an ambiguous match',async()=>{
  const {row,io,gate,end,block}=fixture()
  const x=start(1,{rank:1})
  await gate(x)
  await block()
  await end(x)
  io.finish()
  a.deepEqual(row.notes,{OUT:1,PROOF_RANK:1,END:1,GATE:1,RELEASE:1,UNUSED:1})
  a.equal(row.invalid,2)
  a.equal(row.blocked,0)
  a.equal(row.released,0)
})
test('controller refusal allows next request and output labels cannot disclose data',async()=>{
  let n=0
  const f=fixture(async()=>({why:n++===0?'BUSY':'DO_NOT_PRINT'}))
  await Promise.all([f.gate(start(1)),f.gate(start(2))])
  a.equal(f.row.refused,2)
  a.equal(f.row.notes.D_BUSY,1)
  a.equal(f.row.notes.D_OTHER,1)
  const v={rows:rows(),sent:14,peak:14,other:0}
  Object.assign(v.rows[0],f.row)
  a.equal(c.summarize(v).hits.length,0)
  a.equal(JSON.stringify(c.summarize(v)).includes('DO_NOT_PRINT'),false)
  f.row.notes.DO_NOT_PRINT=1
  a.throws(()=>c.summarize(v))
})
test('no metered denial credit for incomplete, lateral, invalid or failed calls',()=>{
  const value={rows:rows(),sent:14,peak:14,other:0}
  const good={started:1,admitted:1,released:1,blocked:1,lateral:0,outcome:'REFUSED'}
  for(const bad of [{outcome:'THREW'},{lateral:1},{invalid:1},{started:2},{blocked:0},{released:0},
    {notes:{AFTER_RETURN:1}},{notes:{UNUSED:1}}]){
    value.rows[5]={...c.zero(),...good,...bad}
    a.equal(c.summarize(value).hits.length,0)
  }
})


function passive(call=success,i=8,ids=new Set()){
  const row={...c.zero(),lateral:0,outcome:'UNVERIFIED'}
  const io=c.observe({...api,call},i,ids,()=>null,{Response},row)
  const gate=r=>io.capacity(post('https://capacity.invalid/read',r))
  const end=r=>gate({id:r.id,source:r.source,op:'release',failed:false,wait:0})
  const block=(type='l2Book')=>io.outbound(post(infoURL,{type}))
  return {row,io,gate,end,block}
}
test('real overlap remains observable without head-of-line waiting or invented attribution',async()=>{
  const f=passive(),x=start(1,{rank:3}),y=start(2,{rank:3})
  const both=await Promise.all([f.gate(x),f.gate(y)])
  a.deepEqual(both.map(r=>r.status),[200,200])
  a.equal(f.row.admitted,2)
  await Promise.all([f.block(),f.block('clearinghouseState')])
  await Promise.all([f.end(y),f.end(x)])
  f.io.finish()
  a.deepEqual(f.row.notes,{R3:2,AMBIGUOUS:2})
  a.equal(f.row.paths,0)
  a.equal(f.row.released,2)
  a.equal(f.row.invalid,0)
  const trace={rows:Array.from({length:14},()=>passive().row),peak:14,sent:14,other:0}
  trace.rows[8]=f.row
  a.deepEqual(c.traceSummary(trace).total,[2,2,2,0,2,2,0])
  a.throws(()=>c.summarize(trace))
  f.row.notes.DO_NOT_PRINT=1
  a.throws(()=>c.traceSummary(trace))
})
test('sample at background rank can return its own lease but never earns proof credit',async()=>{
  const x=start(1,{rank:3}),seen=[]
  const f=passive(async(_,v)=>{seen.push(v);return success(_,v)})
  a.equal((await f.gate(x)).status,200)
  a.equal((await f.block()).status,403)
  a.equal((await f.end(x)).status,200)
  a.equal((await f.end(x)).status,403)
  a.equal((await f.block()).status,403)
  a.deepEqual(seen.map(v=>[v.id,v.op]),[[x.id,'start'],[x.id,'release']])
  a.equal(seen[0].rank,3)
  a.equal(f.row.paths,0)
  a.equal(f.row.invalid,2)
  a.throws(()=>api.evidencePaths(8,[{rank:3,source:'HYPER_INFO',types:['clearinghouseState']}]),/PROOF/)
})
test('busy, expiry of handler lifetime, wrong scope and release ownership stay distinct',async()=>{
  const ids=new Set(),x=start(1,{rank:3}),y=start(2,{rank:3})
  let n=0
  const f=passive(async(_,v)=>++n===1?{why:'BUSY'}:success(_,v),8,ids)
  const g=passive(success,6,ids)
  await f.gate(x)
  await f.gate(y)
  a.equal((await g.gate(y)).status,403)
  a.equal((await g.end(y)).status,403)
  a.equal((await f.end({...y,source:'HYPER_INFO_TEST'})).status,403)
  a.equal((await f.end(x)).status,403)
  a.equal(f.row.notes.D_BUSY,1)
  a.equal(f.row.notes.INFO_DENY,1)
  a.equal(f.row.released,0)
  f.io.returned()
  await f.end(y)
  a.equal(f.row.notes.COUNT_DIFF,1)
  a.equal(f.row.notes.AFTER_RETURN,1)
  a.equal(n,3)
  a.equal(f.row.blocked,0)
})
test('no relabeling of a non-background call from the diagnostic entrypoint',async()=>{
  const f=passive(),x=start(1)
  await f.gate(x)
  f.io.finish()
  a.equal(f.row.notes.NOT_SAMPLE_RANK,1)
  a.equal(f.row.notes.R0,1)
  a.equal(f.row.notes.UNUSED,1)
  a.equal(f.row.released,0)
})
test('invalid network, wrong history rank and caller-supplied release metadata never forwarded',async()=>{
  const x=start(1,{rank:3})
  let count=0
  const f=passive(async(_,v)=>{count++;return success(_,v)})
  await f.gate(x)
  a.equal((await f.gate(start(2,{units:520,rank:0}))).status,403)
  a.equal((await f.gate(start(3,{source:'HYPER_INFO_TEST'}))).status,403)
  a.equal((await f.gate({...x,op:'release',unknown:1})).status,403)
  a.equal((await f.gate({...x,op:'release'})).status,403)
  a.equal(count,1)
  a.equal(f.row.notes.RANK,1)
  a.equal(f.row.notes.NETWORK_SCOPE,1)
  a.equal(f.row.notes.RELEASE,2)
})

test('verify A7 before use, reject unexpected files, changed packages and additional plans',()=>{
  process.umask(0o077)
  const dir=path.resolve(root,'../private-f9422fdd')
  fs.mkdirSync(dir,{mode:0o700})
  // Independent temporary copies of PUBLIC packages only.
  for(const n of ['runtime','node_modules','audit-2312a'])
    fs.cpSync(path.join(root,n),path.join(dir,n),{recursive:true})
  for(const n of ['sealed','lab','lab/prepared'])fs.mkdirSync(path.join(dir,n))
  fs.writeFileSync(path.join(dir,'package.json'),'{"private":true}\n')
  c.integrity(dir)
  const flag=path.join(dir,'exec-spec.json')
  fs.writeFileSync(flag,'{}')
  a.throws(()=>c.integrity(dir))
  fs.unlinkSync(flag)
  fs.writeFileSync(path.join(dir,'audit-2312a','extra.cjs'),'')
  a.throws(()=>c.integrity(dir))
  fs.writeFileSync(path.join(root,'audit-2312a','extra.cjs'),'')
  a.throws(()=>c.integrity(dir))
})
