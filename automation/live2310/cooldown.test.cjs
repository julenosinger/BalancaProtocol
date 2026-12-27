'use strict'
// Synthetic transport failures only. No wallet and no network connection.
const test=require('node:test'),assert=require('node:assert/strict')
const {createRequire}=require('node:module')
const {readFileSync}=require('node:fs')
const {runInNewContext}=require('node:vm')
const path=require.resolve('../../vault/intent-route239.cjs')
const release=require('../live239/release.json')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function panel(reason){
 const timers=[],requests=[],views=[]
 let now=0
 const sandbox={require:createRequire(path),module:{exports:{}},location:{origin:release.origin},document:{hidden:false},
  AbortSignal,PROMMX_LIVE239:true,performance:{now:()=>now},setTimeout:(f,t)=>timers.push(()=>{now+=t;f()}),
  fetch:async(url,options)=>{
   requests.push([url,options.method])
   return Response.json({error:reason},{status:reason==='BUSY'?429:409})
  }}
 runInNewContext(readFileSync(path,'utf8'),sandbox)
 function draw(v='0.002'){
  const api=sandbox.module.exports
  views.push(api.display({chain:99901},v,false,()=>draw(v)))
 }
 return {timers,requests,views,draw,sandbox}
}
test('only one delayed visible price refresh for busy reads, no wallet or POST',async()=>{
 const p=panel('BUSY')
 p.draw();p.draw();await tick()
 assert.equal(p.views.length,2);assert.equal(p.timers.length,1)
 assert.equal(p.requests.length,1)
 p.timers.shift()();await tick()
 assert.deepEqual(p.requests,Array(2).fill([release.origin+'/intent/fees','GET']))
 assert.match(p.views.at(-1).overBudget,/BUSY/)
 assert.equal(p.timers.length,0)
})
test('a new amount coalesces the pending read and obsolete callbacks do not revive it',async()=>{
 const p=panel('BUSY')
 p.draw();await tick()
 p.draw('0.003');await tick()
 assert.equal(p.requests.length,1)
 p.timers.shift()();await tick()
 assert.equal(p.requests.length,1)
 p.sandbox.document.hidden=true
 p.timers.shift()();await tick()
 assert.equal(p.requests.length,1)
})
test('no automatic redraw loop after source divergence',async()=>{
 const p=panel('INCONSISTENT')
 p.draw();await tick()
 assert.equal(p.requests.length,1)
 assert.equal(p.timers.length,0)
 assert.match(p.views.at(-1).overBudget,/INCONSISTENT/)
})