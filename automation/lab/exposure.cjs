'use strict'
// Public reads of the historical V5 only. Search for one bracketed crossing.
// A crossing of a reserve bound is not a reconstruction of past hedge positions.
const E=require('../../vault/node_modules/ethers')
const {setTimeout:wait}=require('node:timers/promises')
const c=require('../live239/release.json')
const p=require('../v5/runtime234.cjs').plans().mainnet
const cp=require('../v5/releases234.cjs').pinned(99901,p).finalized
const A=new E.Interface(['function economicExposure() view returns (uint256)',
 'function ledger(address) view returns (uint128,uint128,uint128,uint128)',
 'function maxResidual() view returns (uint128)','function position() view returns (int256)',
 'function lastObservation() view returns (uint256)','function target() view returns (uint128)',
 'function deposit(address,uint128)','event Capital(address indexed token,uint256 indexed revision,tuple(uint128 reserves,uint128 committed,uint128 hedge,uint128 fees) balances)',
 'event Transfer(address indexed sender,address indexed recipient,uint256 amount)'])
const tag=E.toQuantity,base=c.tokens[0],pool=c.amm,cap=BigInt(p.limits.maxResidual)
function insist(ok,k='MISMATCH'){if(!ok)throw Error(k)}
async function bracket(lo,hi,above){
 insist(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&hi>lo&&lo>=0)
 insist(!(await above(lo))&&await above(hi),'NO_BRACKET')
 while(hi-lo>1){
   const middle=Math.floor((hi+lo)/2)
   if(await above(middle))hi=middle
   else lo=middle
 }
 return hi
}
const endpoints=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org']
function source(url){
 const stat={reads:0,result:'BEGIN',method:'CHAIN'}
 async function send(method,params){
   insist(++stat.reads<=64,'READ_LIMIT')
   await wait(360)
   stat.method=method;stat.result='TRANSPORT'
   const r=await fetch(url,{method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000),
     headers:{'content-type':'application/json'},body:JSON.stringify({id:stat.reads,jsonrpc:'2.0',method,params})})
   stat.result='HTTP_'+r.status;insist(r.ok)
   const {data:q}=await require('./r0-public.cjs').bounded(r,8388608,AbortSignal.timeout(6000))
   stat.result=q.error?'RPC_'+(Number.isSafeInteger(q.error.code)?q.error.code:'ERROR'):'EMPTY'
   insist(q.jsonrpc==='2.0'&&q.id===stat.reads&&!q.error&&q.result!==null&&q.result!==undefined)
   stat.result='OK'
   return q.result
 }
 const block=n=>send('eth_getBlockByNumber',[n==='latest'||n==='finalized'?n:tag(n),false])
 async function read(n,k,args=[]){
   const to=['maxResidual','position','lastObservation'].includes(k)?c.mandate:pool
   const data=A.encodeFunctionData(k,args)
   const raw=await send('eth_call',[{to,data},tag(n)])
   const values=A.decodeFunctionResult(k,raw)
   insist(A.encodeFunctionResult(k,values)===raw.toLowerCase())
   return k==='ledger'?values:values[0]
 }
 const reserve=n=>read(n,'economicExposure')
 async function inspect(n){
   const b=await block(n)
   insist(+b.number===n&&E.isHexString(b.hash,32))
   for(const k of ['amm','mandate'])insist(E.keccak256(await send('eth_getCode',[c[k],tag(n)]))===c.expected[k],'BYTECODE')
   const [x,committed,hedge]=await read(n,'ledger',[base])
   const pos=await read(n,'position'),last=await read(n,'lastObservation')
   insist(await read(n,'maxResidual')===cap&&await read(n,'target')===BigInt(p.limits.target)&&
    await reserve(n)===x&&x>=committed+hedge,'LIMIT')
   return {hash:b.hash,x,pos,last,committed,hedge,time:BigInt(b.timestamp)}
 }
 return {stat,block,read,send,reserve,inspect}
}
async function run(){
 const sources=endpoints.map(source)
 const pair=async f=>{
   const rows=await Promise.allSettled(sources.map(f))
   for(const row of rows)if(row.status==='rejected')throw row.reason
   insist(require('node:util').isDeepStrictEqual(rows[0].value,rows[1].value),'DIVERGENCE')
   return rows[0].value
 }
 let stage='HEAD'
 try{
   insist(c.chain===99901&&p.amm===pool&&p.mandate===c.mandate&&p.tokens[0]===base)
   const heads=await Promise.all(sources.map(async x=>{
     insist(BigInt(await x.send('eth_chainId',[]))===99901n)
     return +(await x.block('latest')).number
   }))
   const top=Math.min(...heads)-2,a=sources[1]
   stage='PINNED_STATE'
   const s=await pair(x=>x.inspect(top))
   console.log('V5_STATE','CHAIN=99901','BLOCK='+top,'RESERVES_ABOVE_LIMIT='+(s.x>cap),
     'RESERVES_EQUAL_AVAILABLE='+(s.committed+s.hedge===0n),'SHORT_RECORDED='+(s.pos<0n),
     'OBSERVATION_WITHIN_15S='+(s.last<=s.time&&s.time-s.last<=15n))
   stage='ARCHIVE'
   const lo=(await a.reserve(32750801))<=cap?32750801:cp.height
   const h=await bracket(lo,top,async n=>await a.reserve(n)>cap)
   const before=await a.reserve(h-1),after=await a.reserve(h)
   insist(before<=cap&&after>cap,'NO_BRACKET')
   console.log('CROSSING','HEIGHT='+h,'ARCHIVE=1')
   stage='CAPITAL'
   const b=await a.block(h)
   const full=await a.send('eth_getBlockByNumber',[tag(h),true])
   const deposits=full.transactions.filter(tx=>tx.to&&E.getAddress(tx.to)===pool&&
      tx.input===A.encodeFunctionData('deposit',[base,after-before]))
   insist(deposits.length===1&&full.hash===b.hash,'AMBIGUOUS')
   const hash=deposits[0].hash
   stage='RECEIPT'
   await pair(async x=>{
      const header=await x.block(h),tx=await x.send('eth_getTransactionByHash',[hash]),r=await x.send('eth_getTransactionReceipt',[hash])
      insist(header.hash===b.hash&&header.transactions[+tx.transactionIndex]===hash&&tx.blockHash===b.hash&&
        r.blockHash===b.hash&&r.transactionHash===hash&&+r.status===1&&tx.hash===hash&&+tx.chainId===99901&&
        +tx.blockNumber===h&&+r.blockNumber===h&&+tx.transactionIndex===+r.transactionIndex,'DOMAIN')
      const hits=(addr,name)=>r.logs.filter(l=>E.getAddress(l.address)===addr&&l.topics[0]===A.getEvent(name).topicHash).map(l=>{
        insist(l.blockHash===b.hash&&l.transactionHash===hash&&!l.removed)
        return A.parseLog(l).args
      })
      const d=after-before
      const entries=hits(pool,'Capital').filter(l=>l.token===base),tokens=hits(base,'Transfer')
      insist(entries.length===1&&entries[0].balances.reserves===after&&tokens.length===1&&tokens[0].recipient===pool&&tokens[0].amount===d,'LEDGER')
      insist(E.getAddress(tx.to)===pool&&E.getAddress(tx.from)===p.roles.treasury&&tokens[0].sender===p.roles.treasury&&
        tx.input===A.encodeFunctionData('deposit',[base,d])&&BigInt(tx.value)===0n,'NOT_DIRECT_DEPOSIT')
      return [header.hash,entries[0].revision,d]
   })
   stage='RECHECK'
   await pair(async x=>{insist((await x.block(top)).hash===s.hash);return true})
   console.log('DEPOSIT_MATCH','BOTH_RECEIPTS=2','BRACKET=1','FINANCIAL_OPERATIONS=0')
 }catch(e){
   const safe=['BYTECODE','LIMIT','NO_BRACKET','AMBIGUOUS','DOMAIN','LEDGER','NOT_DIRECT_DEPOSIT','DIVERGENCE','READ_LIMIT']
   console.log('EXPOSURE_STOP',stage,safe.includes(e.message)?e.message:'UNVERIFIED')
   process.exitCode=1
 }finally{sources.forEach((x,i)=>console.log('RPC',i,x.stat.reads,x.stat.method,x.stat.result))}
}
if(require.main===module)run().catch(()=>{console.log('EXPOSURE_SETUP');process.exitCode=1})
// A fixed historical boundary. No discovery, transaction request or present-day
// risk parameters are substituted for a historical state read.
async function atBoundary(){
 const h=33139801
 const archive=[...endpoints,'https://rpc.elysium.kinetiq.xyz'].map(source)
 const valid=[]
 for(const x of archive){
   let stage='CHAIN'
   try{
     insist(+await x.send('eth_chainId',[])===99901)
     stage='FINALITY'
     const f=await x.block('finalized')
     insist(+f.number>=h)
     stage='HASH'
     const parent=await x.block(h-1),child=await x.block(h)
     insist(parent.hash===child.parentHash&&+parent.number===h-1&&+child.number===h&&E.isHexString(child.hash,32))
     stage='BEFORE'
     const a=await x.inspect(h-1)
     stage='AFTER'
     const b=await x.inspect(h)
     insist(a.hash===parent.hash&&b.hash===child.hash&&a.x<=cap&&b.x>cap&&a.pos===b.pos&&a.last===b.last)
     valid.push([a,b])
     console.log('AT_DEPOSIT','SOURCE='+archive.indexOf(x),'BEFORE_WITHIN=true AFTER_OVER=true SAME_RECORDED_HEDGE=true FINALIZED=true')
   }catch{
     console.log('ARCHIVE_STOP',archive.indexOf(x),stage,x.stat.method,x.stat.result)
   }
   if(valid.length>=2)break
 }
 const same=valid.length===2&&require('node:util').isDeepStrictEqual(valid[0],valid[1])
 console.log('HISTORICAL_LIMIT',h,'PROVIDERS='+valid.length,'MATCH='+same,'CURRENT_HEDGE_CREDIT=0')
 if(!same)process.exitCode=1
}
module.exports={bracket,atBoundary}
