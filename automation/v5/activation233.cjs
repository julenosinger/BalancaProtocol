'use strict'
// Read-only preflight. No wallet, signer, state overrides, arbitrary endpoints or send method.
// Input for a different deployment is the public record from reconcile233, never a key.
const fs=require('node:fs')
const C=require('../../multi/registry.js')
const A=require('../../vault/atomic232.cjs')
const O=require('../../vault/operations.cjs')
const {generate,compiler}=require('./portable232.cjs')
const {constraints}=require('./readiness233.cjs')
const {check,hash}=require('./finality.cjs')
const {join}=require('node:path')
const pinned=require('./testnet-history233.json')
function packageFor(key,record){
 const art=compiler(fs.readFileSync(join(__dirname,'compiler232.json'),'utf8'))
 const {hashes,planHash,input,price,history}=record
 const p=generate(key,input,art,price)
 check(p.planHash===planHash&&hashes.length===8&&hashes.every(hash)&&new Set(hashes).size===8&&history?.length===8,'PLAN')
 if(key==='testnet')check(planHash===pinned.planHash&&hashes.every((h,i)=>h===pinned.hashes[i]),'WRONG_TESTNET_RECORD')
 return {plan:p,art,hashes,records:history,events:A.deploymentEvents(p,hashes,history)}
}
// A conservative demonstration quantity. Require >1 micro-USDC before fees
// even at a 5% discount. Recheck actual exact bounds in the signing service.
function pilotAmount(limit,markMicro){
 const n=BigInt(limit),m=BigInt(markMicro)
 check(m>0n&&n>0n,'NO_PRICE')
 const low=m*9500n/10000n
 check(low>0n,'DUST')
 const floor=(2n*10n**18n+low-1n)/low
 const proposed=floor>10n**12n?floor:10n**12n
 check(proposed<=n,'SIZE_LIMIT')
 return {floor,proposed}
}
// The ordinary quote reads the currently stored market. Its response cannot
// stand in for a simulation of swapAtomic with freshly collected proofs.
async function previewAt(p,iface,method,params,tag,signal){
 const tx={to:p.amm,from:p.roles.treasury,data:iface.encodeFunctionData(method,params),value:'0x0'}
 const r=await fetch(p.rpc,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal,
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_call',params:[tx,tag]})})
 check(r.ok,'RPC_UNAVAILABLE')
 const v=await r.json()
 check(v.jsonrpc==='2.0'&&v.id===1,'RPC_MISMATCH')
 if(v.error){
  const d=require('../../market/revert.cjs').explain(v.error)
  check(d.kind==='REVERT','UNCLASSIFIED_RPC_FAILURE')
  return {method,params,tx,tag,...d}
 }
 iface.decodeFunctionResult(method,v.result)
 return {method,params,tx,tag,result:v.result}
}
async function verify(key,record,quantity){
 const m=packageFor(key,record),p=m.plan,c=C.get(key),from=p.roles.treasury,to=p.amm
 check(quantity>0n&&quantity<=BigInt(p.limits.maxSize),'SIZE_LIMIT')
 if(key==='mainnet'){
  // A file is an input, not a trust anchor. Compare current independent
  // receipt paths before using a previously exported Mainnet record.
  const checked=await require('./reconcile233.cjs').capture(p,m.hashes)
  check(checked.planHash===p.planHash&&checked.history.every((r,i)=>r.hash===m.records[i].hash),'RELEASE_CHANGED')
 }
 const signal=AbortSignal.timeout(80000),s=await A.open(C,c,signal,m)
 const [base,quote,gasPrice,balance,nonce,pending]=await Promise.all([O.wallet(s,'base',from),O.wallet(s,'quote',from),
  s.raw('eth_gasPrice',[]),s.raw('eth_getBalance',[from,s.b.tag]),s.raw('eth_getTransactionCount',[from,s.b.tag]),
  s.raw('eth_getTransactionCount',[from,'pending'])])
 const calls=[]
 async function probe(method,data,address=to){
  const tx={from,to:address,value:'0x0',data}
  const result=await s.raw('eth_call',[tx,s.b.tag])
  check(method==='approve'?O.erc.decodeFunctionResult('approve',result)[0]===true:result==='0x','CALL_REJECTED')
  const gas=BigInt(await s.raw('eth_estimateGas',[tx]))
  calls.push({method,tx,result,gas,estimateWei:gas*BigInt(gasPrice)})
 }
 const reasons=[true,false].map(buy=>({buy,checks:constraints(s,buy,quantity),nextBase:s.economicExposure+(buy?-quantity:quantity)}))
 if(s.paused)await probe('resume',s.a.iface.encodeFunctionData('resume'))
 for(const [index,wallet] of [base,quote].entries()){
  // Keep the USDC example in native USDC units, never equate it to the WHYPE size.
  const amount=index===0?quantity:1000n
  if(wallet.allowance===0n&&wallet.balance>=amount)await probe('approve',O.erc.encodeFunctionData('approve',[to,amount]),p.tokens[index])
 }
 const checks=[]
 for(const buy of [true,false])checks.push(await previewAt(p,s.a.iface,'quote',[buy,quantity],s.b.tag,signal))
 if(s.paused)checks.push(await previewAt(p,s.a.iface,'deposit',[p.tokens[0],quantity],s.b.tag,signal))
 const [current,head]=await Promise.all([s.raw('eth_getBlockByNumber',[s.b.tag,false]),s.raw('eth_getBlockByNumber',['latest',false])])
 check(current.hash===s.b.hash&&+head.number>=s.b.height,'REORG')
 const ledger=v=>({token:v.token,available:v.available,reserves:v.reserves,actual:v.actual,committed:v.committed})
 return {scope:'READ_ONLY_NOT_A_QUOTE',chain:p.chain,planHash:p.planHash,amm:to,mandate:p.mandate,block:s.b,arb:s.arb,
  revision:s.revision,sequence:s.sequence,operator:s.operator,paused:s.paused,base:ledger(s.base),quote:ledger(s.quote),
  quantity,treasury:{from,balance:BigInt(balance),gasPrice:BigInt(gasPrice),nonce:+nonce,pending:+pending,base,quote},
  calls,reasons,checks,observedHead:{height:+head.number,hash:head.hash},depositRequiresOpen:s.paused,simulationOnly:true,maySign:false,writes:0}
}
if(require.main===module){
 const [key='testnet',file,size='1000000000000']=process.argv.slice(2)
 const record=file?JSON.parse(fs.readFileSync(file,'utf8')):key==='testnet'?pinned:null
 check(record,'VERIFIED_RELEASE_REQUIRED')
 verify(key,record,BigInt(size)).then(x=>console.log(JSON.stringify(x,(_,n)=>typeof n==='bigint'?String(n):n,2)))
  .catch(e=>{console.error(e.message.slice(0,125));process.exitCode=1})
}
module.exports={verify,pilotAmount,packageFor}
