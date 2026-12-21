'use strict'
// Info's context has no provider timestamp. Bound the whole fetch, then compare to
// the independently stamped L1Read block. Never substitute a local time for block time.
const {parseContext}=require('../../market/sources.js')
const {check}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const {fresh}=require('../../vault/positions.cjs')
const outside=(a,b)=>(a>b?a-b:b-a)*100n>b
async function context(p,signal,request=fetch){
 const spec=profile(p),started=Date.now()
 const r=await request(spec.network.infoURL,{method:'POST',redirect:'manual',credentials:'omit',
  headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'metaAndAssetCtxs'}),
  signal:AbortSignal.any([signal,AbortSignal.timeout(7500)])})
 check(r.ok&&!r.redirected,r.status===429?'RPC_THROTTLED':'INFO_FAILED')
 let text='',bytes=0
 const decoder=new TextDecoder()
 for await(const chunk of r.body){
  bytes+=chunk.length
  check(bytes<=2097152,'RESPONSE_TOO_LARGE')
  text+=decoder.decode(chunk,{stream:true})
 }
 const v=parseContext(JSON.parse(text+decoder.decode()),'HYPE')
 check(v.index===spec.index&&v.szDecimals===2&&!v.issues.length,'BAD_OBSERVATION')
 return {mark:v.mark,oracle:v.oracle,received:Date.now(),started,index:v.index,divergent:outside(v.mark,v.oracle)}
}
function agree(info,external){
 check(info.index===external.index&&[info.mark,info.oracle,external.mark,external.oracle].every(x=>typeof x==='bigint'&&x>0n),'INVALID_PRICE')
 check(fresh(info.started)&&fresh(info.received)&&info.received>=info.started,'STALE_OBSERVATION')
 // HYPE szDecimals=2, so a precompile price unit corresponds to 10^14 Q18.
 check(!outside(info.mark,info.oracle)&&!outside(external.mark,external.oracle)&&
  !outside(info.mark,external.mark*10n**14n)&&!outside(info.oracle,external.oracle*10n**14n),'DIVERGENT_PRICE')
}
module.exports={context,agree}
