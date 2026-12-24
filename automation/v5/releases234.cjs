'use strict'
// One immutable public record per chain. The browser journal is never a
// source of contract addresses or authority for production of a new order.
const releases={99801:require('./testnet-history233.json'),99901:require('./mainnet-history234.json')}
const {check}=require('./finality.cjs')
function record(chain){
 const r=releases[chain]
 check(r&&r.input.chain===chain,'WRONG_CHAIN')
 return r
}
function pinned(chain,p){
 const r=record(chain)
 check(p.chain===chain&&p.planHash===r.planHash&&p.priceCapWei===r.price&&
  new Set(r.hashes).size===8&&r.history.length===8&&r.history.every((row,i)=>
   r.hashes[i]===row.tx&&row.bill.hash===row.tx&&row.inputHash===p.actions[i].dataHash&&
   row.nonce===+p.actions[i].nonce&&row.height<=r.finalized.height&&row.bill.execution==='SUCCESS'),
 'V5 release, receipts or parameters changed.')
 return r
}
module.exports={record,pinned}
