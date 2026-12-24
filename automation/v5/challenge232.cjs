'use strict'
// Persist only the unsigned evidence. Never return a bundle after a stop or a
// changed lease. No raw transaction, key or individual signature belongs here.
const {check,fresh}=require('./finality.cjs')
const {id}=require('./typed-ethers23.mjs')
function journal(db,p,permit,clock=Date.now){
 const v=permit,scope=[p.chain,p.planHash,v.grant,v.generation,...(v.publicGrant?[v.trader,v.nonce,v.sequence,v.revision,v.buy,v.size]:[])].join('/')
 const lookup=()=>db.prepare('SELECT * FROM v5_round WHERE scope=?').bind(scope).first()
 const deadline=x=>{
  const end=x.order?x.order.deadline*1000:+x.block.timestamp*1000+18000
  return v.continuous?end:Math.min(end,Math.floor(v.end/1000)*1000)
 }
 async function resume(state){
  fresh(state.block,clock())
  const row=await lookup()
  if(!row||row.deadline<Math.min(clock(),+state.block.timestamp*1000))return
  check(id(row.challenge)===row.digest,'ROUND_CHANGED')
  const c=JSON.parse(row.challenge)
  check(deadline(c)===row.deadline,'ROUND_CHANGED')
  return c
 }
 async function save(x){
  const s=JSON.stringify(x),d=id(s),end=deadline(x)
  check(s.length<=180000&&end>clock()+1500,'ROUND_EXPIRED')
  await db.prepare('INSERT INTO v5_round VALUES(?,?,?,?) ON CONFLICT(scope) DO UPDATE SET '+
   'challenge=excluded.challenge,digest=excluded.digest,deadline=excluded.deadline WHERE v5_round.deadline<?')
   .bind(scope,s,d,end,Math.min(+x.block.timestamp*1000,clock())).run()
  check((await lookup())?.digest===d,'ROUND_CONFLICT')
 }
 return {resume,save}
}
module.exports={journal}
