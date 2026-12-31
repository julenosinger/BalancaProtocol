'use strict'
// One explicit, read-only, paired run. Requests are serialized per endpoint.
// Discovery fetches public blocks containing our executor. Never export, persist
// or use unrelated transactions. No user-supplied addresses or search targets.
// Outputs are stage/role counts only. No hashes of live balances or prices.
const E=require('../../vault/node_modules/ethers')
const {setTimeout:sleep}=require('node:timers/promises')
const {reference,price,auditRow}=require('./read02.cjs')
const c=require('../live239/release.json'),net=require('../live239/network.cjs')
const {erc}=require('../../vault/intent239.cjs')
const {records}=reference()
const authorized=new Set(records.map(r=>r.hash))
const origins=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org']
const check=(ok,k='INVALID')=>{if(!ok)throw Error(k)}
const qty=n=>E.toQuantity(n)
const allow=['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber',
 'eth_blockNumber','eth_getCode','eth_getStorageAt','eth_call','eth_getBalance','eth_getTransactionCount','eth_gasPrice']
function client(url){
 const hashes=new Set(authorized)
 let seq=0,tail=Promise.resolve(),last=0,record={stage:'CHAIN',reads:0,checked:0,state:'START'}
 const send=(method,params)=>{
  const p=tail.then(async()=>{
   check(allow.includes(method))
   if(['eth_getTransactionReceipt','eth_getTransactionByHash'].includes(method))check(hashes.has(params[0]))
   if(method==='eth_call')check(/^0x(?:5c60da1b|70a08231[0-9a-f]{64})$/i.test(params[0].data))
   await sleep(Math.max(0,last+300-Date.now()))
   last=Date.now()
   record.reads++;record.state='TRANSPORT'
   const id=++seq
   const res=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),
    headers:{'content-type':'application/json'},body:JSON.stringify({method,params,id,jsonrpc:'2.0'})})
   record.state='HTTP_'+res.status;check(res.ok)
   record.state='ENVELOPE'
   const j=await res.json()
   check(j.id===id&&j.jsonrpc==='2.0')
   record.state=j.error?'RPC_ERROR':'EMPTY'
   check(!j.error&&j.result!=null);record.state='READ'
   if(method==='eth_getBlockByNumber'&&params[1]===true){
     for(const t of j.result.transactions)if(t.from&&E.getAddress(t.from)===c.executor)hashes.add(t.hash)
   }
   return j.result
  })
  tail=p
  return p
 }
 const block=async n=>{
  const b=await send('eth_getBlockByNumber',[typeof n==='number'?qty(n):n,false])
  return {...b,number:Number(b.number),timestamp:Number(b.timestamp),baseFeePerGas:BigInt(b.baseFeePerGas)}
 }
 const rpc={send,getBlock:block,getBlockNumber:async()=>Number(await send('eth_blockNumber',[])),
  getCode:(a,n)=>send('eth_getCode',[a,qty(n)]),
  getStorage:(a,k,n)=>send('eth_getStorageAt',[a,k,qty(n)]),
  call:({to,data,blockTag})=>send('eth_call',[{to,data},qty(blockTag)])}
 const seen=new Set()
 async function evidence(){
   check(BigInt(await send('eth_chainId',[]))===99901n)
   const final=await block('finalized')
   check(final.number>=records.at(-1).block,'FINALITY')
   const authenticated=[]
   for(const row of records){
    record.stage='RECEIPT'
    const receipt=await send('eth_getTransactionReceipt',[row.hash])
    const tx=await send('eth_getTransactionByHash',[row.hash])
    const b=await block(row.block)
    record.stage='EVENTS'
    authenticated.push(auditRow(row,tx,receipt,b,seen))
    record.checked++
   }
   check(seen.size===30,'ID_COUNT')
   record.state='ARCHIVE_OK'
   return JSON.stringify(authenticated)
 }
 async function state(b){
   const token=async to=>{
     const s=await rpc.call({to,data:erc.encodeFunctionData('balanceOf',[c.executor]),blockTag:b.number})
     check(E.isHexString(s,32))
     return BigInt(s).toString()
   }
   const nonce=async label=>BigInt(await send('eth_getTransactionCount',[c.executor,label])).toString()
   const balance={native:BigInt(await send('eth_getBalance',[c.executor,qty(b.number)])).toString(),
     whype:await token(c.tokens[0]),usdc:await token(c.tokens[1]),nonce:await nonce(qty(b.number))}
   const pending=await nonce('pending')
   check(await nonce('latest')===pending&&pending===balance.nonce,'NONCE')
   return {balance,pending}
 }
 const nonce=async h=>Number(BigInt(await send('eth_getTransactionCount',[c.executor,typeof h==='number'?qty(h):h])))
 return {send,block,nonce,seen,record,rpc,evidence,state,drain:()=>tail.catch(()=>{})}
}
async function run(){
 const src=origins.map(client),rpcs=src.map(x=>x.rpc)
 let stage='HISTORY',ok=false
 try{
   let extended=null
   const pair=await Promise.allSettled(src.map(x=>x.evidence()))
   check(pair.every(x=>x.status==='fulfilled')&&pair[0].value===pair[1].value,'ARCHIVE')
   console.log('EVENTS_02 FINALIZED=12 SETTLED=10 UNWRAP=2 SOURCES=2')
   if(process.argv[2]==='continuation'){
    stage='CONTINUATION'
    extended=await require('./continuity02.cjs').continuation(src,records.length)
    const total=records.concat(extended).filter(r=>r.kind==='settle').length
    check(src.every(x=>x.seen.size===3*total),'ID_COUNT')
    console.log('UNIQUE_02',total,'SETTLEMENTS_PER_SOURCE')
   }
   const mark=k=>{stage=k;for(const s of src)s.record.stage=k}
   mark('HEAD')
   const b=await net.head(rpcs)
   mark('CODE_AND_PROXY')
   await net.pinCode(rpcs,b)
   mark('BALANCES_NONCES')
   const funds=await net.paired(src,x=>x.state(b))
   mark('FEES')
   const prices=await Promise.all(rpcs.map(async r=>BigInt(await r.send('eth_gasPrice',[]))))
   mark('ANCHOR')
   await net.paired(rpcs,async r=>{
     const z=await r.getBlock(b.number)
     check(z.hash===b.hash&&z.timestamp===b.time&&z.baseFeePerGas===b.base,'ANCHOR')
     return z.hash
   })
   mark('RECONCILE')
   const result=price({...funds,block:b,prices,providers:['PUBLICNODE','DRPC'],now:Date.now()},extended)
   check(!result.executable&&!result.maySign&&result.writes===0&&result.certified===0)
   mark('READ_ONLY_MATCH');ok=true
 }catch(e){
   const safe=['NONCE','UNRECONCILED','STATE_CHANGED','STALE_BLOCK','GAS_PRICE','PROJECTION','RELEASE','PRIOR_DEFICIT',
    'ARCHIVE','NO_NATIVE_COVERAGE','BATCH_DEFICIT','FEE_CAP','ANCHOR','INVALID','UNWRAP_EVENT','FRESHNESS','DUPLICATE','ORDER','ID_COUNT','ARCHIVE_BASE','REVIEW_RANGE','UNCLASSIFIED','NON_MONOTONIC','CONTINUITY']
   console.log('STOP',stage,safe.includes(e?.message)?e.message:'UNVERIFIED')
 }finally{
   await Promise.all(src.map(s=>s.drain()))
   src.forEach((s,i)=>console.log('SOURCE',i,s.record.reads,s.record.checked,s.record.stage,s.record.state))
   console.log('PATH_02',stage,'ORIGINAL_HANDLER=false EXECUTABLE=false CERTIFIED=0')
   if(!ok)process.exitCode=1
 }
}
if(require.main===module)run().catch(()=>{console.log('STOP_02');process.exitCode=1})
