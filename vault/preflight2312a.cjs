'use strict'
// Public lower bound only. The canonical lane independently reserves pending costs.
function covered(c,s){
 const cap=c.policy==='2312A'?1619940000000000n:BigInt(c.gasCap)*BigInt(c.gasPriceCap)
 if(cap<=0n||typeof s.executorNative!=='bigint'||s.executorNative<cap)throw Error('QUOTE_COVERAGE')
 if(c.policy==='2312A'&&(s.nonce<=0n||s.adapter?.toLowerCase()!=='0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3'))throw Error('NO_PRIOR_TRADER')
}
async function fees({read,valid,cooldown,stage,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const check=()=>{if(!valid())throw Error('OBSOLETE')}
 check()
 try{
  const frame=await read(true)
  check()
  return frame
 }catch(e){
  if(!/^QUOTE_(BUSY|THROTTLED|TIMEOUT|STALE)$/.test(e.message))throw e
  check()
  const wait=Math.ceil(cooldown())+25
  if(!Number.isSafeInteger(wait)||wait<25||wait>4500)throw e
  stage()
  await sleep(wait)
  check()
  if(cooldown()>0)throw e
  const frame=await read(false)
  check()
  return frame
 }
}
module.exports={covered,fees}
