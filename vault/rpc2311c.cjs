'use strict'
// Mainnet C only. Two fixed lanes, no wallet/transaction transport. All
// replies must be bound to the same request. Never retry EVM failures.
const E=require('ethers')
const {check,iface}=require('./intent239.cjs')
const release=require('../automation/live239/release.json')
const [PUBLIC,KINETIQ]=release.rpc,ARCHIVE='https://elysium.drpc.org'
const labels=new Map([[PUBLIC,'PublicNode'],[KINETIQ,'Kinetiq'],[ARCHIVE,'dRPC']])
const methods=new Set(['eth_chainId','eth_getCode','eth_getBlockByNumber','eth_getBlockByHash','eth_blockNumber',
 'eth_getBalance','eth_call','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getLogs',
 'eth_feeHistory','eth_maxPriorityFeePerGas','eth_gasPrice','eth_estimateGas'])
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function fault(reason,url){return Object.assign(Error('RPC_'+reason),{source:labels.get(url)})}
function classify(http,e){
 const message=String(e?.message||'')
 if(e?.code===3||/revert|invalid opcode|out of gas/i.test(message)||/^0x[a-f0-9]+$/i.test(e?.data))return 'REVERT'
 if(http===429||e?.code===-32005||/rate limit|too many requests/i.test(message))return 'THROTTLED'
 if(/archive requests require|historical state .*not available|missing trie node|state is not available/i.test(message))return 'ARCHIVE'
 if(/header not found|block not found|unknown block|block .*not available/i.test(message))return 'LAG'
 if([408,502,503,504].includes(http))return 'UNAVAILABLE'
 return 'RESPONSE'
}
async function raw(url,q){
 check(labels.has(url)&&!Array.isArray(q)&&methods.has(q.method)&&Number.isSafeInteger(q.id),'RPC_SCOPE')
 let r
 try{
  r=await fetch(url,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(q),signal:AbortSignal.timeout(5500)})
 }catch{throw fault('UNAVAILABLE',url)}
 const row=await r.json().catch(()=>null)
 if(!r.ok)throw Object.assign(fault(classify(r.status,row?.error),url),{retry:r.headers?.get('retry-after')})
 if(!row||row.jsonrpc!=='2.0'||row.id!==q.id||Array.isArray(row)||('result' in row)===('error' in row))throw fault('RESPONSE',url)
 if('error' in row)throw fault(classify(r.status,row.error),url)
 if(q.method==='eth_chainId'&&row.result!==E.toQuantity(release.chain))throw fault('CHAIN',url)
 if(q.method==='eth_call'&&q.params[0]?.data?.slice(0,10)==='0x7ecebe00'&&!/^0x[0-9a-f]{64}$/i.test(row.result))throw fault('NONCE',url)
 if(row.result==null&&!['eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber','eth_getBlockByHash'].includes(q.method))throw fault('EMPTY',url)
 return row
}

