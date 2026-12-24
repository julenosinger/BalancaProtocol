'use strict'
// Only fixed public chain reads. A reverted eth_call is evidence about a
// precondition. No state override, signature, grant or wallet access.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const O=require('../../vault/operations.cjs')
const V=require('../../vault/verified-v5.cjs')
const R=require('../../multi/registry')
const P=require('../v5/runtime234.cjs').plans()
const A=require('../v5/compiler232.json')
const {pinned}=require('../v5/releases234.cjs')
const {reader}=require('./fee-proof.public.cjs')
const format=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,2)
async function probe(key){
 const p=P[key],c=R.get(key),r=pinned(p.chain,p),ctl=AbortSignal.timeout(115000)
 const s=await V.open(R,c,ctl,{plan:p,art:A,hashes:r.hashes,records:r.history})
 const row=await V.readProjection(s)
 const from=p.roles.treasury,tag=s.b.tag,read=reader(p.rpc)
 const [balance,price,header,nonce,pending]=await read([['eth_getBalance',[from,tag]],['eth_gasPrice',[]],
  ['eth_getBlockByNumber',[tag,false]],['eth_getTransactionCount',[from,tag]],['eth_getTransactionCount',[from,'pending']]])
 assert.equal(header.hash,s.b.hash)
 const [base,quote]=await Promise.all(['base','quote'].map(k=>O.wallet(s,k,from)))
 const qty=10n**12n,usd=1000n
 const results={}
 async function test(name,contract,api,action,args=[],value='0x0'){
  const tx={to:contract,from,value,data:api.encodeFunctionData(action,args)}
  const raw=await fetch(p.rpc,{method:'POST',headers:{'content-type':'application/json'},signal:ctl,redirect:'error',
   body:JSON.stringify({method:'eth_call',params:[tx,tag],id:1,jsonrpc:'2.0'})})
  const data=await raw.json()
  assert(raw.ok&&data.id===1&&data.jsonrpc==='2.0')
  if(data.error){
   const d=data.error.data
   assert.equal(data.error.code,3,name+' RPC error')
   const e=typeof d==='string'&&d.length>=10?api.parseError(d):null
   // Preserve complete ABI words, including the last byte of Error(string).
   // Reject an oversized diagnostic instead of publishing a truncated proof.
   if(d!=null)assert(E.isHexString(d,true)&&E.dataLength(d)<=4096,'Invalid revert bytes')
   results[name]={to:contract,method:action,input:tx.data.slice(0,10),tx,value,result:'REVERT',
    reason:e?.name||'VM_REVERT',decoded:e?.name==='Error'?e.args[0]:undefined,data:d??null}
  }else{
   const decoded=api.decodeFunctionResult(action,data.result)
   if(action==='approve')assert.equal(decoded[0],true)
   const [gas]=await read([['eth_estimateGas',[tx]]])
   results[name]={result:'ETH_CALL_ONLY',tx,gas:BigInt(gas),estimatedWei:BigInt(gas)*BigInt(price)}
  }
 }
 const amm=(name,args=[],alias=name)=>test(alias,p.amm,s.a.iface,name,args)
 await amm('resume');await amm('pause')
 await test('wrap',p.tokens[0],O.wrapper,'deposit',[],E.toQuantity(qty))
 await test('unwrap',p.tokens[0],O.wrapper,'withdraw',[qty])
 for(const [n,t,v] of [['WHYPE',p.tokens[0],qty],['USDC',p.tokens[1],usd]]){
  await test('approve'+n,t,O.erc,'approve',[p.amm,v])
  await amm('deposit',[t,v],'deposit'+n)
  await amm('withdraw',[t,v,false],'withdraw'+n)
 }
 // Only test the pause guard with empty proofs. Never represent these as a
 // price, trader quote, actual observation or eligible transaction.
 for(const buy of [false,true]){
  const side=buy?'Buy':'Sell'
  await amm('quote',[buy,qty],'quote'+side)
  if(s.paused){
   const defaults=name=>E.AbiCoder.defaultAbiCoder().getDefaultValue(s.a.iface.getFunction(name).inputs)
   const blank=defaults('swapAtomic')
   const order=[...blank[0]]
   order[0]=from;order[1]=buy;order[2]=qty
   await amm('swapAtomic',[order,...blank.slice(1)],'guardOnlyAtomic'+side)
   if(buy)await amm('reconcileAtomic',defaults('reconcileAtomic'),'guardOnlyReconciliation')
  }
 }
 const [b]=await read([['eth_getBlockByNumber',[tag,false]]])
 assert.equal(b.hash,header.hash)
 return {key,chain:c.chain,plan:p.planHash,expectedRuntime:p.expectedRuntime,block:s.b,arb:s.arb,base:row.base,quote:row.quote,
  state:row.state,treasury:{from,native:BigInt(balance),base,quote,gasPrice:BigInt(price),nonce:+nonce,pending:+pending},
  probeUnits:{WHYPE:qty,USDC:usd},results,simulationOnly:true,writes:0}
}
if(require.main===module)probe(process.argv[2]).then(row=>console.log(format(row))).catch(e=>{console.error(String(e.stack).slice(0,400));process.exitCode=1})
module.exports={probe}
