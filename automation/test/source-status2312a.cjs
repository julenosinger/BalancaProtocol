'use strict'
// Single pass. Only published contract reads; never a signed packet or address from the journal.
const c=require('../live239/release.json'),E=require('../../vault/node_modules/ethers')
const {normalize,boundary}=require('../../market/candles238.cjs')
const tx='0x952184041ee3b16d7000c34f349560daf8a14091689af6c9877e2be77bb1c0fd'
const trader='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const word=a=>a.slice(2).toLowerCase().padStart(64,'0')
const calldata='0x7ecebe00'+word(trader)
const delay=n=>new Promise(r=>setTimeout(r,n))
const names=['PublicNode','Kinetiq','dRPC']
const sleep=new Map()
let seq=0
async function read(u,name,method,params,label){
 const at=Date.now(),id=++seq
 if((sleep.get(name)||0)>at){console.log('DIAG',name,label,'BACKOFF');return null}
 let status=0,code=0,state='TRANSPORT'
 try{
  const rpc=method.startsWith('eth_')
  const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(rpc?{jsonrpc:'2.0',method,params,id}:params),signal:AbortSignal.timeout(5000),redirect:'error'})
  status=r.status
  const h=r.headers.get('retry-after')
  const ms=h?(/^\d+$/.test(h)?Number(h)*1000:Date.parse(h)-Date.now()):0
  if(ms>0||status===429)sleep.set(name,Date.now()+Math.max(ms||0,30000))
  state='HTTP';if(!r.ok){await r.body?.cancel();return null}
  state='MALFORMED';const j=await r.json()
  if(!rpc){
   if(method==='closed')normalize(j,params.req.endTime+1)
   else if(method==='book'&&(!j?.levels?.[0]?.length||j.time<Date.now()-15000))throw Error('STALE')
   state='OK';return j
  }
  if(j.id!==id||j.jsonrpc!=='2.0')return null
  if(j.error){code=Number(j.error.code)||0
   const m=String(j.error.message||'')
   state=[-32005,-32017,429].includes(code)||/throttl|limit|too many requests/i.test(m)?'THROTTLED':
    code===-32601?'UNSUPPORTED':/archive|trie|historical/i.test(m)?'HISTORY':/revert/i.test(m)?'REVERT':'RPC_ERROR'
   if(state==='THROTTLED')sleep.set(name,Date.now()+30000)
   return null
  }
  state=j.result==null?'NULL':'OK'
  return j.result
 }catch(e){if(e.name==='TimeoutError')state='TIMEOUT';return null}
 finally{console.log('DIAG',name,label,status,code,Date.now()-at,state);await delay(430)}
}
;(async()=>{
 const out=[]
 for(const [i,url] of [...c.rpc,'https://elysium.drpc.org'].entries()){
  const name=names[i],r=(m,p=[],l=m)=>read(url,name,m,p,l)
  if(Number(await r('eth_chainId'))!==99901)continue
  const f=await r('eth_getBlockByNumber',['finalized',false],'finalized'),b=await r('eth_getBlockByNumber',['latest',false],'latest')
  if(!f||!b)continue
  const receipt=await r('eth_getTransactionReceipt',[tx])
  const expected=E.toQuantity(32975012),inc=await r('eth_getBlockByNumber',[expected,false],'receiptBlock')
  const good=receipt?.transactionHash===tx&&receipt?.blockNumber===expected&&receipt?.blockHash===inc?.hash&&receipt?.status==='0x1'
  console.log('PROBE STATUS',name,Number(f.number),Number(b.number),!!good,good&&Number(f.number)>=32975012)
  const n=await r('eth_call',[{to:c.router,data:calldata},b.number],'noncePinned')
  const past=await r('eth_call',[{to:c.router,data:calldata},E.toQuantity(32975011)],'noncePrior')
  await r('eth_call',[{to:c.router,data:calldata},'latest'],'nonceLatest')
  await r('eth_call',[{to:c.router,data:calldata},f.number],'nonceFinalized')
  await r('eth_getLogs',[{address:c.router,fromBlock:expected,toBlock:expected}],'eventsOneBlock')
  await r('eth_estimateGas',[{from:trader,to:c.router,data:calldata}],'estimateView')
  await r('eth_gasPrice');await r('eth_feeHistory',['0x3','latest',[25]])
  await r('eth_maxPriorityFeePerGas')
  const sender=await r('eth_getTransactionByHash',[tx])
  if(good&&sender?.hash===tx&&sender.blockHash===inc.hash&&E.getAddress(sender.to)===c.router&&sender.input.length>130){
   const owner='0x'+sender.input.slice(34,74)
   out.push({name,n,past,hash:inc.hash,owner,ok:owner.toLowerCase()===trader.toLowerCase()})
  }
 }
 if(out.length>=2){
  const first=out[0]
  console.log('PROBE RECEIPT',out.length,'BOUND',out.every(x=>x.owner===first.owner&&x.hash===first.hash),'PRIOR_TRADER',out.filter(x=>x.ok&&x.past&&x.past===first.past&&BigInt(x.past)>0n).length)
 }
 const base='https://api.hyperliquid.xyz/info',end=boundary(Date.now())
 await read(base,'Hyperliquid','closed',{type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}},'sixClosed')
 await read(base,'Hyperliquid','book',{type:'l2Book',coin:'HYPE'},'book')
})().catch(()=>{process.exitCode=1})
