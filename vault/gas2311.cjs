'use strict'
// Read-only. The caller supplies two independent network transports and binds
// calldata, account, nonce, chain, budget and expiry before any wallet handoff.
const check=(b,e)=>{if(!b)throw Error(e)}
const quantity=x=>{check(typeof x==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i.test(x),'GAS_QUANTITY');return BigInt(x)}
const max=(a,b)=>a>b?a:b
const median=values=>values.sort((a,b)=>a>b?1:a<b?-1:0)[Math.floor((values.length-1)/2)]
const hex=n=>'0x'+n.toString(16)
function block(head){
 const n=quantity(head.number)
 check(n>0n&&/^0x[a-f0-9]{64}$/i.test(head.hash)&&BigInt(head.hash)>0n,'GAS_BLOCK')
 return {n,hash:head.hash.toLowerCase(),base:head.baseFeePerGas==null?null:quantity(head.baseFeePerGas)}
}
async function sample(chain,read,tx){
 const opt=(method,p)=>Promise.resolve().then(()=>read(method,p)).catch(()=>null)
 const [id,h,g,signal,history,units]=await Promise.all([
  read('eth_chainId',[]),read('eth_getBlockByNumber',['latest',false]),read('eth_gasPrice',[]),
  opt('eth_maxPriorityFeePerGas',[]),opt('eth_feeHistory',['0x5','latest',[50]]),
  Promise.resolve().then(()=>read('eth_estimateGas',[tx,'latest'])).catch(e=>{
   throw Error(e?.code==='CALL_EXCEPTION'||/revert/i.test(e?.message)?'GAS_SIMULATION':'GAS_RPC')
  })])
 check(quantity(id)===BigInt(chain),'GAS_CHAIN')
 const head=block(h),gas=quantity(g),estimate=quantity(units)
 check(estimate>0n&&gas>0n,'GAS_EMPTY')
 let reward=null,forecast=null
 if(history?.baseFeePerGas?.length===6&&history?.reward?.length===5&&history.oldestBlock!=null){
  const last=quantity(history.oldestBlock)+4n
  if(last+3n>=head.n&&last<=head.n+3n){
   forecast=quantity(history.baseFeePerGas[5])
   reward=median(history.reward.map(row=>quantity(row[0])))
  }
 }
 const priority=signal==null?null:quantity(signal)
 return {head,gas,estimate,priority,reward,forecast}
}
async function quote({chain,rpc,tx,capWei=null,capPrice=null,capUnits=null,previous=null}){
 check([99901,99801].includes(chain)&&Array.isArray(rpc)&&rpc.length===2&&rpc[0]!==rpc[1],'GAS_RPC')
 check(tx&&/^0x[0-9a-f]{40}$/i.test(tx.from)&&(tx.to==null||/^0x[0-9a-f]{40}$/i.test(tx.to))&&
  /^0x(?:[0-9a-f]{2})*$/i.test(tx.data??'0x')&&(tx.chainId==null||BigInt(tx.chainId)===BigInt(chain)),'GAS_TX')
 // Ignore an earlier offer's envelope. Fees are re-derived for the same call.
 const call=Object.fromEntries(['from','to','value','data','nonce','accessList'].filter(k=>tx[k]!=null).map(k=>[k,tx[k]]))
 const rows=await Promise.all(rpc.map(r=>sample(chain,r,call))).catch(e=>{
  if(/^GAS_/.test(e?.message))throw e
  throw Error('GAS_RPC')
 })
 const [a,b]=rows,[low,high]=a.head.n<b.head.n?[a,b]:[b,a]
 check(high.head.n-low.head.n<=8n,'GAS_HEAD')
 const common=await Promise.all(rpc.map(async read=>block(await read('eth_getBlockByNumber',[hex(low.head.n),false]))))
 check(common.every(x=>x.n===low.head.n&&x.hash===low.head.hash&&x.base===low.head.base)&&
   (low.head.n!==high.head.n||high.head.hash===low.head.hash)&&
   (a.head.base==null)===(b.head.base==null),'GAS_DIVERGENCE')
 // The confirmed anchor must still be canonical even if both heads advanced.
 if(previous){
  check(previous.chain===chain,'GAS_CHAIN')
  const n=BigInt(previous.block)
  check(n<=low.head.n,'GAS_HEAD')
  const anchors=n===low.head.n?common:await Promise.all(rpc.map(async read=>
   block(await read('eth_getBlockByNumber',[hex(n),false]))))
  check(anchors.every(h=>h.n===n&&h.hash===previous.hash),'GAS_REORG')
 }
 const estimate=max(a.estimate,b.estimate),limit=(estimate*115n+99n)/100n
 const legacy=a.head.base==null
 // Use the observed block medians. A total gasPrice already includes
 // priority, so only its positive difference is used as a fallback.
 const tips=rows.map(x=>x.reward??x.priority??max(0n,x.gas-(x.head.base??0n)))
 const priority=legacy?0n:max(...tips)
 const price=legacy?max(a.gas,b.gas):max(a.head.base,b.head.base)+priority
 const maxFee=legacy?price:max(price,max(a.forecast??0n,b.forecast??0n)+priority)
 const ceiling=limit*maxFee,projected=estimate*price
 check(price>0n&&(capWei==null||ceiling<=BigInt(capWei))&&(capPrice==null||maxFee<=BigInt(capPrice))&&
   (capUnits==null||limit<=BigInt(capUnits)),'GAS_CAP')
 return Object.freeze({chain,block:String(low.head.n),hash:low.head.hash,legacy,estimate:String(estimate),limit:String(limit),
  price:String(price),maxFee:String(maxFee),priority:String(priority),projected:String(projected),ceiling:String(ceiling),
  observations:rows.map(r=>({gasPrice:String(r.gas),feeHistory:r.reward!=null,prioritySupported:r.priority!=null,
   estimate:String(r.estimate),base:r.head.base==null?null:String(r.head.base)}))})
}
function apply(tx,g){
 const clean={...tx,gas:hex(BigInt(g.limit))}
 for(const k of ['gasPrice','maxFeePerGas','maxPriorityFeePerGas'])delete clean[k]
 if(g.legacy)clean.gasPrice=hex(BigInt(g.price))
 else {clean.maxFeePerGas=hex(BigInt(g.maxFee));clean.maxPriorityFeePerGas=hex(BigInt(g.priority))}
 return clean
}
// Only increases inside the protocol's hard caps can be reviewed again.
// The chain, transaction format and canonical block checks are mandatory.
function increases(previous,fresh){
 check(previous.chain===fresh.chain,'GAS_CHAIN')
 check(previous.legacy===fresh.legacy,'GAS_MODEL')
 check(BigInt(fresh.block)>=BigInt(previous.block),'GAS_HEAD')
 check(BigInt(previous.block)!==BigInt(fresh.block)||previous.hash===fresh.hash,'GAS_REORG')
 return ['limit','maxFee','priority','ceiling'].filter(k=>BigInt(fresh[k])>BigInt(previous[k]))
}
function within(previous,fresh){
 check(!increases(previous,fresh).length,'GAS_REVIEW')
 return fresh
}
module.exports={quote,apply,within,increases}
