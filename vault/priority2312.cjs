'use strict'
// Local, short-lived priority for the tab that has just handed off a signed
// order. No storage, transport, replay, account selection or signer access.
// A stale quote is still invalidated by its independent absolute timer.
function create(clock=()=>performance.now()){
 let id='',until=0
 function start(digest){
  id=digest
  until=clock()+6500
 }
 function observe(result){
  if(!id||result.id!==id)return
  if(!result.hash&&['QUEUED','PREPARING'].includes(result.stage))return
  until=result.reason==='RPC_THROTTLED'?clock()+3000:0
  id=''
 }
 function delay(chain){
  return chain===99901?Math.max(0,until-clock()):0
 }
 return {start,observe,delay}
}
module.exports={create,...create()}
