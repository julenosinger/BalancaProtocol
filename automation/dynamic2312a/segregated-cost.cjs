'use strict'
// Recheck the measurements produced by local.cjs. No network and no live credit.
const assert=require('node:assert/strict')
const {settleCaps,cap,unwrap,batch,net,recycle,floor}=require('../live2311/cost-policy.cjs')
const {executorFeeCaps}=require('../live239/release.json')
function amount(s){
 assert.equal(typeof s,'string')
 assert.match(s,/^(0|[1-9][0-9]{0,77})$/)
 return BigInt(s)
}
function check(run){
 assert.equal(run.localOnly,true)
 assert.equal(run.chain,99901)
 assert.deepEqual(run.rows.map(r=>r.kind),['local creation','approval','approval','join','sell','buy','reverted','exit','exit'])
 assert.equal(net,floor-recycle)
 let height=0
 const result={scope:'ANVIL_ONLY',submissionEnabled:false,liveCredit:0}
 for(const r of run.rows){
  const used=amount(r.gas)
  assert.ok(used>0n&&Number.isSafeInteger(r.block)&&r.block>height)
  height=r.block
  if(r.kind==='reverted'){
   const lost=amount(r.cost)
   assert.ok(lost>0n&&lost%used===0n)
   // A reverted intent earns nothing. Its cost belongs to the executor.
   result.revert={gasWei:lost,fee:0n}
   continue
  }
  if(!['sell','buy'].includes(r.kind))continue
  const x=r.cost,buy=r.kind==='buy'
  assert.equal(x.localOnly,true)
  assert.equal(x.submissionEnabled,false)
  assert.equal(x.buy,buy)
  assert.equal(amount(x.units),used)
  assert.equal(amount(x.conversionReserve),buy?0n:unwrap)
  const actual=amount(x.actualCost),limit=amount(x.ceiling),reviewed=amount(x.reviewedFee)
  const projected=amount(x.projected)
  assert.ok(used<=settleCaps.capUnits&&actual>0n&&actual%used===0n&&actual/used<=settleCaps.capPrice)
  assert.ok(projected>0n&&projected<=limit&&actual<=limit&&limit<=cap)
  // Check both integer inequalities. No residual sale credit is assigned to
  // purchases. The USDC side remains conditional on a verified recycle batch.
  const need=amount(x.fullCoverage)
  if(buy)assert.ok(need*net>=limit*batch&&(need-1n)*net<limit*batch)
  else assert.equal(need,limit+unwrap)
  assert.ok(reviewed>=need&&reviewed<=BigInt(executorFeeCaps[Number(buy)]))
  assert.equal(x.status,reviewed===need?'ECONOMIC_AUTHORIZATION_REQUIRED':'GAS_REVIEW')
  result[r.kind]={unit:buy?'USDC6':'WHYPE18',gasWei:actual,ceilingWei:limit,
   reviewed,requiredAtCeiling:need,difference:reviewed-need,status:x.status}
 }
 return result
}
module.exports={check}
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path')
 const input=JSON.parse(fs.readFileSync(path.join(process.argv[2],'local-signed-99901.json'),'utf8'))
 const report=JSON.stringify(check(input),(_,x)=>typeof x==='bigint'?String(x):x)
 fs.writeFileSync(path.join(process.argv[2],'segregated-cost.json'),report+'\n',{flag:'wx'})
 console.log('SEGREGATED_COST',report)
}
