'use strict'
// Passive sampling only. Header lag is not confirmation time for a particular transaction.
const {config,post}=require('../../balances/common.js')
const {quantity}=require('../chain.cjs')
const {windowAt}=require('../activation21/guards.cjs')
const {check,reason}=require('../config.cjs')
const methods=[['eth_chainId',[]],...['latest','safe','finalized'].map(tag=>['eth_getBlockByNumber',[tag,false]]),['eth_gasPrice',[]]]
function decode(key,rows){
 check(Array.isArray(rows)&&rows.length===methods.length&&new Set(rows.map(v=>v.id)).size===methods.length,'INVALID_BATCH')
 const [id,head,safe,finalized,gas]=methods.map((_,i)=>{
  const row=rows.find(v=>v.id===i)
  check(row&&row.jsonrpc==='2.0'&&!row.error&&row.result!=null,'INVALID_BATCH')
  return row.result
 })
 check(quantity(id)===BigInt(config[key].chain)&&quantity(gas)>0n,'WRONG_CHAIN')
 windowAt(head,safe)
 windowAt(safe,finalized)
 const lag=windowAt(head,finalized)
 const block=v=>({height:Number(quantity(v.number)),hash:v.hash,stamp:Number(quantity(v.timestamp))})
 return {chain:Number(id),gasPrice:String(quantity(gas)),latest:block(head),safe:block(safe),finalized:block(finalized),gap:lag.gapSeconds}
}
async function sample(key){
 const start=Date.now(),at=new Date(start).toISOString()
 try{
  const batch=methods.map(([method,params],id)=>({jsonrpc:'2.0',method,params,id}))
  const rows=await post(config[key].elysium,batch,AbortSignal.timeout(14500))
  return {key,at,ms:Date.now()-start,...decode(key,rows)}
 }catch(e){return {key,at,error:reason(e)}}
}
async function run(n=1){
 check(Number.isInteger(n)&&n>=1&&n<=60,'BAD_SAMPLE_COUNT')
 const start=Date.now()
 for(let i=0;i<n;i++){
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+i*60000-Date.now())))
  for(const r of await Promise.all(['testnet','mainnet'].map(sample)))console.log(JSON.stringify(r))
 }
}
if(require.main===module)run(Number(process.argv[2]||1)).catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={decode,sample}
