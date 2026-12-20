'use strict'
// Post-deadline inspection. No signing port, wallet material, grants or state mutations.
// A finalized historical receipt is never a renewable authorization.
const {inspect}=require('../receipts.cjs')
const {check}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const C=require('../chain.cjs')
async function recover(call,p,grant,records){
 profile(p)
 check(grant.chain===p.chain&&grant.market===p.market&&grant.mandate===p.mandate&&
  grant.amm===p.amm&&grant.account===p.account&&grant.witness===p.witness&&
  grant.reconciler===p.reconciler&&C.hash(grant.id),'WRONG_TARGET')
 const {id,...fields}=grant
 check(require('../../vault/positions.cjs').digest(fields)===id,'INVALID_GRANT')
 const result={chain:p.chain,market:p.market,writes:0,maySign:false,historical:true}
 let first
 for(const role of ['witness','reconciler']){
  const record=records[role]
  if(!record?.tx)return {...result,state:record?'UNCERTAIN':'NO_RECEIPT',role}
  check(record.grant===grant.id&&record.role===role&&C.hash(record.calldataHash)&&
    /^(0|[1-9][0-9]*)$/.test(record.nonce),'RECORD_MISMATCH')
  const r=await inspect(call,{role,tx:record.tx,nonce:BigInt(record.nonce),calldataHash:record.calldataHash},p)
  result[role]={tx:r.tx,block:r.block,finality:r.finality}
  if(r.finality!=='FINALIZED')return {...result,state:r.finality,role}
  const f=r.fields
  check(f.next===BigInt(grant.seq)&&f.size===0n&&f.freeMargin===0n,'EVENT_MISMATCH')
  if(role==='witness'){
   check(BigInt(r.block)>BigInt(grant.block),'ROTATION_ORDER')
   first=r
  }else{
   check(first.block<r.block&&first.fields.observedAt===f.start&&first.fields.evidence===f.sourceA&&
     f.sourceA!==f.sourceB&&f.end>f.start,'WITNESS_MISMATCH')
   const header=await call('eth_getBlockByNumber',['0x'+first.block.toString(16),false])
   check(header?.hash===first.blockHash&&C.quantity(header.number)===BigInt(first.block),'WITNESS_REORG')
  }
 }
 return {...result,state:'PAIR_FINALIZED'}
}
module.exports={recover}
