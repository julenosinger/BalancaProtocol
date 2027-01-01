'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {stage}=require('./stage-preview11.cjs')
test('Preview 11 refuses any unpinned asset pair',()=>a.throws(()=>stage('',''),/PREVIEW_11_DRIFT/))
const enabled=process.env.GITHUB_ACTIONS==='true'&&process.env.LAB&&
 require('node:child_process').execFileSync('git',['log','-1','--format=%B'],{encoding:'utf8'}).includes('[static11]')
if(enabled)test('Read only the two public static assets and verify the bounded interest patch',async()=>{
 const load=async path=>{
  const r=await fetch('https://prommx-2312a-preview.julenosinger.workers.dev'+path,{
   method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)})
  a.equal(r.status,200)
  return r.text()
 }
 const v=stage(...await Promise.all(['/','/vault/forge-reader.js'].map(load)))
 a.equal(v.enabled,false)
 a.ok(v.reader.includes('warm.stop()'))
 console.log('STATIC_2312A PINNED=11 READER_SHA256='+v.readerSha256+' DEPLOYED=0')
})
