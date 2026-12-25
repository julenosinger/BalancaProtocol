'use strict'
// Read-only. Receives the original tuples from activation_samples, never fills
// in missing prices. Reusable by the alarm and by the offline catch-up job.
const hash=x=>/^0x[a-f0-9]{64}$/i.test(x)
function canonical(row,block,fin){
 return hash(row.h)&&hash(fin?.hash)&&block?.hash===row.h&&block.number===row.n&&block.timestamp===row.t&&
  +fin.number>=+row.n&&+fin.timestamp>=+row.t&&(+fin.number!==+row.n||row.h===fin.hash)
}
async function verify(rows,chain,call){
 const [id,f]=await Promise.all([call('eth_chainId',[]),call('eth_getBlockByNumber',['finalized',false])])
 if(+id!==chain||!hash(f?.hash)||!(+f.number>0))throw Error('FINALITY_UNAVAILABLE')
 const list=rows.filter(r=>+r.n<=+f.number&&hash(r.h))
 const res=await Promise.all(list.map(async r=>{
  const b=await call('eth_getBlockByNumber',[r.n,false])
  return canonical(r,b,f)?[chain,r.slot,r.h,+f.number,f.hash]:null
 }))
 const anchor=await call('eth_getBlockByNumber',[f.number,false])
 if(anchor?.hash!==f.hash)throw Error('FINALITY_CHANGED')
 return res.filter(Boolean)
}
module.exports={canonical,verify}
