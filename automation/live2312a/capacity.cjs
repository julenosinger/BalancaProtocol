'use strict'
const {keccak256}=require('../../vault/node_modules/ethers')
const c=require('../live239/release.json')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const trader='0x53C7225209f9C62AD613d0586a4eD4244edc94E8'
const nonce={to:c.router,data:'0x7ecebe00'+owner.slice(2).padStart(64,'0')}
const approval={from:owner,to:c.tokens[0],data:'0x095ea7b3'+trader.slice(2).padStart(64,'0')+'38d7ea4c68000'.padStart(64,'0')}
const hex=x=>'0x'+x.toString(16)
const chain=[...c.rpc,'https://elysium.drpc.org']
const results=[],sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function read(source){
 let pause=0,id=0
 const metrics=[]
 async function rpc(label,method,...params){
  if(!/^eth_(chainId|call|estimateGas|getCode|getBlockByNumber|getLogs|feeHistory|gasPrice|maxPriorityFeePerGas)$/.test(method))throw Error('READ_ONLY')
  const item={label,method};metrics.push(item)
  await sleep(210)
  if(pause>Date.now()){item.cooldown=true;return null}
  const start=performance.now()
  try{
   const res=await fetch(source,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,params,id:++id,jsonrpc:'2.0'}),signal:AbortSignal.timeout(4800)})
   item.http=res.status
   const wait=res.headers.get('retry-after')
   if(wait)item.retry=wait.slice(0,40)
   const obj=await res.json().catch(()=>null)
   if(obj?.error)item.error=obj.error.code
   if(wait||res.status===429||[-32017,-32005].includes(item.error))pause=Date.now()+Math.max(2000,Number(wait)*1000||Date.parse(wait)-Date.now()||0)
   if(res.ok&&obj?.id===id&&obj.result!=null&&!obj.error){item.ok=true;return obj.result}
  }catch(e){item.failure=e.name}finally{item.ms=Math.round(performance.now()-start)}
  return null
 }
 const entry={source,metrics};results.push(entry)
 const chain=await rpc('chain','eth_chainId')
 if(Number(chain)!==99901)return null
 entry.head=await rpc('tip','eth_getBlockByNumber','latest',false).then(x=>x?.number)
 return {rpc,entry}
}
async function main(){
 const clients=(await Promise.all(chain.map(read))).filter(x=>x?.entry.head)
 const common=hex(Math.min(...clients.map(x=>Number(x.entry.head))))
 await Promise.all(clients.map(async({rpc,entry:e})=>{
  const block=await rpc('common','eth_getBlockByNumber',common,false)
  e.hash=block?.hash;e.base=block?.baseFeePerGas
  e.finalized=(await rpc('final','eth_getBlockByNumber','finalized',false))?.number
  const code=await rpc('identity','eth_getCode',c.router,common)
  e.valid=!!code&&keccak256(code)===c.codeHash
  if(!e.valid)return
  e.current=await rpc('nonce','eth_call',nonce,common)
  e.history=await rpc('archive','eth_call',nonce,hex(32721547))
  for(const count of [1,150]){
   const v=await rpc('logs'+count,'eth_getLogs',{address:c.router,fromBlock:hex(Number(common)-count+1),toBlock:common})
   e['logs'+count]=v&&keccak256(Buffer.from(JSON.stringify(v.map(x=>[x.transactionHash,x.logIndex,x.data,x.topics]))))
  }
  e.sim=await rpc('simulate-approval-only','eth_call',approval,common)
  e.estimate=await rpc('estimate-approval','eth_estimateGas',approval)
  e.gasPrice=await rpc('price','eth_gasPrice')
  e.tip=await rpc('priority','eth_maxPriorityFeePerGas')
  e.priceHistory=(await rpc('history','eth_feeHistory','0x4','latest',[50]))?.baseFeePerGas
  e.stable=e.hash===(await rpc('anchor','eth_getBlockByNumber',common,false))?.hash
  const ms=e.metrics.filter(x=>x.ok).map(x=>x.ms).sort((a,b)=>a-b)
  e.p95=ms[Math.ceil(ms.length*.95)-1]
 }))
 const keys=['hash','current','history','logs1','logs150','sim']
 const quorum=keys.every(k=>{const vs=results.filter(x=>x.valid&&x.stable&&x[k]!=null).map(x=>x[k]);return vs.length>=2&&new Set(vs).size===1})
 console.log('CAPACITY',JSON.stringify({common,quorum,results}))
 require('fs').writeFileSync('capacity.json',JSON.stringify({at:new Date(),common,quorum,results},null,2))
 if(!quorum)process.exitCode=1
}
main()
