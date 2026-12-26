'use strict'
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const p=require('./plan-99901.json')
const origin='https://prommx-239-deploy-mainnet.julenosinger.workers.dev'
async function get(path){
 const s=Date.now()
 const r=await fetch(origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000)})
 const text=await r.text()
 const digest=createHash('sha256').update(text).digest('hex')
 console.log('HTTPS239',path,r.status,Date.now()-s,digest,path==='/check'||!r.ok?text.slice(0,350):'')
 assert.equal(r.status,200)
 assert.equal(r.headers.get('x-frame-options'),'DENY')
 assert(r.headers.get('content-security-policy').includes("script-src 'self'"))
 assert.equal(r.headers.get('cache-control'),'no-store')
 return {text,digest}
}
async function run(){
 const [page,client,check]=await Promise.all(['/', '/deploy.js','/check'].map(get))
 assert.equal(page.digest,'94b724929ba35f5fc008327218b6f0cfe5e13b47f9233ed58d74d252e32de282')
 assert.equal(client.digest,'1a871a4bda89dfdfd1cc9d8890ac158a1ddf591c7813e9bc179ca1932cb5e957')
 const j=JSON.parse(check.text)
 assert(j.state==='READY'&&j.estimate>0&&j.estimate<=+p.gasLimit&&j.hash===p.creationHash)
 assert(Math.abs(j.at-Date.now())<30000)
 console.log('MAINNET_HANDOFF_VERIFIED',p.address,j.height)
}
run().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
