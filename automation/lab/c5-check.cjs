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
  }finally{
    process.chdir(cwd)
    fs.rmSync(tmp,{force:true,recursive:true})
  }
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
