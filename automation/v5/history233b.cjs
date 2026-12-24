'use strict'
// Compatibility adapter for the original standalone regression fixtures.
// This module is not imported by the assistant. It deliberately uses the
// archived plan and events because those fixtures supply a partial action.
const {check}=require('./finality.cjs')
const Fees=require('./fees233a.cjs')
const {scope}=require('./recovery233a.cjs')
const Core=require('./fee-proof.cjs')
const {mainnet:m}=require('../evidence/phase233a.json')
const tx=m.receipts[2]
const anchor=Object.freeze({chain:m.chain,treasury:m.treasury,nonce:BigInt(tx.nonce),hash:tx.hash,
 block:tx.blockHash,height:tx.block,index:1,used:BigInt(tx.gasUsed),gas:BigInt(tx.signedGas),
 base:BigInt(tx.baseFeePerGas),tip:BigInt(tx.maxPriorityFeePerGas),max:BigInt(tx.maxFeePerGas),paid:BigInt(tx.feeWei)})
function archive(p,i,h,a,b,inclusion,indexes){
 const step=p.actions[i]
 check(scope(p)&&i===tx.nonce&&h===tx.hash&&step.name===tx.name&&step.to===m.runtime[0].address&&
  step.dataHash===tx.inputHash&&inclusion.hash===tx.blockHash&&Number(inclusion.number)===tx.block&&
  indexes.every(x=>Fees.uint(x)===BigInt(anchor.index)),'WRONG_SCOPE')
 for(const k of ['used','gas','base','max','tip','kind']){
  const target=k==='kind'?2n:anchor[k]
  check((a[k]??b[k])===target&&(b[k]??a[k])===target,'ARCHIVE_CHANGED')
 }
}
module.exports={anchor,
 settle:(p,i,h,a,b,block,indexes,opts)=>Core.settle(p,i,h,a,b,block,indexes,opts,archive),
 describe:(a,b,msg,proof)=>Core.describe(a,b,msg,proof,tx.nonce,tx.name),
 evidenceMatches:x=>Core.evidenceMatches(x,anchor),
 verifyDebit:(p,read,checkpoint)=>{check(scope(p),'WRONG_SCOPE');return Core.verifyDebit(anchor,read,checkpoint)}
}
