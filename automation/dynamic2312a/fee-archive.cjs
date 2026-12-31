'use strict'
// The eight already-finalized Testnet transactions only. No discovery,
// allowance, order, gas-estimation, submission or signer interface.
const fs=require('node:fs'),{isDeepStrictEqual:same}=require('node:util')
const {receiptURL}=require('../../worker/explorer234.cjs')
const {decode,assessReceipt,reconcileFees}=require('../v5/treasury23.cjs')
const Fees=require('../v5/fees233a.cjs')
const {verifyDebit,evidenceMatches}=require('../v5/fee-proof.cjs')
const {check,header,hash,quantity}=require('../v5/finality.cjs')
const plan=decode(fs.readFileSync(require.resolve('../v5/manifest23.json'),'utf8'))
const archive=require('../v5/releases234.cjs').pinned(99801,plan)
const checkpointURL='https://prommx-237-preview.julenosinger.workers.dev/api/activation?network=testnet'
const tag=n=>'0x'+n.toString(16)
const block=n=>['eth_getBlockByNumber',[tag(n),false]]
const allowed=new Set(['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber',
 'eth_getBalance','eth_getTransactionCount'])
const methodError=r=>[429,-32017,-32005].includes(r?.error?.code)||
 /rate limit|too many requests|throttl/i.test(String(r?.error?.message))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))

