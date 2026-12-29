'use strict'
// The on-chain per-order cap and available liquidity are independent.
// Compare both RPCs against the exact public preview block, including its hash.
const E=require('../../vault/node_modules/ethers'),c=require('../live239/release.json'),assert=require('node:assert/strict')
const urls=[c.rpc[1],'https://elysium.drpc.org'],{projection}=require('../../vault/market234.cjs')
let id=0,step='pool'
async function both(method,params){
 assert(['eth_chainId','eth_getBlockByNumber','eth_call','eth_getCode'].includes(method))
 await new Promise(r=>setTimeout(r,350))
 return Promise.all(urls.map(async(url,i)=>{
  const n=++id,r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:n,method,params})})
  if(!r.ok){console.log('RPC_HTTP',i,method,r.status);throw Error()}
  const x=await r.json();assert(x.jsonrpc==='2.0'&&x.id===n&&!x.error&&x.result!=null);return x.result
 }))
}
async function pair(m,p){const [a,b]=await both(m,p);assert(typeof a==='string'&&a===b);return a}
async function inspect(){
 let row
 try{
  const r=await fetch('https://prommx-2312a-preview.julenosinger.workers.dev/api/v5/pool?network=mainnet',{redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'})
  assert(r.ok);const v=projection({key:'mainnet',chain:99901,wrapped:c.tokens[0],usdc:c.tokens[1]},await r.json())
  assert(Date.now()-v.stamp<15000&&v.address===c.amm&&v.state.mandate===c.mandate);row=v
 }catch{console.log('PREVIEW_POOL_UNVERIFIED')}
 step='chain';assert(BigInt(await pair('eth_chainId',[]))===99901n)
 const h=E.toQuantity(row?.height??Math.min(...(await both('eth_getBlockByNumber',['latest',false])).map(b=>Number(b.number))))
 async function header(){const [a,b]=await both('eth_getBlockByNumber',[h,false]);assert(a.number===h&&b.number===h&&a.hash===b.hash&&a.timestamp===b.timestamp&&E.isHexString(a.hash,32)&&BigInt(a.hash)>0n);return a}
 step='block';const b=await header();assert(Math.abs(Date.now()-Number(b.timestamp)*1000)<15000&&(!row||row.hash===b.hash))
 for(const [name,digest] of [['amm',c.expected.amm],['mandate',c.expected.mandate],['router',c.codeHash]]){step=name;assert(E.keccak256(await pair('eth_getCode',[c[name],h]))===digest)}
 async function read(sig,token,words=1,to=c.amm){
  step=sig;const data=E.id(sig).slice(0,10)+(token?E.zeroPadValue(token,32).slice(2):'')
  const out=await pair('eth_call',[{to,data},h]);assert(E.dataLength(out)===words*32)
  return Array.from({length:words},(_,i)=>BigInt(E.dataSlice(out,i*32,i*32+32)))
 }
 assert((await read('pool()',null,1,c.router))[0]===BigInt(c.amm)&&(await read('hedgeMandate()'))[0]===BigInt(c.mandate))
 const [max]=await read('maxSize()'),[exposure]=await read('economicExposure()'),[paused]=await read('paused()')
 assert(max===5000000000000000n&&max===BigInt(c.maxSize))
 const balances={};let matches=!!row&&row.cap===max&&row.paused===(paused===1n)
 for(const [i,token] of c.tokens.entries()){
  const [res,comm,hedge,fees]=await read('ledger(address)',token,4),[free]=await read('available(address)',token),[actual,tracked]=await read('reconcile(address)',token,2)
  assert(free===res-comm-hedge&&tracked===res+fees&&actual>=tracked&&(i||exposure===res))
  const v=i?row?.quote:row?.base;matches=matches&&v.available===free&&v.reserves===res&&v.committed===comm&&v.hedge===hedge&&v.fees===fees&&v.actual===actual&&v.tracked===tracked
  balances[i?'USDC':'WHYPE']=E.formatUnits(free,i?6:18)
 }
 step='reorg';assert((await header()).hash===b.hash)
 console.log('LIMIT_SNAPSHOT',JSON.stringify({height:Number(h),hash:b.hash,amm:c.amm,router:c.router,mandate:c.mandate,available:balances,maxWHYPE:E.formatEther(max),exposureWHYPE:E.formatEther(exposure),matches,paused:paused!==0n}))
 if(!matches||paused!==0n)process.exitCode=1
}
inspect().catch(()=>{console.log('LIMIT_CHECK_FAILED',step);process.exitCode=1})
