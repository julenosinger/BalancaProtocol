'use strict'
const a=require('node:assert/strict'),{test}=require('node:test')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {sha,profile}=require('../audit/seal.cjs')
const {verified,bindings,recover,snapshot,verifySql,commitState,restorePoint}=require('./isolated.cjs')
const dir=t=>{
 const tmp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'isolation-'))
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 return tmp
}
function manifest(){
 const readers=Array.from({length:14},(_,i)=>{
  const id=i+1,n=String(id).padStart(2,'0'),{chain,role}=profile(i)
  return {id,chain,role,network:chain===99901?'mainnet':'testnet',binding:'READER_'+n,
   lane:i>=6?role:i===1?'executor':[0,3].includes(i)?'public':'coordinator',
   file:n+'.mjs',entrypoint:i>=6?'Observation2312A':'Review2312A',method:i>=6?'observe':'inspect'}
 })
 return {format:'PROMMX_2312A_READ_SERVICES_V1',privateModules:0,writes:0,certified:0,
  deploymentAllowed:false,publicRoutes:[],compatibility_date:'2026-12-26',compatibility_flags:['nodejs_als'],
  controller:{binding:'RPC_CAPACITY',mandatory:true,sharedBy:14},
  router:{file:'router.mjs',entrypoint:'ReaderSet2312A',bindings:readers.map(x=>x.binding)},readers}
}
test('require a pin for every byte and reject extra files and links',t=>{
 const tmp=dir(t),file=path.join(tmp,'src.mjs'),sums=sha('sample')+'  src.mjs\n'
 fs.writeFileSync(file,'sample')
 fs.writeFileSync(path.join(tmp,'SHA256SUMS'),sums)
 a.equal(verified(tmp,sha(sums)).get('src.mjs').toString(),'sample')
 a.throws(()=>verified(tmp,sha('unknown')),/HASH/)
 const outside=path.join(tmp,'extra')
 fs.writeFileSync(outside,'extra')
 a.throws(()=>verified(tmp,sha(sums)),/EXTRA/)
 fs.unlinkSync(outside);fs.linkSync(file,outside)
 a.throws(()=>verified(tmp,sha(sums)),/PATH/)
 fs.unlinkSync(outside);fs.writeFileSync(file,'changed')
 a.throws(()=>verified(tmp,sha(sums)),/HASH/)
})
test('four SQLite namespaces, fourteen common-budget readers, no active services',()=>{
 const cap=JSON.parse(require('./capacity-build.cjs').compile()['capacity.json'])
 const nodes=bindings(manifest(),cap)
 const readers=nodes.filter(x=>/^reader\d\d$/.test(x.name))
 a.equal(readers.length,14)
 a.deepEqual(nodes.find(x=>x.name==='profiles').serviceBindings,{COMMON:'common'})
 for(const node of readers)a.deepEqual(node.serviceBindings,{RPC_CAPACITY:{name:'profiles',entrypoint:'Meter'+node.name.slice(-2)}})
 a.equal(nodes.filter(x=>x.durableObjects).length,4)
 const site=nodes.find(x=>x.name==='site')
 a.deepEqual(site.serviceBindings,{PUBLIC_READ:'publicread'})
 a.equal(nodes.find(n=>n.name==='gateway').serviceBindings.ARCHIVE_UPSTREAM,'closed')
 a.ok(!JSON.stringify(nodes).includes('ARCHIVE_TRUST'))
 for(const mutate of [
  x=>x.readers.splice(3,1),x=>x.readers[1].entrypoint='Price2312A',
  x=>x.readers[7].binding=x.readers[6].binding,x=>x.readers[12].chain=99801,
  x=>x.publicRoutes.push('/'),x=>x.deploymentAllowed=true,x=>x.privateModules=1
 ]){
  const r=manifest();mutate(r)
  a.throws(()=>bindings(r,cap))
 }
 const normal=cap.workers['capacity.mjs'],dedicated=cap.workers['archive-capacity.mjs']
 normal.vars.READ_LIMITS.HYPER_INFO.critical=472
 a.throws(()=>bindings(manifest(),cap),/RESERVE/)
 normal.vars.READ_LIMITS.HYPER_INFO.critical=688
 dedicated.vars.READ_LIMITS=normal.vars.READ_LIMITS
 a.throws(()=>bindings(manifest(),cap),/RESERVE/)
})
test('offline restore includes SQLite sidecars and fails on damage or nonempty risk',t=>{
 const {DatabaseSync}=require('node:sqlite')
 const tmp=dir(t),source=path.join(tmp,'current'),dest=path.join(tmp,'next')
 fs.mkdirSync(source)
 for(const k of ['risk','common','dedicated']){
  const db=new DatabaseSync(path.join(source,k+'.sqlite'))
  try{
   db.exec(k==='risk'?'CREATE TABLE risk(end_ms INTEGER);CREATE TABLE backoff(id INTEGER PRIMARY KEY,until_ms INTEGER NOT NULL)':
    'CREATE TABLE quota(units INTEGER)')
  }finally{db.close()}
 }
 a.equal(verifySql(source),3)
 const guard=Date.now()+180000
 a.equal(verifySql(source,guard,true),3)
 a.equal(verifySql(source,guard),3)
 a.throws(()=>verifySql(source,guard+1),/GUARD_LOST/)
 a.throws(()=>verifySql(source,guard,true),/GUARD_INIT/)
 const sidecar=path.join(source,'meta.sqlite-wal')
 fs.writeFileSync(sidecar,'fixture')
 const before=snapshot(source)
 recover(source,dest,before)
 a.deepEqual(snapshot(dest),before)
 a.deepEqual(snapshot(source),before)
 a.equal(verifySql(dest,guard),3)
 a.throws(()=>recover(source,dest,before),/STATE_DRIFT/)
 fs.writeFileSync(sidecar,'changed')
 const bad=path.join(tmp,'bad')
 a.throws(()=>recover(source,bad,before),/STATE_DRIFT/)
 a.ok(!fs.existsSync(bad))
 const db=new DatabaseSync(path.join(dest,'risk.sqlite'))
 try{db.exec('INSERT INTO risk VALUES (0)')}finally{db.close()}
 a.throws(()=>verifySql(dest),/INVENTED_OBSERVATION/)
})

