'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {firstUse,validFrame}=require('../../vault/preflight2312a.cjs')
const price={policy:'2312A',frame:{at:10500,until:19000},until:18990}
test('first use must be a verified zero nonce and an empty adapter',()=>{
 a(firstUse(price,{nonce:0n,adapter:'0x'}))
 for(const s of [{adapter:'0x'},{nonce:0n},{nonce:1n,adapter:'0x'},{nonce:0n,adapter:'0x1234'}])a(!firstUse(price,s))
 a(!firstUse({policy:'legacy'},{nonce:0n,adapter:'0x'}))
})
test('original consent is never revived by an overlapping frame',()=>{
 const i={validAfter:'10'}
 a.doesNotThrow(()=>validFrame(price,i,14000,2000))
 for(const time of [16990,18990,19000])a.throws(()=>validFrame(price,i,time,2000),/QUOTE_STALE/)
 a.throws(()=>validFrame(price,{validAfter:'9'},11000),/QUOTE_STALE/)
 a.throws(()=>validFrame(price,{validAfter:'19'},11000),/QUOTE_STALE/)
 a.doesNotThrow(()=>validFrame({policy:'legacy'},i,20000))
})
test('queue insertion rechecks expiry after validation before recording acceptance',()=>{
 const stage=require('./stage.cjs')
 const {changes}=require('../live2311/stage-executor.cjs')
 const line=stage.changes(changes).core.find(([mark])=>mark.includes('INSERT OR IGNORE INTO queue'))[1].split('db.prepare')[0]
 const accept=Function('books','clock','check','grant','i',line+';return grant')
 const grant={until:100,accepted:50}
 const submit=n=>accept({reserve(){},validate(){return true}},()=>n,a,grant,{})
 a.equal(submit(99).accepted,99)
 a.throws(()=>submit(100))
 a.throws(()=>submit(49))
})
