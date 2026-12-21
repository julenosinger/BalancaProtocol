'use strict'
// Bootstrap the existing preview's index with finalized receipts. No D1 or transaction transport.
const {verify}=require('../../vault/manifest.cjs')
const pin=require('../../vault/forge-build.json')
const R=require('../../multi/registry.js'),C=require('../chain.cjs')
const {check,postRotation:p}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
const {rotation}=require('../controlled/activation.cjs')
const c=R.get('testnet')
const tag=n=>'0x'+n.toString(16)
async function index(manifest,call){
 const [id,b]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',['finalized',false])])
 check(C.quantity(id)===BigInt(p.chain)&&C.hash(b.hash),'WRONG_CHAIN')
 const block={chain:c.chain,hash:b.hash,tag:b.number,height:Number(C.quantity(b.number)),time:Number(C.quantity(b.timestamp))*1000}
 const contracts=await verify(manifest,c,call,pin,block)
 const {BalancaAMM:a,HedgeMandate:h}=contracts
 check(a.address===p.amm&&h.address===p.mandate&&h.values.marketId===p.market&&h.values.account===p.account&&a.values.hedgeMandate===p.mandate,'WRONG_BINDING')
 const logs=await call('eth_getLogs',[{address:[a.address,h.address],fromBlock:tag(Math.min(a.block,h.block)),toBlock:b.number}])
 const receipts=new Map(),events=[]
 for(const l of logs){
  const k=[a,h].find(x=>x.address.toLowerCase()===l.address.toLowerCase())
  check(k&&!l.removed&&C.hash(l.transactionHash)&&C.quantity(l.blockNumber)>=BigInt(k.block)&&C.quantity(l.blockNumber)<=BigInt(block.height),'BAD_LOG')
  if(!receipts.has(l.transactionHash)){
   const [r,t]=await Promise.all([call('eth_getTransactionReceipt',[l.transactionHash]),call('eth_getBlockByNumber',[l.blockNumber,false])])
   check(r?.status==='0x1'&&r.transactionHash===l.transactionHash&&r.blockHash===t.hash&&t.number===l.blockNumber&&
    t.transactions[Number(C.quantity(r.transactionIndex))]===r.transactionHash,'BAD_RECEIPT')
   receipts.set(l.transactionHash,{r,t})
  }
  const {r,t}=receipts.get(l.transactionHash)
  check(r.blockHash===l.blockHash&&r.blockNumber===l.blockNumber&&r.logs.some(e=>e.logIndex===l.logIndex&&e.address===l.address&&
   e.data===l.data&&JSON.stringify(e.topics)===JSON.stringify(l.topics)),'BAD_EVENT')
  const value=k.iface.parseLog(l)
  check(value,'BAD_EVENT')
  events.push({address:k.address,height:+l.blockNumber,hash:l.blockHash,tx:l.transactionHash,idx:+l.logIndex,kind:value.name,
   body:stringify({utc:new Date(+t.timestamp*1000).toISOString(),fields:value.args.toArray(true)})})
 }
 check(receipts.has(rotation)&&new Set(events.map(x=>x.tx+'/'+x.idx)).size===events.length,'INCOMPLETE')
 await C.canonical(call,b)
 return {chain:c.chain,block,events,receipts:receipts.size,market:c.chain+'-'+a.address.toLowerCase()}
}
if(require.main===module){
 const manifest=JSON.parse(require('node:fs').readFileSync(process.argv[2]))
 const io=C.clients(AbortSignal.timeout(240000))
 const call=async(m,args=[])=>{
  if(m!=='eth_getLogs')return io.call(m,args)
  const r=await fetch(c.rpcURL,{method:'POST',redirect:'error',signal:io.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({method:m,params:args,id:1,jsonrpc:'2.0'})})
  const j=await r.json()
  check(r.ok&&j.id===1&&j.jsonrpc==='2.0'&&!j.error&&Array.isArray(j.result),'INDEX_UNAVAILABLE')
  return j.result
 }
 index(manifest,call).then(v=>console.log(stringify(v))).catch(e=>{console.error(e.message);process.exitCode=1})
}
module.exports={index}
