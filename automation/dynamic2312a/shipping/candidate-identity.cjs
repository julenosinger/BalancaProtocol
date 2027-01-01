'use strict'
// Compare two public, disposable builds. No transport, caller-supplied
// addresses, production configuration, signing, transaction or deployment.
const a=require('node:assert/strict')
const {createHash}=require('node:crypto')
const hex=b=>createHash('sha256').update(b).digest('hex')
function inspect(E,artifact,logs){
 const evidence=String(logs).replace(/\x1b\[[0-9;]*m/g,'').split(/\r?\n/).map(x=>x.trim())
 function sample(k){
  const prefix='FIXTURE_'+k+': '
  const rows=evidence.filter(x=>x.startsWith(prefix))
  a.equal(rows.length,1,k)
  return rows[0].slice(prefix.length).trim()
 }
 const uint=k=>{
  const v=sample(k).split(' ')[0]
  a.match(v,/^[1-9][0-9]{0,6}$/)
  return Number(v)
 }
 const hash=k=>{
  const v=sample(k)
  a.match(v,/^0x[0-9a-f]{64}$/i)
  return v.slice(2).toLowerCase()
 }
 const sha=b=>hex(E.getBytes(b))
 const stub=n=>E.getAddress(E.toBeHex(n,20))
 const roles=['0xbA876237B0F021A6c6D852d6c26E107997cC5E81','0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65',
  ...Array.from({length:6},(_,i)=>stub(i+1002))]
 const excluded=[stub(80)]
 const from=E.getAddress(sample('SENDER')),nonce=uint('NONCE')
 a.ok(nonce<128)
 const at=E.getCreateAddress({from,nonce})
 a.equal(at,E.getAddress(sample('RESULT')))
 const types=artifact.abi.find(x=>x.type==='constructor').inputs.map(x=>x.type)
 a.deepEqual(types,['address[8]','address[]','bytes32','uint16','uint16','uint16','address'])
 const abi=E.AbiCoder.defaultAbiCoder()
 const market=E.keccak256(abi.encode(['uint256','address','address[8]','address[]'],[99901,at,roles,excluded]))
 a.equal(market,'0x'+hash('MARKET'))
 const args=abi.encode(types,[roles,excluded,E.id('PUBLIC FIXTURE ONLY'),2000,1,15,stub(2001)])
 const creation=artifact.bytecode.object,raw=E.concat([creation,args])
 a.equal(E.dataLength(args),512)
 a.equal(sha(creation),hash('BUILD'))
 a.equal(sha(raw),hash('INIT'))
 a.ok(E.dataLength(raw)<=49152)
 const template=artifact.deployedBytecode
 const code=E.getBytes(template.object)
 a.equal(code.length,uint('RUNTIME_LENGTH'))
 a.ok(code.length<=24576&&code.length>0)
 const refs=Object.values(template.immutableReferences).flat().sort((x,y)=>x.start-y.start)
 a.ok(refs.length>0)
 let end=0
 for(const {start,length} of refs){
  a.ok(Number.isSafeInteger(start)&&start>=end&&length===32&&start+length<=code.length)
  a.ok(code.slice(start,start+length).every(n=>n===0))
  end=start+length
 }
 a.equal(uint('PAUSED_AT_CREATION'),1)
 const observed=hash('RUNTIME')
 a.notEqual(observed,hex(code))
 return {scope:'FOUNDRY_FIXTURE_ONLY',chain:99901,creationSha256:sha(creation),argsBytes:E.dataLength(args),
  initBytes:E.dataLength(raw),initSha256:sha(raw),runtimeBytes:code.length,runtimeTemplateSha256:hex(code),
  immutableRanges:refs.length,observedLocalRuntimeSha256:observed,marketMatches:true,
  creationStartsPaused:true,separateTradingRelease:true,guardianContainmentChecked:true,inventoryMoved:false,
  realConstructorBound:false,liveRuntimeVerified:false,deploymentAllowed:false}
}
module.exports={inspect}
