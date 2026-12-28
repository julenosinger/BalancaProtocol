'use strict'
// Verify the unchanged releases and finalized contract code, without any signing or transaction methods.
const fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto')
const E=require('../../vault/node_modules/ethers')
const live=require('../live239/release.json'),test=require('../v5/manifest23.json')
const history=require('../v5/testnet-history233.json')
const before=require('../../reports/prommx-2311b/BEFORE.json')
const after=require('../../reports/prommx-2311b/ISOLATION.json')
const sha=x=>createHash('sha256').update(x).digest('hex')
const out={at:new Date().toISOString(),sha:process.env.GITHUB_SHA,reads:[],failures:[],availability:[],checks:[],chains:[]}
const save=()=>fs.writeFileSync('preservation.json',JSON.stringify(out,null,2))
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function read(url,method,params){
 assert(['eth_getBlockByNumber','eth_getCode','eth_chainId','eth_getTransactionReceipt'].includes(method))
 const data=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),headers:{'Content-Type':'application/json'},
  body:JSON.stringify({method,params,id:1,jsonrpc:'2.0'})})
 const result=await data.json()
 if(!data.ok||result.id!==1||result.result==null||result.error)throw Error('READ '+new URL(url).host+' '+method+' '+params.at(-1)+' '+data.status+' '+(result.error?.code||''))
 return result.result
}
async function chain(chainId,urls,entries){
 const block=(u,n)=>read(u,'eth_getBlockByNumber',[n,false])
 const tips=await Promise.all(urls.map(async u=>{
  assert.equal(Number(BigInt(await read(u,'eth_chainId',[]))),chainId)
  return Number(BigInt((await block(u,'finalized')).number))
 }))
 const height=Math.min(...tips),tag=E.toQuantity(height)
 const heads=await Promise.all(urls.map(u=>block(u,tag)))
 assert.equal(heads[0].hash,heads[1].hash)
 assert.equal(Number(heads[0].number),height)
 const baseline=after.preDeploymentHeaders[chainId],oldTag=E.toQuantity(baseline.height)
 // Finality and fresh inclusion are different observations. Verify code at BOTH anchors.
 const liveHeights=await Promise.all(urls.map(async u=>Number(BigInt((await block(u,'latest')).number))))
 const includedHeight=Math.min(...liveHeights),includedTag=E.toQuantity(includedHeight)
 assert(includedHeight>baseline.height&&includedHeight>=height,'CANONICAL_HEAD_BEHIND_SNAPSHOT')
 const includedHeaders=await Promise.all(urls.map(u=>block(u,includedTag)))
 assert.equal(includedHeaders[0].hash,includedHeaders[1].hash)
 assert(includedHeaders.every(x=>Number(BigInt(x.number))===includedHeight),'HEAD_HEIGHT')
 const oldHeads=await Promise.all(urls.map(u=>block(u,oldTag)))
 assert(oldHeads.every(h=>h.hash===baseline.hash),'PREVIEW_ANCHOR')
 const row={chainId,urls,height,hash:heads[0].hash,baseline,contracts:[],includedHeight,includedHash:includedHeaders[0].hash,baselineFinalized:height>=baseline.height}
 out.chains.push(row)
 for(const [name,address,expected] of entries){
  const codes=await Promise.all(urls.map(u=>read(u,'eth_getCode',[address,tag])))
  assert(codes.every(x=>/^0x(?:[a-f0-9]{2})+$/i.test(x)),'EMPTY_CODE '+name)
  const hashes=codes.map(x=>E.keccak256(x))
  const included=await Promise.all(urls.map(async u=>E.keccak256(await read(u,'eth_getCode',[address,includedTag]))))
  assert(included.every(h=>h===expected),'INCLUDED_DRIFT '+name)
  const bytes=Buffer.from(codes[0].slice(2),'hex')
  // Also ask the independent archival sources for historical bytes at the recorded pre-deployment height.
  // Keep a distinct record when a provider does not serve historical state. Never substitute current state.
  const previous=await Promise.all(urls.map(async u=>{
   try{
    const code=await read(u,'eth_getCode',[address,oldTag])
    assert(/^0x(?:[a-f0-9]{2})+$/i.test(code),'ARCHIVE_EMPTY')
    return {keccak:E.keccak256(code),sha256:sha(Buffer.from(code.slice(2),'hex'))}
   }catch(e){return {unavailable:e.message.slice(0,72)}}
  }))
  row.contracts.push({name,address,expected,previous,hashes,included,sha256:sha(bytes),length:bytes.length})
  assert(previous.every(r=>r.unavailable||r.keccak===expected&&r.sha256===sha(bytes)),'ARCHIVE_DRIFT '+name)
  save()
  assert(hashes.every(h=>h===expected),'CONTRACT_DRIFT '+name)
  console.log('PROTECTED_CODE',chainId,height,name,address,expected,sha(bytes))
  await pause(650)
 }
 if(chainId===99801){
  const h=history.history[5]
  const receipts=await Promise.all(urls.map(u=>read(u,'eth_getTransactionReceipt',[h.tx])))
  row.step6=receipts.map(r=>({transactionHash:r.transactionHash,blockHash:r.blockHash,gasUsed:r.gasUsed,effectiveGasPrice:r.effectiveGasPrice,status:r.status}))
  for(const receipt of receipts){
   assert.equal(receipt.transactionHash,h.tx)
   assert.equal(receipt.blockHash,h.hash)
   assert.equal(Number(BigInt(receipt.blockNumber)),h.height)
   assert(h.height<=height)
   assert.equal(BigInt(receipt.status),1n)
   assert.equal(BigInt(receipt.gasUsed),BigInt(h.bill.used))
   assert.equal(BigInt(receipt.effectiveGasPrice),BigInt(h.bill.effectiveWei))
   assert.equal(BigInt(receipt.gasUsed)*BigInt(receipt.effectiveGasPrice),BigInt(h.bill.feeWei))
  }
  console.log('TESTNET_STEP6',JSON.stringify(row.step6))
 }
 for(const u of urls){
  assert.equal((await block(u,tag)).hash,row.hash)
  assert.equal((await block(u,includedTag)).hash,row.includedHash)
  assert.equal((await block(u,oldTag)).hash,baseline.hash)
 }
 console.log('BLOCKS2311B',chainId,baseline.height,row.height,includedHeight,row.baselineFinalized)
}
async function apps(){
 const docs=['239-integration/mainnet.json','2310/evidence.json','2311/readback.json','2311b/BEFORE.json']
 const names=['prommx-swap','prommx-2310-preview','prommx-2311-preview','prommx-2311a-preview']
 for(const [i,name] of names.entries()){
  const old=before.versions.find(v=>v.id===name),newer=after.protected.find(v=>v.name===name)
  assert.deepEqual(before.list.find(row=>row[0]===name),[name,newer.etag,newer.modified])
  assert.deepEqual([old.date,old.flags,old.services,old.versions],[newer.date,newer.flags,newer.services,newer.version])
  assert(newer.enabled&&newer.count===old.services.length)
  const doc=fs.readFileSync('reports/prommx-'+docs[i],'utf8')
  for(const module of ['index.js','candidate.mjs'])assert(doc.includes(newer.modules[module].sha256),name+' module '+module)
  assert(doc.includes(old.versions[0].version_id))
  console.log('PROTECTED_APP',name,old.versions[0].version_id,newer.modules['candidate.mjs'].sha256,newer.modules['index.js'].sha256)
  out.checks.push({name,doc:docs[i],matches:true})
 }
 for(const name of names.concat('prommx-2311b-preview')){
  const url='https://'+name+'.julenosinger.workers.dev'
  for(const path of ['/','/vault/forge-reader.js']){
   const start=performance.now()
   const get=path=>fetch(url+path,{method:'GET',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(12000)})
   let r=await get(path)
   const initialStatus=r.status
   if(path==='/'&&names.includes(name)&&r.status===302){
    const dest=new URL(r.headers.get('location'),url)
    assert.equal(dest.href,url+'/?v5=99901#mainnet/overview')
    await r.body?.cancel()
    r=await get('/?v5=99901')
   }
   const body=Buffer.from(await r.arrayBuffer())
   const rec={name,path,initialStatus,status:r.status,bytes:body.length,sha256:sha(body),durationMs:Math.ceil(performance.now()-start)}
   out.availability.push(rec)
   console.log('AVAILABILITY',JSON.stringify(rec))
   assert.equal(r.status,200)
   if(path==='/')assert(body.includes('deskSwapPreview')&&body.includes('deskReview'))
   else{
    assert(body.length>50000)
    if(name==='prommx-2311a-preview')assert.equal(rec.sha256,before.activeA.reader)
    if(name==='prommx-2311b-preview')assert.equal(rec.sha256,sha(fs.readFileSync('vault/forge-reader.js')))
   }
  }
  await pause(350)
 }
}
async function run(){
 assert(after.sameProtectedServices&&after.unchanged.length===before.list.length)
 const implementations=id=>Object.entries(require('../v5/tokens23.cjs').resolve(id).code).map(([address,h])=>['token dependency',address,h])
 const pins=(c,hashes)=>['amm','proofs','mandate'].map(k=>[k,c[k],hashes[k]])
 for(const [name,verify] of [
  ['apps',apps],
  ['mainnet',()=>chain(99901,['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org'],[...pins(live,live.expected),...implementations(99901),['router',live.router,live.codeHash],
   ['implementation',live.implementation,live.implementationHash],...live.tokens.map((a,i)=>[i?'USDC':'WHYPE',a,live.tokensHash[i]])])],
  ['testnet',()=>chain(99801,[test.rpc,'https://rpc-elysium-testnet.t.conduit.xyz'],[...pins(test,test.expectedRuntime),...implementations(99801)])]
 ]){
  try{await verify()}catch(e){out.failures.push({name,message:e.message.slice(0,220)});console.error('ISOLATION_FAILED',name,e.message.slice(0,220));process.exitCode=1}
  save()
 }
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
