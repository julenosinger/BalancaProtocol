'use strict'
// Offline consistency audit. Never treats a historical sample as a live authorization.
const {createHash}=require('node:crypto')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {reconstruct}=require('./replay17.cjs')
const {rotation,blockHash,price}=require('../controlled/activation.cjs')
const {postRotation:p}=require('../config.cjs')
const {index}=require('../networks.cjs').profile(p)
const sha=b=>createHash('sha256').update(b).digest('hex')
const raw=x=>{assert.match(x,/^[1-9][0-9]*$/);return BigInt(x)}
const distance=(a,b)=>a>b?a-b:b-a
// Test the ratio before rounding. The integer basis points in the report are for display only.
const outside=(a,b)=>distance(a,b)*100n>b
function gaps(rows,deadline){
 assert.ok(rows.length&&Number.isSafeInteger(deadline))
 const stats={samples:rows.length,info:0,external:0,infoOutside:0,externalOutside:0,both:0,
  crossSourceOutside:0,missingInfoStart:0,finalityRoom:0,gasWithinCap:0,priceWithinLimit:0}
 const bps=[]
 let prior=0
 for(const row of rows){
  const {start,head,finalized,external:x,info:i,lag}=row
  assert.ok(start>prior&&start<deadline&&Number.isSafeInteger(start)&&Number.isSafeInteger(row.elapsedMs)&&row.elapsedMs>=0)
  prior=start
  assert.ok(row.chain===p.chain&&row.hyper===p.hyper&&row.writes===0&&row.signing===false)
  if(head||finalized){
   assert.ok(BigInt(head.number)>=BigInt(finalized.number))
   assert.equal(lag,Number(BigInt(head.timestamp)-BigInt(finalized.timestamp)))
   const available=Math.min(300,Math.floor(deadline/1000)-Math.floor((start+row.elapsedMs)/1000))
   if(lag>=0&&lag+90<available)stats.finalityRoom++
   if(raw(row.gasPrice)<=price)stats.gasWithinCap++
  }
  if(i){
   if(i.started==null)stats.missingInfoStart++
   else assert.ok(start<=i.started&&i.started<=i.received&&i.index===index)
   assert.ok(i.received>=start&&i.received<=start+row.elapsedMs)
   const m=raw(i.mark),o=raw(i.oracle)
   assert.equal(outside(m,o),i.divergent)
   bps.push(distance(m,o)*10000n/o)
   stats.info++
   if(i.divergent)stats.infoOutside++
  }
  if(x){
   assert.equal(x.index,index)
   assert.equal(x.block,x.anchor.number)
   assert.equal(outside(raw(x.mark),raw(x.oracle)),x.divergent)
   stats.external++
   if(x.divergent)stats.externalOutside++
  }
  if(x&&i){
   stats.both++
   const gap=['mark','oracle'].some(k=>outside(raw(i[k]),raw(x[k])*10n**14n))
   if(gap)stats.crossSourceOutside++
   else if(!x.divergent&&!i.divergent)stats.priceWithinLimit++
  }else assert.ok(row.errors.length>0)
  if(row.screen)assert.ok(!i.divergent&&!x.divergent&&row.fresh&&row.errors.length===0&&i.started!=null)
 }
 if(bps.length){
  bps.sort((a,b)=>a<b?-1:a>b?1:0)
  stats.infoGapBpsFloor=[String(bps[0]),String(bps.at(-1))]
 }
 return stats
}
function checkClosed(d,windowFile,drillFile){
 const e=d.publicExecution,w=e.window,h=d.historicalAudits,r=d.rotation
 assert.equal(sha(windowFile),w.sha256)
 assert.equal(sha(drillFile),h.drillsHash)
 assert.ok(r.hash===rotation&&r.block.hash===blockHash&&r.finality==='FINALIZED'&&r.receipt.status==='0x1')
 assert.ok(e.expired===true&&Date.parse(d.generatedAt)>=Date.parse(e.notAfter)&&e.armed===false&&e.transactions.length===0&&e.signatures===0&&e.gasSpentWei==='0')
 assert.ok(e.chain===p.chain&&e.contract.toLowerCase()===p.mandate.toLowerCase()&&e.market===p.market&&e.notAfter===w.closeUTC)
 assert.ok(w.lastComplete.checked&&w.lastComplete.paused&&w.lastComplete.sequence==='2'&&w.lastComplete.revision==='7')
 const rows=windowFile.toString().trim().split('\n').map(x=>JSON.parse(x))
 const counts=gaps(rows,Date.parse(e.notAfter))
 assert.equal(counts.samples,w.samples)
 assert.equal(counts.infoOutside,w.infoDivergent)
 assert.equal(counts.externalOutside,w.externalDivergent)
 assert.ok(rows.every(x=>x.screen===false)&&counts.priceWithinLimit===0)
 const calls=JSON.parse(drillFile),matches=h.replay.filter(x=>x.matched)
 assert.equal(new Set(calls.map(x=>x.data.witness.hash)).size,calls.length)
 assert.equal(new Set(matches.map(x=>x.calldataHash)).size,calls.length)
 assert.equal(calls.length,h.independentlyReproduced)
 assert.ok(calls.length>0)
 for(const {data} of calls){
  reconstruct(data)
  const a=matches.filter(x=>x.calldataHash===data.witness.hash)
  assert.equal(a.length,1)
  const [proof]=a
  assert.ok(data.blocked==='DIVERGENT_PRICE'&&proof.block.hash===data.witness.simulationBlock.hash&&
   proof.rpcReturn==='0x'&&proof.maySign===false&&proof.writes===0&&BigInt(proof.final)>=BigInt(proof.block.number))
 }
 return {scope:'ARCHIVE_ONLY',writes:0,maySign:false,reconstructed:calls.length,...counts}
}
if(require.main===module){
 const read=name=>fs.readFileSync(__dirname+'/../evidence/phase17'+name)
 console.log(JSON.stringify(checkClosed(JSON.parse(read('.json')),read('-window.ndjson'),read('-drills.json'))))
}
module.exports={gaps,checkClosed}
