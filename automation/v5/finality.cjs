'use strict'
// Pure journal transitions. Persist the returned JSON with the operation. No send/retry path.
// Timestamps are observation clocks, not sequencer timestamps or estimates of broadcast time.
function check(ok,code){if(!ok)throw Error(code)}
const hash=s=>typeof s==='string'&&/^0x[0-9a-f]{64}$/.test(s)&&BigInt(s)!==0n
function quantity(x){
 check(typeof x==='string'&&/^0x(0|[1-9a-f][0-9a-f]*)$/.test(x)&&Number.isSafeInteger(+x),'BAD_QUANTITY')
 return +x
}
function header(v){
 check(hash(v?.hash)&&quantity(v.number)>0&&quantity(v.timestamp)>0,'BAD_HEADER')
 return v
}
function fresh(h,now){
 const age=now-quantity(header(h).timestamp)*1000
 check(age>=-1500&&age<15000,'STALE_BLOCK')
 return age
}
function start(chain,tx,sentAt=null,source=null){
 check([99801,99901].includes(chain)&&hash(tx),'BAD_IDENTITY')
 check(sentAt===null||Number.isSafeInteger(sentAt)&&sentAt>0,'BAD_CLOCK')
 return {chain,tx,source,sentAt,state:sentAt===null?'WATCHING':'TRANSMITTED',mayResend:false,events:[],inclusion:null}
}
function advance(prev,view,now){
 check(Number.isSafeInteger(now)&&now>=(prev.checkedAt??prev.sentAt??0),'BAD_CLOCK')
 check(prev.tx===view.tx&&prev.chain===quantity(view.chainId),'WRONG_SCOPE')
 const {latest,receipt:r,block,safe,finalized}=view
 fresh(latest,now)
 const heads=[latest,safe,finalized].filter(Boolean)
 for(let i=1;i<heads.length;i++){
  const a=heads[i-1],b=header(heads[i])
  check(+a.number>=+b.number&&+a.timestamp>=+b.timestamp&&(a.number!==b.number||a.hash===b.hash),'INVALID_FINALITY')
 }
 const s={...prev,checkedAt:now,events:prev.events.slice(),canonical:false,confirmations:0,settled:false,mayResend:false}
 function mark(state){
  if(state!==s.state){s.state=state;s.events.push({state,at:now})}
  return s
 }
 // Contradiction requires review even if the same transaction later reappears.
 if(prev.quarantine)return s
 function dispute(reason){
  s.quarantine=true;s.reason=reason
  return mark(prev.finalizedAt?'FINALITY_CONFLICT':'REORG')
 }
 for(const [name,h] of [['safe',safe],['finalized',finalized]]){
  const prior=prev.tags?.[name]
  if(prior&&h&&(+h.number<+prior.number||h.number===prior.number&&h.hash!==prior.hash)){
   s.reason='TAG_CONFLICT'
   s.quarantine=true
   return mark('FINALITY_CONFLICT')
  }
 }
 s.tags={safe:safe&&{number:safe.number,hash:safe.hash},finalized:finalized&&{number:finalized.number,hash:finalized.hash}}
 if(s.inclusion&&block&&header(block).number===s.inclusion.number&&block.hash!==s.inclusion.hash)
  return dispute('REPLACED_BLOCK')
 if(!r)return s.inclusion?mark('RECOVERY_REQUIRED'):s
 check(r.transactionHash===s.tx&&hash(r.blockHash)&&['0x0','0x1'].includes(r.status)&&
  quantity(r.blockNumber)>0&&+r.blockNumber<=+latest.number,'BAD_RECEIPT')
 if(s.inclusion&&(r.blockHash!==s.inclusion.hash||r.blockNumber!==s.inclusion.number||r.status!==s.status))
  return dispute('RECEIPT_CHANGED')
 if(!s.inclusion){
  s.inclusion={number:r.blockNumber,hash:r.blockHash,observedAt:now}
  s.status=r.status
  s.inclusionMs=s.sentAt===null?null:now-s.sentAt
  mark('INCLUDED')
 }
 if(!block)return prev.highest!==undefined?mark('RECOVERY_REQUIRED'):s
 check(header(block).number===r.blockNumber,'WRONG_BLOCK')
 if(block.hash!==r.blockHash)return dispute('NON_CANONICAL')
 check(Array.isArray(block.transactions)&&block.transactions[quantity(r.transactionIndex)]===s.tx,'TX_NOT_IN_BLOCK')
 for(const h of heads)if(h.number===block.number&&h.hash!==block.hash)return dispute('HEADER_CONFLICT')
 s.canonical=true
 s.confirmations=+latest.number-+block.number+1
 if(prev.tags?.finalized&&!finalized||prev.tags?.safe&&!safe){
  s.tags=prev.tags
  return mark('RECOVERY_REQUIRED')
 }
 const stage=finalized&&+finalized.number>=+block.number?3:safe&&+safe.number>=+block.number?2:s.confirmations>=2?1:0
 if((s.highest??0)>stage)return mark('RECOVERY_REQUIRED')
 const names=['CANONICAL','CONFIRMED','SAFE','FINALIZED']
 for(let i=(s.highest??-1)+1;i<=stage;i++){
  // Only record an actual safe observation, never infer it from confirmation count.
  if(i===2&&!safe||i===1&&s.confirmations<2)continue
  mark(names[i])
 }
 mark(names[stage])
 s.highest=stage
 if(stage===3){
  s.finalizedAt??=now
  s.afterInclusionMs=s.finalizedAt-s.inclusion.observedAt
  s.settled=s.status==='0x1'
 }
 return s
}
// Fixed read-only operations. Tags and receipt must come from one provider per poll.
async function readView(journal,request){
 const {tx}=journal
 const get=t=>['eth_getBlockByNumber',[t,false]]
 const [chainId,latest,safe,finalized,receipt]=await request([
  ['eth_chainId',[]],get('latest'),get('safe'),get('finalized'),['eth_getTransactionReceipt',[tx]]])
 const number=journal.inclusion?.number??receipt?.blockNumber
 if(number)quantity(number)
 const tags=[...new Set([number,safe?.number,finalized?.number].filter(Boolean))]
 for(const t of tags)quantity(t)
 const anchors=tags.length?await request(tags.map(get)):[]
 const at=t=>anchors[tags.indexOf(t)]
 for(const h of [safe,finalized])if(h)check(at(h.number)?.hash===h.hash&&at(h.number).number===h.number,'UNSTABLE_TAG')
 return {tx,chainId,latest,safe,finalized,receipt,block:at(number)}
}
function assertPair(a,b){
 check(a.source&&b.source&&a.source!==b.source&&a.chain===b.chain&&a.tx===b.tx&&a.settled&&b.settled&&
  a.canonical&&b.canonical&&!a.quarantine&&!b.quarantine&&a.status==='0x1'&&b.status==='0x1'&&a.state==='FINALIZED'&&b.state==='FINALIZED'&&
  a.inclusion.number===b.inclusion.number&&a.inclusion.hash===b.inclusion.hash,'FINALITY_NOT_VERIFIED')
 return true
}
module.exports={start,advance,readView,fresh,assertPair,header,quantity,check,hash}
