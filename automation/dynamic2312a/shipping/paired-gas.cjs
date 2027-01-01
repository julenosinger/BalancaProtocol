'use strict'
// Worker-compatible projection of startup.observeFees. Pin both common
// headers and age the observation from the older of block and request.
const check=(v,k)=>{if(!v)throw Error(k)}
const word=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x)&&BigInt(x)!==0n
const quantity=v=>typeof v==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v)
const quantityOf=n=>'0x'+BigInt(n).toString(16)
// Match the cross-source EIP-1559 envelope in vault/gas2311.cjs.
// The largest base (or forecast) and the largest observed tip can be on
// different heads. A total gasPrice is a floor, never an additional tip.
function pairedMaxFee(a,b){
 const max=(x,y)=>x>y?x:y
 const base=max(max(BigInt(a.base),a.forecast),max(BigInt(b.base),b.forecast))
 return max(max(a.gas,b.gas),base+max(a.priority,b.priority))
}
async function pairedGas(providers,clock=Date.now){
 check(providers.length===2&&providers[0].rpc!==providers[1].rpc&&providers.every(p=>typeof p.origin==='string'&&p.origin.trim()===p.origin&&p.origin.length)&&
  providers[0].origin.toLowerCase()!==providers[1].origin.toLowerCase(),'Gas sources')
 const at=clock()
 const header=h=>{
  check(word(h.hash)&&word(h.parentHash)&&[h.number,h.baseFeePerGas,h.timestamp].every(quantity),'Gas header')
  const t=Number(BigInt(h.timestamp)*1000n)
  check(Number.isSafeInteger(t)&&t>0&&t<=clock(),'Gas timestamp')
  return {timestamp:t,parent:h.parentHash,base:h.baseFeePerGas}
 }
 const rows=await Promise.all(providers.map(async({rpc})=>{
  // Pin history to the same head even when rate limiting spaces out reads.
  const [chain,head]=await Promise.all([rpc.send('eth_chainId',[]),rpc.send('eth_getBlockByNumber',['latest',false])])
  check(BigInt(chain)===99901n&&word(head.hash)&&BigInt(head.number)>=4n,'Gas head')
  const [gas,h]=await Promise.all([rpc.send('eth_gasPrice',[]),rpc.send('eth_feeHistory',['0x5',quantityOf(head.number),[50]])])
  const details=header(head)
  check([chain,head.number,head.baseFeePerGas,gas,h.oldestBlock].every(quantity)&&Array.isArray(h.reward)&&
   h.reward.every(row=>Array.isArray(row)&&row.length===1&&quantity(row[0]))&&Array.isArray(h.baseFeePerGas)&&
   h.baseFeePerGas.every(quantity),'Gas reward')
  const block=BigInt(head.number),end=BigInt(h.oldestBlock)+4n
  check(BigInt(head.baseFeePerGas)>0n&&BigInt(gas)>0n,'Gas price')
  check(h.reward.length===5&&h.baseFeePerGas.length===6,'Gas history length')
  check(end===block,'Gas history height')
  check(BigInt(h.baseFeePerGas[4])===BigInt(head.baseFeePerGas),'Gas history base')
  // Require a five-block reward median from each source.
  const rewards=h.reward.map(x=>BigInt(x[0]))
  check(rewards.every(n=>n>=0n),'Gas reward')
  const priority=rewards.sort((a,b)=>a<b?-1:a>b?1:0)[2]
  return {...details,block,hash:head.hash,gas:BigInt(gas),priority,forecast:BigInt(h.baseFeePerGas[5])}
 }))
 rows.sort((a,b)=>a.block<b.block?-1:1)
 const [lo,hi]=rows
 check(hi.block-lo.block<=8n,'Gas head')
 const anchors=await Promise.all(providers.map(({rpc})=>rpc.send('eth_getBlockByNumber',[quantityOf(lo.block),false])))
 const same=h=>h.hash===lo.hash&&h.timestamp===lo.timestamp&&h.parent===lo.parent&&h.base===lo.base
 check(anchors.every(h=>BigInt(h.number)===lo.block&&same({...header(h),hash:h.hash}))&&
  (hi.block===lo.block?same(hi):hi.timestamp>=lo.timestamp)&&
  (hi.block!==lo.block+1n||hi.parent===lo.hash),'Gas reorg')
 const done=clock(),start=Math.min(at,lo.timestamp)
 check(Number.isSafeInteger(at)&&Number.isSafeInteger(done)&&done>=at&&done-start<15000,'Gas stale')
 return {chain:99901,sources:providers.map(x=>x.origin),at:start,block:lo.block,hash:lo.hash,maxFee:pairedMaxFee(lo,hi)}
}
module.exports={pairedGas,pairedMaxFee}
