'use strict'
// Cross-check saved Cloudflare observations without credentials. No operational output.
const {context,edgeClient}=require('../fleet.cjs')
const C=require('../chain.cjs')
const {check,reason}=require('../config.cjs')
const {keccak256}=require('../readonly-ethers.mjs')
async function verify(row,call){
 const {c}=context(row.key)
 const r=row.admission?.result
 check(row.admission?.scope==='SINGLE_PROVIDER_DIAGNOSTIC'&&r?.chain===c.chain,'WRONG_CHAIN')
 check(C.quantity(await call('eth_chainId'))===BigInt(c.chain),'WRONG_CHAIN')
 for(const b of [r.block,r.finalized]){
  C.quantity(b.number);C.quantity(b.timestamp)
  await C.canonical(call,b)
 }
 const f=await call('eth_getBlockByNumber',['finalized',false])
 check(C.hash(f?.hash)&&C.quantity(f.number)>=C.quantity(r.finalized.number),'FINALITY_BEHIND')
 await C.canonical(call,f)
 for(const k of ['usdc','wrapped','wallet','minter']){
  if(!c[k])continue
  const code=await call('eth_getCode',[c[k],r.block.number])
  check(code!=='0x'&&keccak256(code)===r.codeHashes[k],'BYTECODE_MISMATCH')
 }
 await C.canonical(call,r.block)
 return {key:row.key,scope:'HISTORICAL_NETWORK_AND_CODE',historical:true,maySign:false,block:r.block,finalized:r.finalized,result:'MATCH'}
}
if(require.main===module)(async()=>{
 const rows=JSON.parse(require('node:fs').readFileSync(process.argv[2])).rows
 for(const key of require('../observer.cjs').keys){
  try{
   const {c}=context(key),s=AbortSignal.timeout(60000)
   const {call}=c.family==='Elysium'?C.clients(s,undefined,c.env):edgeClient(c,s)
   console.log(JSON.stringify(await verify(rows.find(r=>r.key===key),call)))
  }catch(e){console.log(JSON.stringify({key,error:reason(e)}));process.exitCode=1}
 }
})()
module.exports={verify}