test('new processes require the most recent independently retained receipt and the same implementation',t=>{
 const state=dir(t),pin=sha('release'),meters={riskUntil:Date.now()+180000,archive:{units:1160}}
 const folder=i=>path.join(state,'generation-'+i)
 for(const i of [0,1,2]){
  fs.mkdirSync(folder(i))
  fs.writeFileSync(path.join(folder(i),'state.bin'),'closed-'+i)
 }
 fs.writeFileSync(path.join(state,'lock'),'exclusive')
 const prior=commitState(state,2,pin,meters)
 a.equal(restorePoint(state,pin,prior).generation,2)
 a.throws(()=>restorePoint(state,sha('other'),prior),/RESUME_SCOPE/)
 a.throws(()=>restorePoint(state,pin,sha('unknown')),/HASH/)
 a.throws(()=>restorePoint(state,pin,null),/PIN/)
 fs.writeFileSync(path.join(state,'pending.json'),'partial')
 a.throws(()=>restorePoint(state,pin,prior),/INCOMPLETE_GENERATION/)
 fs.unlinkSync(path.join(state,'pending.json'))
 recover(folder(2),folder(3),snapshot(folder(2)))
 a.throws(()=>restorePoint(state,pin,prior),/INCOMPLETE_GENERATION/)
 const latest=commitState(state,3,pin,meters,prior)
 const next=restorePoint(state,pin,latest)
 a.equal(next.previous,prior)
 a.equal(next.generation,3)
 a.throws(()=>restorePoint(state,pin,prior),/HASH/)
 fs.writeFileSync(path.join(folder(3),'state.bin'),'modified')
 a.throws(()=>restorePoint(state,pin,latest),/STATE_DRIFT/)
})

test('no cross-consumer releases or tier escalation across fourteen private bindings',async()=>{
 const {policy,source,scopeTicket}=require('./isolated-scope.cjs')
 const raw=crypto.randomUUID(),ids=new Set()
 for(let i=1;i<=14;i++){
  const p=policy(i),source=p.sources[0]
  const info=source.startsWith('HYPER_INFO')
  const base={source,id:raw,...(p.role?{lane:p.role}:{})}
  const start={...base,op:'start',weight:1,candle:false,rank:p.rank,...(info?{units:2}:{})}
  const ticket=await scopeTicket(p,start)
  ids.add(ticket.id)
  for(const op of ['release','cancel'])a.equal((await scopeTicket(p,{...base,op})).id,ticket.id)
  for(const extra of [{lane:'other'},{rank:(p.rank+1)%4},{key:'stray'},{units:520},{weight:0},
    {source:source.endsWith('_TEST')?'HYPER_INFO':'HYPER_INFO_TEST'}])
   await a.rejects(scopeTicket(p,{...start,...extra}),/SCOPE/)
  if(info){
   const heavy={...start,units:120,rank:3}
   if([1,4,5].includes(i))a.equal((await scopeTicket(p,heavy)).units,120)
   else await a.rejects(scopeTicket(p,heavy),/SCOPE/)
  }
 }
 a.equal(ids.size,14)
 a.equal((source().match(/export class Meter/g)||[]).length,14)
 a.equal(source(),source())
})
