const test=require('node:test'),assert=require('node:assert/strict')
const D=require('../admission.cjs'),{alchemy}=require('../audit/providers.cjs')
const {keys,sample}=require('../observer.cjs')
const {context}=require('../fleet.cjs')
const env={ALCHEMY_API_KEY:'lab-a',ALCHEMY_MAINNET_API_KEY:'lab-b'}
const kv=()=>{const db=new Map();return {get:k=>db.get(k),put:(k,v)=>db.set(k,structuredClone(v))}}
for(const key of keys)test('credential isolation and wrong chain refusal '+key,async()=>{
 const {c}=context(key),other=c.env==='testnet'?'mainnet':'testnet'
 assert.throws(()=>alchemy('lab',AbortSignal.timeout(2000),fetch,other,null,key),/WRONG_TARGET/)
 let seen
 const call=alchemy('lab',AbortSignal.timeout(2000),async(url,options)=>{
  seen=url
  return Response.json({jsonrpc:'2.0',id:JSON.parse(options.body).id,result:'0x1'})
 },c.env,null,key)
 assert.equal(await call('eth_chainId'),'0x1')
 assert(seen.endsWith('-'+c.env+'.g.alchemy.com/v2/lab'))
 await assert.rejects(D.evidence(async m=>m==='eth_chainId'?'0x1':{},c),/WRONG_CHAIN/)
})
test('shared budget adds only known daily spend, without fabricating third party consumption',()=>{
 const r=D.totals([{key:'mainnet',day:0,used:30,admission:{day:0,used:20}},{key:'testnet',day:0,used:18},{key:'arc-testnet',day:-1,used:1000}],1)
 assert.equal(r.httpCUWithReservations,68)
 assert(r.dailyCeiling*31<30000000);assert.equal(r.accountUsage,null)
})
test('no implicit credential substitution and no response details on failed admission',async()=>{
 const db=kv()
 await D.diagnose(db,'mainnet',{ALCHEMY_API_KEY:'lab-a'},()=>assert.fail())
 assert.equal(D.report(db,'mainnet'),null)
 let calls=0
 const run=()=>D.diagnose(db,'mainnet',env,async()=>{calls++;throw Object.assign(Error('lab-b'),{status:403})})
 await Promise.all([run(),run()])
 const row=D.report(db,'mainnet')
 assert.equal(calls,1);assert.equal(row.error,'RPC_FORBIDDEN');assert.equal(row.result,null)
 assert(!JSON.stringify(row).includes('lab-b'))
 await assert.rejects(sample(db,'testnet',{...env,ALCHEMY_MAINNET_API_KEY:'lab-a'}),/DUPLICATE_CREDENTIAL/)
})
