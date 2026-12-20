'use strict'
const assert=require('node:assert/strict')
const C=require('../chain.cjs'),{grouped}=require('../group.cjs'),{pins}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
async function main(){
 assert.equal(process.argv[2],'--read-testnet')
 const io=C.clients(AbortSignal.timeout(70000)),raw=io.direct||io.call
 const b=await C.head(raw),tag=b.number
 const compact=await C.readAt(grouped(raw,C.a,C.h),b)
 const original=await C.readAt(raw,b)
 assert.deepEqual(compact,original)
 console.log(stringify({result:'MATCH',tag,hash:b.hash,market:pins.market,keys:Object.keys(compact),gas:compact.gas}))
}
main().catch(e=>{console.error(e.message.slice(0,130));process.exitCode=1})
