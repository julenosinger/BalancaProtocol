'use strict'
// Deterministic decisions only. No RPC, secrets, broadcast or release authority.
const {check}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const {schedule}=require('../machine.cjs')
const C=require('../chain.cjs')
const scope=['chain','hyper','amm','mandate','market','account','witness','reconciler','guardian','operator']
function decide(p,g,grant,ledger,now,timing={}){
 profile(p)
 check(ledger.stop===false&&ledger.generation===grant.generation&&Number.isSafeInteger(grant.generation)&&grant.generation>0,'EMERGENCY_STOP')
 check(scope.every(k=>grant[k]===p[k])&&p.witness!==p.reconciler&&g.epoch===grant.epoch,'GRANT_SCOPE')
 C.verify(g,p)
 check(Number.isSafeInteger(now)&&Number.isSafeInteger(grant.start)&&Number.isSafeInteger(grant.end)&&
  grant.start<=now&&now<grant.end&&grant.end-grant.start<=86400,'SESSION_WINDOW')
 check(Number.isSafeInteger(grant.count)&&grant.count>0&&typeof grant.first==='bigint'&&grant.first>0n,'SESSION_COUNT')
 const result=(action,fields={})=>({action,...fields,maySign:false,writes:0})
 if(ledger.pending)return result('RECOVER')
 const seq=g.sequence+1n
 if(seq===grant.first+BigInt(grant.count)){
  // A sequence can also advance outside the session. Never infer receipts from it.
  if(ledger.confirmed!==g.sequence)return result('RECOVER',{reason:'FINAL_RECEIPT_REQUIRED'})
  return result('COMPLETE')
 }
 check(seq>=grant.first&&seq<grant.first+BigInt(grant.count)&&ledger.confirmed===g.sequence,'SEQUENCE_DRIFT')
 check(g.pending===0n&&/^0x0{64}$/.test(g.active),'RISK_BLOCKED')
 const t=Number(C.quantity(g.block.timestamp))
 check(t<=now+1&&now-t<15,'STALE_BLOCK')
 for(const role of ['witness','reconciler']){
  const spend=ledger.used[role],limit=grant.budgets[role]
  check(typeof spend==='bigint'&&spend>=0n&&typeof limit==='bigint'&&limit>spend&&g.gas[role]>0n,'SESSION_BUDGET')
 }
 const first=g.first.observedAt,active=first>0n
 // attestPosition invalidates prior credit. An open pair must use the first
 // observation, then independently compare the later source before signing.
 if(active)check(g.first.freeMargin>=p.minMargin&&C.hash(g.first.evidence)&&first===g.lastObservation,'MARGIN_DEFICIT')
 else check(g.marginFresh&&g.positionFresh&&!g.marginDeficit&&g.margin>=p.minMargin&&
  g.positionAt+300n>BigInt(now)&&g.marginAt+300n>BigInt(now),'MARGIN_DEFICIT')
 if(active)check(first<=BigInt(now)&&first+300n>BigInt(now)&&g.first.next===seq&&g.first.user===p.account&&g.first.market===p.market,'FIRST_INVALID')
 const interval=grant.minIntervalSeconds??0
 check(Number.isSafeInteger(interval)&&interval>=0&&interval<300,'INVALID_TIMING')
 const window=schedule(g,now,{...timing,gasReady:true,need:true,session:true})
 check(window.viable&&now+window.one*(active?1:2)<grant.end,'WINDOW_TOO_SHORT')
 if(!active&&interval){
  // A rate policy may defer a fresh pair, never the second half of an open pair.
  const wait=Number(g.positionAt)+interval-now
  const expires=Number(g.positionAt<g.marginAt?g.positionAt:g.marginAt)+300
  check(now+Math.max(0,wait)+window.one*2<Math.min(expires,grant.end),'WINDOW_TOO_SHORT')
  if(wait>0)return result('WAIT',{nextSeconds:wait})
 }
 if(!window.renewal)return result('WAIT',{nextSeconds:window.nextSeconds})
 return result(active?'PREPARE_RECONCILER':'PREPARE_WITNESS',{sequence:seq,deadline:active?Math.min(grant.end,Number(first)+300):grant.end})
}
module.exports={decide,scope}
