// Opt in with a local ContractForge export and a capture from verify.browser.py.
// The simulated clock is anchored to the captured block, never to wall-clock "now".
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs')
const V=require('./manifest.cjs'),S=require('./snapshot.cjs'),pin=require('./forge-build.json')
const C=require('../multi/registry'),c=C.get('testnet')
const file=process.env.BALANCA_MANIFEST,capture=process.env.RPC_CAPTURE
if(file&&capture){
 const original=JSON.parse(fs.readFileSync(file)),responses=new Map()
 for(const [q,r] of JSON.parse(fs.readFileSync(capture))){
  for(const x of [].concat(q)){
   const row=[].concat(r).find(y=>y?.id===x.id)
   if(row&&!row.error)responses.set(JSON.stringify([x.method,x.params]),row.result)
  }
 }
 const latest=responses.get('["eth_getBlockByNumber",["latest",false]]')
 const read=(m,p=[])=>structuredClone(responses.get(JSON.stringify([m,p])))
 const probe=async(change=x=>x,manifest=original,clock=0)=>{
  const before=Date.now
  Date.now=()=>Number(latest.timestamp)*1000+clock
  try{
   const rpc=()=>async(m,p)=>change(read(m,p),m,p)
   const session=await S.snapshot({...C,rpc},c,new AbortController().signal,manifest,pin,()=>{})
   const {block,call}=session
   const contracts=await V.verify(manifest,c,call,pin,block)
   const summary=await V.inspect(contracts,block,call)
   session.close()
   return {summary,session}
  }finally{Date.now=before}
 }
 test('recorded owner V4 pair, runtime, receipts, roles, bindings, paused and age limit',async()=>{
  const {summary:s}=await probe()
  assert.equal(s.paused,true)
  assert.equal(s.mandate.maxAge,300n)
  assert.equal(s.address,s.mandate.vault)
  assert.equal(s.rolesAndLimits.hedgeMandate,s.mandate.address)
  assert.equal(s.rolesAndLimits.treasury,original.contracts[0].wallet)
 })
 for(const [name,mutate] of [
  ['chain',r=>r.chainId++],['age',r=>r.positionMaxAge=301],['ABI',r=>r.abi.pop()],
  ['argument',r=>r.constructorArguments[0]=r.wallet],['project',r=>r.projectId='unknown']
 ])test('local validation rejects altered '+name,async()=>{
  const data=structuredClone(original)
  mutate(data.contracts[1])
  await assert.rejects(V.validate(data,c,pin))
 })
 for(const [label,mutation,reason] of [
  ['missing receipt',(v,m)=>m==='eth_getTransactionReceipt'?null:v,/Incomplete/],
  ['partial receipt',(v,m)=>m==='eth_getTransactionReceipt'?{}:v,/Incomplete/],
  ['nonce',(v,m)=>m==='eth_getTransactionByHash'?{...v,nonce:'0x12345'}:v,/address mismatch/],
  ['reorg at snapshot',(v,m,p)=>m==='eth_getBlockByNumber'&&p[0]===latest.number?{...v,hash:'changed'}:v,/reorg/],
  ['runtime',(v,m)=>m==='eth_getCode'?'0x01':v,/runtime/],
  ['finality unavailable',(v,m,p)=>m==='eth_getBlockByNumber'&&p[0]==='finalized'?null:v,/finality/],
  ['noncanonical creation',(v,m,p)=>m==='eth_getBlockByNumber'&&p[0]==='0x236a05b'?{...v,hash:'changed'}:v,/block changed/]
 ])test('reject recorded evidence with '+label,()=>assert.rejects(probe(mutation),reason))
 test('expired block rejected before loading dynamic state',()=>assert.rejects(probe(undefined,original,30000),/stale/))
 test('only finalized proof is reused, expiry forces receipts and headers always checked',async()=>{
  const {session}=await probe()
  const now=Date.now
  Date.now=()=>Number(latest.timestamp)*1000
  try{session.accept()}finally{Date.now=now}
  const count={}
  const spy=(v,m)=>{count[m]=(count[m]||0)+1;return v}
  await probe(spy)
  assert.equal(count.eth_getTransactionReceipt,undefined)
  assert.ok(count.eth_call>30)
  await assert.rejects(probe((v,m,p)=>m==='eth_getBlockByNumber'&&p[0]==='0x236a05b'?null:v),/Incomplete/)
  latest.timestamp='0x'+(Number(latest.timestamp)+61).toString(16)
  await probe(spy)
  assert.equal(count.eth_getTransactionReceipt,2)
 })
}else test.skip('provide BALANCA_MANIFEST and RPC_CAPTURE for recorded V4 validation',()=>{})
