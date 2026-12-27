'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const R=require('../activation21/route237.cjs')
for(const network of ['mainnet','testnet'])test('239 '+network+' registration, account mode and control are independent',()=>{
 const r=R.scope(network),now=1800000000000
 const a={account:r.user,chain:r.chain,plan:r.plan,hyper:r.source,verified:true,at:now,l1At:now,registered:true,mode:'default',free:'0'}
 const v={block:{timestamp:now/1000},exists:true,balance:10000000n,allowance:10000000n,native:1n}
 const check=(change={},route={})=>R.intent(r,r.treasury,10000000n,{...a,...change},{...v,...route},false,now)
 for(const x of [{registered:false},{registered:null},{mode:'unifiedAccount'},{mode:null}])assert.throws(()=>check(x),/ACCOUNT_NOT_READY/)
 assert.throws(()=>check({},{exists:false}),/ACCOUNT_NOT_READY/)
 assert.throws(()=>check(),/VERIFY_ACCOUNT_CONTROL/)
 assert.throws(()=>check({verified:false}),/UNVERIFIED_MARGIN/)
 assert.throws(()=>check({at:now-15000}),/STALE_SOURCE/)
})
