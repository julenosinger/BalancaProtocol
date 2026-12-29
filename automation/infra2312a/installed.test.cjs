'use strict'
const a=require('node:assert/strict'),{test}=require('node:test'),{createHash}=require('node:crypto')
const {prepare,changes}=require('./installed.cjs')
const sha=s=>createHash('sha256').update(s).digest('hex')
test('installed adapter requires exact original bytes and excludes every protected release',()=>{
 const source='export default {async fetch(r){return fetch(r)}}'
 for(const name of ['swap','2310-preview','2311-preview','2311a-preview','2311b-preview','2311c-preview','2312-preview']){
  a.throws(()=>prepare('prommx-'+name,source,sha(source)),/SERVICE_SCOPE/)
 }
 const svc='balanca-reporter-mainnet'
 a.throws(()=>prepare(svc,source+' ',sha(source)),/SOURCE_DRIFT/)
 const next=prepare(svc,source,sha(source))
 a(next.endsWith(source));a(next.includes('RPC_CAPACITY'));a(next.includes('"mainnet"'))
 a.throws(()=>prepare(svc,next,sha(next)),/READ_SCOPE/)
 a(prepare('prommx-237-preview',source,sha(source)).endsWith(source))
})
test('executor adapter replaces only two reads, leaving signed send and policy identity unchanged',()=>{
 const svc='prommx-239-executor-mainnet'
 const sign='await fetch(url,signedBody)'
 const source=changes.map(x=>x[0]).join('\n')+'\n'+sign
 const v=prepare(svc,source,sha(source))
 a.equal(v.split('await read2312a(').length,3)
 a(v.endsWith(sign))
 a(!v.includes('books.rememberHead'))
 a(v.includes('readControl(source)'))
 a(v.includes('governor.start(pause,batch)'))
 for(const [key] of changes)for(const s of [source.replace(key,''),source+key])a.throws(()=>prepare(svc,s,sha(s)),/SOURCE_DRIFT/)
})
