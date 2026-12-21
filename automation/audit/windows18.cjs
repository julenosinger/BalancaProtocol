'use strict'
// Evaluate measured headers only. A future finalized tag crossing a sampled head is an
// upper bound on observed height progress. It is not proof of a transaction's finality.
const {hash}=require('../chain.cjs')
const valid=b=>!!b&&Number.isSafeInteger(b.stamp)&&Number.isSafeInteger(b.height)&&b.height>0&&hash(b.hash)
const abs=x=>x<0n?-x:x
function gap(mark,oracle){
 if(!/^[1-9]\d{0,39}$/.test(mark)||!/^[1-9]\d{0,39}$/.test(oracle))return null
 const denom=BigInt(oracle),delta=abs(BigInt(mark)-denom)
 return {bps:Number(delta*10000n/denom),diverges:delta*100n>denom}
}
function assess(samples){
 return samples.map((s,i)=>{
  const head=s.latest,final=s.finalized,ok=valid(head)&&valid(final)&&head.stamp>=final.stamp&&head.height>=final.height
  const lag=ok?head.stamp-final.stamp:null
  const prices=s.result.map(r=>{
   const c=r.context,l=r.external,e=r.sourceErrors||{}
   if(!c||!l||r.error||e.context||e.external||!hash(l.hash)||c.szDecimals!==2||
      c.index!==l.index||!(r.key==='testnet'&&r.chain===99801&&l.chain===998&&c.index===135||
        r.key==='mainnet'&&r.chain===99901&&l.chain===999&&c.index===159))return null
   const info=gap(c.mark,c.oracle),read=gap(l.mark,l.oracle)
   if(!info||!read)return null
   return {key:r.key,info,read,markEqual:c.mark===l.mark,oracleEqual:c.oracle===l.oracle}
  })
  const observation=prices.find(p=>p?.key==='testnet')
  const crossing=ok&&samples.slice(i+1).find(f=>valid(f.finalized)&&f.finalized.height>=head.height)
  const blocks=[]
  if(lag===null||lag+90>=300)blocks.push('FINALITY_WINDOW')
  if(!observation)blocks.push('UNAVAILABLE')
  else if(observation.info.diverges||observation.read.diverges)blocks.push('DIVERGENT_PRICE')
  return {lag,safeMatches:valid(s.safe)&&valid(final)&&s.safe.hash===final.hash&&s.safe.height===final.height,
   observedHeightCrossingSeconds:crossing?Math.ceil((crossing.start-s.start)/1000):null,
   prices,blocks,maySign:false}
 })
}
// Offline timing model for a potential atomic proof envelope. No change to V4, no
// signer, no grant and no credit for a proof whose original observation has expired.
function compareWindows({observed,second,included,finalized,canonical,epochMatches}){
 const times=[observed,second,included,finalized]
 if(!times.every(Number.isSafeInteger)||observed<=0||observed>=second||second>included||included>finalized)throw Error('Invalid chronology')
 const expiry=observed+300,admissible=canonical===true&&epochMatches===true&&included<=expiry
 return {expiry,admissible,auditOnly:admissible&&finalized>expiry,remainingAtFinality:admissible?Math.max(0,expiry-finalized):0,
  maySign:false,mayIncreaseRisk:false}
}
module.exports={assess,gap,compareWindows}