// A busy node, lost response or Retry-After stops this entire bounded run.
// Do not rotate providers. The two independent observations are different:
// Kinetiq supplies transaction and state, Alchemy attests finalized height.
async function json(r){
 if(r.headers.has('retry-after')||r.status===429){
  await r.body?.cancel()
  throw Error('THROTTLED')
 }
 if(r.redirected||r.status!==200){
  await r.body?.cancel()
  throw Error('HTTP_'+r.status)
 }
 const decoder=new TextDecoder('utf-8',{fatal:true})
 let bytes=0,text=''
 for await(const part of r.body){
  bytes+=part.byteLength
  check(bytes<=2097152,'BODY_SIZE')
  text+=decoder.decode(part,{stream:true})
 }
 return JSON.parse(text+decoder.decode())
}
async function explorer(i,send){
 check(Number.isInteger(i)&&i>=0&&i<8,'INDEX')
 const row=archive.history[i]
 // Use the reviewed API origin directly. No redirects and no arbitrary URL.
 const r=await send(receiptURL('testnet',row.tx),{credentials:'omit',redirect:'manual',
  headers:{accept:'application/json'},signal:AbortSignal.timeout(8500)})
 if([404,502,503,504].includes(r.status)&&!r.redirected&&!r.headers.has('retry-after')){
  await r.body?.cancel()
  return {kind:'UNAVAILABLE',status:r.status}
 }
 const x=await json(r)
 check(!methodError(x),'THROTTLED')
 check(!x?.error,'EXPLORER_ERROR')
 const v=x?.result,k={hash:row.tx,block:row.hash,height:row.height,index:row.idx,used:BigInt(row.bill.used)}
 check(evidenceMatches(v,k)&&Fees.uint(v.effectiveGasPrice)===BigInt(row.bill.effectiveWei),'EXPLORER_CONFLICT')
 return {kind:'MATCH',status:200}
}
function checkpoint(doc){
 const c=doc?.authenticatedCheckpoint
 check(doc?.key==='testnet'&&doc.chain===99801&&doc.writes===0&&doc.maySign===false&&c?.chain===99801&&
  c.source==='Alchemy'&&c.scope==='HISTORICAL_ONLY'&&c.maySign===false&&c.writes===0,'CHECKPOINT')
 const h=header(c.block),f=header(c.finalized)
 check(+f.number>=archive.finalized.height&&+h.number>=+f.number&&+h.timestamp>=+f.timestamp&&
  (h.number!==f.number||h.hash===f.hash),'CHECKPOINT')
 return c
}
function batch(rows,asks){
 check(Array.isArray(rows)&&rows.length===asks.length&&new Set(rows.map(x=>x?.id)).size===rows.length,'BATCH')
 return asks.map(q=>{
  const r=rows.find(v=>v?.id===q.id)
  check(!methodError(r),'THROTTLED')
  check(r?.jsonrpc==='2.0'&&!Object.hasOwn(r,'error')&&r.result!=null,'RPC')
  return r.result
 })
}
function rpc(send){
 let serial=0,next=0
 return async queries=>{
  check(queries.length>=1&&queries.length<=8&&serial+queries.length<=110,'CAPACITY')
  const asks=queries.map(([method,params])=>{
   check(allowed.has(method),'METHOD')
   return {method,params,id:++serial,jsonrpc:'2.0'}
  })
  if(Date.now()<next)await sleep(next-Date.now())
  const r=await send('https://testnet-rpc.elysium.kinetiq.xyz',{method:'POST',credentials:'omit',redirect:'manual',
   headers:{'content-type':'application/json'},body:JSON.stringify(asks),signal:AbortSignal.timeout(10000)})
  const out=batch(await json(r),asks)
  next=Date.now()+1550
  return out
 }
}
async function prove(i,read,anchor){
 const row=archive.history[i],tx=row.tx
 const [r,t,b]=await read([['eth_getTransactionReceipt',[tx]],['eth_getTransactionByHash',[tx]],block(row.height)])
 const bill=assessReceipt(plan,i,tx,r,t)
 check(same(row.bill,bill)&&r.blockHash===row.hash&&quantity(r.blockNumber)===row.height&&
  quantity(r.transactionIndex)===row.idx&&header(b).hash===row.hash&&quantity(b.number)===row.height&&
  b.transactions[row.idx]===tx&&hash(b.parentHash),'INCLUSION')
 const fields=Fees.evidence(i,r,t),base=Fees.uint(b.baseFeePerGas)
 check(fields.kind===2n&&Fees.binds(plan,i,tx,fields,fields.sig)&&
  Fees.effective1559(base,fields.max,fields.tip)===fields.price,'ENVELOPE')
 const paid=fields.price*fields.used
 const key={chain:99801,hash:tx,block:row.hash,height:row.height,index:row.idx,base,
  used:fields.used,nonce:BigInt(row.nonce),treasury:plan.roles.treasury,paid}
 // Canonical parent and inclusion, one nonce only, exact Treasury debit.
 const debit=await verifyDebit(key,read,async()=>anchor)
 check(debit===paid&&String(debit)===row.bill.feeWei,'DEBIT')
 return {bill}
}
async function verify(send){
 const read=rpc(send)
 const anchor=checkpoint(await json(await send(checkpointURL,{credentials:'omit',redirect:'manual',
  signal:AbortSignal.timeout(10000)})))
 const seal=async()=>{
  const [id,final,current]=await read([['eth_chainId',[]],block(archive.finalized.height),block(+anchor.finalized.number)])
  check(quantity(id)===99801&&quantity(header(final).number)===archive.finalized.height&&final.hash===archive.finalized.hash&&
   header(current).number===anchor.finalized.number&&current.hash===anchor.finalized.hash&&
   current.timestamp===anchor.finalized.timestamp,'FINALIZED')
 }
 await seal()
 // A prior diagnostic found an explicit explorer refusal. The public
 // verifier makes no requests there, including through the preview proxy.
 const verified=[]
 for(let i=0;i<8;i++){
  verified.push(await prove(i,read,anchor))
 }
 await seal()
 const {rows,...gas}=reconcileFees(plan,verified)
 check(same(gas,archive.gas)&&rows.length===8,'BILL_TOTAL')
 console.log('FEE_ARCHIVE ENVELOPES=8 DEBITS=8 ALCHEMY=1 EXPLORER=0 SENDS=0 CERTIFIED=0')
}
if(require.main===module)verify(fetch).catch(e=>{
 const code=/^(?:[A-Z][A-Z0-9_]{1,32})$/.test(e.message)?e.message:e.name==='TimeoutError'?'TIMEOUT':'RUNTIME'
 console.log('FEE_ARCHIVE STOP='+code)
 process.exitCode=1
})
module.exports={batch,checkpoint,explorer}