// Keep Kinetiq below the burst that triggered -32017 on the original 12-way
// Promise.all. Each tab shares a queue and cooldown per origin.
const lanes=new Map()
function lane(url){
 if(!lanes.has(url))lanes.set(url,{active:0,waiting:[],until:0,next:0})
 return lanes.get(url)
}
function schedule(url,run){
 const l=lane(url),max=url===KINETIQ?1:4
 if(l.until>Date.now())return Promise.reject(fault('THROTTLED',url))
 return new Promise((resolve,reject)=>{
  function pump(){
   if(l.active>=max||!l.waiting.length)return
   const item=l.waiting.shift()
   l.active++
   item().finally(()=>{l.active--;pump()})
  }
  l.waiting.push(async()=>{
   try{
    if(l.next>Date.now())await delay(l.next-Date.now())
    if(l.until>Date.now())throw fault('THROTTLED',url)
    l.next=Date.now()+(url===KINETIQ?185:0)
    resolve(await run())
   }catch(e){reject(e)}
  })
  pump()
 })
}
async function request(url,q){
 for(let i=0;i<2;i++){
  try{return await schedule(url,async()=>{
   try{return await raw(url,q)}
   catch(e){
    if(e.message==='RPC_THROTTLED'){
     const retry=e.retry&&(/^\d+$/.test(e.retry)?Number(e.retry)*1000:Date.parse(e.retry)-Date.now())
     const l=lane(url)
     l.until=Math.max(l.until,Date.now()+Math.max(2500,retry||0))
    }
    throw e
   }
  })}catch(e){
   if(i||!['RPC_LAG','RPC_UNAVAILABLE'].includes(e.message))throw e
   await delay(200+Math.floor(Math.random()*120))
  }
 }
}
class Reader extends E.JsonRpcProvider{
 constructor(url,c){
  check(labels.has(url)&&c.chain===99901&&c.router===release.router,'RPC_SCOPE')
  super(url,c.chain,{cacheTimeout:-1,batchMaxCount:1,staticNetwork:true})
  this.source=url
 }
 async _send(q){
  check(!this.destroyed,'RPC_CLOSED')
  return [await request(this.source,q)]
 }
}
function pair(c,archive=false){
 return [new Reader(ARCHIVE,c),new Reader(archive?KINETIQ:PUBLIC,c)]
}
function distinct(providers){
 check(providers.length===2&&providers[0]!==providers[1]&&providers[0].source!==providers[1].source&&
  providers.every(p=>labels.has(p.source)),'RPC_INDEPENDENCE')
}
async function together(providers,fn){
 distinct(providers)
 const results=await Promise.allSettled(providers.map(fn))
 const failed=results.filter(r=>r.status==='rejected')
 if(failed.length)throw (failed.find(r=>!/^RPC_(LAG|THROTTLED|UNAVAILABLE|ARCHIVE)$/.test(r.reason?.message))||failed[0]).reason
 return results.map(x=>x.value)
}
async function anchor(providers,c){
 const heads=await together(providers,async p=>{
  const [chain,h]=await Promise.all([p.send('eth_chainId',[]),p.getBlock('latest')])
  check(Number(chain)===c.chain&&h?.number>0&&E.isHexString(h.hash,32)&&h.hash!==E.ZeroHash,'RPC_CHAIN')
  check(Math.abs(Date.now()-h.timestamp*1000)<15000,'STALE_BLOCK')
  return h
 })
 const [lo,hi]=heads.sort((a,b)=>a.number-b.number)
 check(hi.number-lo.number<=8,'RPC_LAG')
 const common=await together(providers,p=>p.getBlock(lo.number))
 check(common.every(h=>h?.number===lo.number&&h.hash===lo.hash&&h.timestamp===lo.timestamp)&&
  (lo.number!==hi.number||lo.hash===hi.hash),'RPC_DIVERGENCE')
 return lo
}
async function snapshot(ctx,buy,statusAt){
 const {providers,c,owner}=ctx
 let block,rows
 try{
  block=await anchor(providers,c)
  rows=await together(providers,p=>statusAt(p,c,owner,buy,block))
 }catch(e){
  // Only an absent PublicNode response can be replaced. Never use a
  // third vote to mask conflicting state, a bad nonce or an EVM revert.
  if(e.source!=='PublicNode'||!['RPC_LAG','RPC_ARCHIVE','RPC_UNAVAILABLE'].includes(e.message)||
     providers[0].source!==ARCHIVE||providers[1].source!==PUBLIC)throw e
  const other=new Reader(KINETIQ,c),backup=[providers[0],other]
  try{
   if(block){
    const refs=await together(backup,p=>p.getBlock(block.number))
    check(refs.every(h=>h?.hash===block.hash),'RPC_DIVERGENCE')
   }else block=await anchor(backup,c)
   rows=await together(backup,p=>statusAt(p,c,owner,buy,block))
  }finally{other.destroy()}
 }
 const [a,b]=rows
 const keys=['nonce','marketNonce','balance','allowance','gas','trader','paused','block','anchor','timestamp']
 check(['nonce','marketNonce'].every(k=>typeof a[k]==='bigint'&&a[k]>=0n),'RPC_NONCE')
 check(keys.every(k=>a[k]===b[k])&&a.anchor===block.hash&&a.block===block.number,'RPC_DIVERGENCE')
 check(Math.abs(Date.now()-block.timestamp*1000)<15000,'STALE_BLOCK')
 return a
}
async function simulate(ctx,tx){
 const h=await anchor(ctx.providers,ctx.c)
 const [a,b]=await together(ctx.providers,async p=>{
  const result=await p.call({...tx,blockTag:h.number})
  check((await p.getBlock(h.number))?.hash===h.hash,'RPC_REORG')
  return result
 })
 check(a===b,'RPC_DIVERGENCE')
 return a
}
function matches(state,intent){
 check(state.nonce===BigInt(intent.nonce)&&state.marketNonce===BigInt(intent.marketNonce),'NONCE_CHANGED')
 check(state.allowance>=BigInt(intent.maxIn)&&state.balance>=BigInt(intent.maxIn),'FUNDING')
}
async function cancelState(ctx,i){
 const h=await anchor(ctx.providers,ctx.c)
 const [a,b]=await together(ctx.providers,async p=>{
  const [code,nonce,gas]=await Promise.all([p.getCode(ctx.c.router,h.number),
   new E.Contract(ctx.c.router,iface,p).nonces(ctx.owner,{blockTag:h.number}),p.getBalance(ctx.owner,h.number)])
  check(E.keccak256(code)===ctx.c.codeHash&&nonce===BigInt(i.nonce),'ACCOUNT_OR_NONCE')
  check((await p.getBlock(h.number))?.hash===h.hash,'RPC_REORG')
  return gas
 })
 check(a===b,'RPC_DIVERGENCE')
 return a
}
// The archival state pair is not the log pair. dRPC accepts up to 100
// blocks. For wider windows PublicNode serves indexed logs and headers,
// while only Kinetiq and dRPC serve historical contract state.
async function eventWindow(rpc,c,ref,start,filters){
 check(Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(ref.number)&&
  ref.number>=start&&ref.number-start<1000&&filters.length>=1&&filters.length<=2,'RPC_RANGE')
 const separate=rpc.source===ARCHIVE&&ref.number-start>=100
 const reader=separate?new Reader(PUBLIC,c):rpc
 try{
  if(separate){
   const [id,b]=await Promise.all([reader.send('eth_chainId',[]),reader.getBlock(ref.number)])
   check(Number(id)===c.chain&&b?.hash===ref.hash,'RPC_DIVERGENCE')
  }
  const result=await Promise.all(filters.map(filter=>reader.getLogs({...filter,fromBlock:start,toBlock:ref.number})))
  if(separate)check((await reader.getBlock(ref.number))?.hash===ref.hash,'RPC_REORG')
  for(const entries of result)check(entries.every(l=>l.blockNumber>=start&&l.blockNumber<=ref.number&&!l.removed),'RPC_LOG')
  return result
 }finally{if(separate)reader.destroy()}
}
async function archive(ctx,row,scan){
 const providers=pair(ctx.c,true)
 try{return await scan({...ctx,providers},row)}
 finally{providers.forEach(p=>p.destroy())}
}
function message(e,pt){
 const t=(a,b)=>pt?b:a
 const src=[...labels.values()].includes(e?.source)?e.source+' · ':''
 if(['RPC_DIVERGENCE','DISAGREEMENT','RPC_REORG','REORG','NONCE_CHANGED','ACCOUNT_OR_NONCE','RELEASE','RPC_CHAIN'].includes(e?.message))
  return src+t('State changed or providers disagree. Review blocked. Check Activity.','Estado alterado ou provedores divergentes. Revisão bloqueada. Confira a Atividade.')
 if(/^RPC_|^GAS_RPC|^STALE_BLOCK/.test(e?.message)||['CALL_EXCEPTION','SERVER_ERROR','BAD_DATA'].includes(e?.code))
  return src+t('Review could not verify contract state. Check Activity before trying again.','A revisão não conseguiu verificar o contrato. Confira a Atividade antes de tentar novamente.')
 if(e?.message==='MARKET_STALE')return t('Review paused. Refresh the market depth and check the order.','Revisão pausada. Atualize a profundidade de mercado e confira a ordem.')
 if(/^QUOTE_(THROTTLED|BUSY|UNAVAILABLE|STALE)$/.test(e?.message))
  return t('Waiting for fresh executor fees. Review again when ready.','Aguardando nova tarifa do executor. Revise novamente quando disponível.')
 return null
}
module.exports={eventWindow,Reader,pair,snapshot,archive,anchor,cancelState,simulate,matches,message,request,classify}
