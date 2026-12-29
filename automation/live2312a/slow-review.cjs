'use strict'
// Run only in build2312a's disposable patched tree. No network, deployed
// accounts, credentials or historical intents. Clock is real, I/O synthetic.
const a=require('node:assert/strict'),E=require('../../vault/node_modules/ethers')
const c=require('../live239/release.json'),RPC=require('../../vault/rpc2311c.cjs')
const {verify,erc,iface,predict}=require('../../vault/intent239.cjs')
const {selectGrant,validateOffer}=require('./policy.cjs')
const {quote}=require('../live239/execution-price.cjs')
async function sleep(n){
 const wall=Date.now()+n,end=performance.now()+n
 do{
  await new Promise(r=>setTimeout(r,Math.max(1,Math.ceil(end-performance.now()))))
 }while(Date.now()<wall||performance.now()<end)
}
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const seconds=()=>Math.floor(Date.now()/1000)
const hash='0x'+'cd'.repeat(32),anchor='0x'+'ab'.repeat(32)
Object.assign(c,{origin,gasCap:'1420000',gasPriceCap:'507000000'})
Object.assign(globalThis,{PROMMX_LIVE239:true,PROMMX_PARALLEL2311:true,location:{origin}})
const route=require('../../vault/intent-route239.cjs')
Object.defineProperty(navigator,'locks',{value:{request:async(k,o,fn)=>fn({})}})
globalThis.document={getElementById:()=>({open:true})}
async function run(buy,mode){
 const slow=mode==='slow'
 const w=E.Wallet.createRandom(),owner=w.address,trader=predict(c.router,c.implementation,owner)
 const logs=[],local=new Map(),journal=[],issued=[]
 let lastBlocked=0,initialFailures=0,cache,signs=0,posts=0,asks=0,digest,receipt,live,reads=0,atReview,walletAt
 const provider={request:async({method})=>{a(['eth_chainId','eth_accounts'].includes(method));return method==='eth_chainId'?99901:[owner]}}
 globalThis.localStorage={getItem:k=>local.get(k),setItem:(k,v)=>{local.set(k,v);journal.push(JSON.parse(v)[0].stage)}}
 const reader=()=>({send:async()=>99901,getBlockNumber:async()=>44,getCode:async()=>'0x',
  getBlock:async()=>({number:44,timestamp:seconds(),hash:anchor,transactions:[hash]}),
  getTransaction:async()=>({hash,blockHash:anchor,to:c.router,chainId:99901n,from:c.executor,data:'0x',value:0n,gasLimit:850000n}),
  getTransactionReceipt:async()=>receipt,destroy(){}})
 RPC.pair=()=>[reader(),reader()]
 RPC.snapshot=async()=>({block:44,timestamp:seconds(),paused:false,nonce:7n,marketNonce:8n,trader,
  allowance:10n**18n,balance:10n**18n,executorNative:10n**18n,
  adapter:'0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3'})
 function emit(abi,address,name,args){logs.push({address,...abi.encodeEventLog(abi.getEvent(name),args)})}
 function offer(){
  const changed=mode==='change'&&asks||mode==='signed-change'&&signs
  const poolChanged=mode==='pool-change'&&signs
  if(cache&&cache.until>Date.now()&&cache.changed===!!changed&&cache.poolChanged===!!poolChanged)return Response.json(cache.data)
  const at=Date.now(),until=at+12000
  const frame={at,until,hash:anchor,market:c.amm,chain:c.chain,plan:c.planHash,height:100+reads++,
   feed:{mark:'69000000',oracle:'69000000',depth:'1000000000000000000',funding:'0',time:String(seconds()),spread:'1',volatility:'1',slippage:'1'},
   state:{maxSize:c.maxSize,economicExposure:'0',target:'0',whype:'10000000000000000',usdc:'1000000'}}
  if(poolChanged)frame.feed.oracle=frame.feed.mark='69005000'
  const executorFees=[changed?'366000000000000':'365802500000000','40596']
  live={at,from:at,until,anchor,chain:c.chain,router:c.router,market:c.amm,policy:'PROMMX_2312A_SINGLE_LANE_1',side:buy,fee:executorFees[+buy],frame}
  issued.push(live)
  const data={renewal:mode==='original-window'||mode==='downgrade'&&signs?0:1,at,until,policy:'2312A',executorFees,chain:c.chain,router:c.router,frame}
  cache={changed:!!changed,poolChanged:!!poolChanged,data,until}
  return Response.json(data)
 }
 globalThis.fetch=async(url,opts)=>{
  if(url===origin+'/intent/fees'&&opts.method==='GET'){
   if(mode==='double-409'&&asks>0&&initialFailures<2){
    initialFailures++
    lastBlocked=Date.now()
    return Response.json({error:'THROTTLED'},{status:409,headers:{'Retry-After':initialFailures===2?'5':'1'}})
   }
   if(mode==='double-409'&&lastBlocked)a(Date.now()>=lastBlocked+5000)
   if(mode==='open-409'&&initialFailures===0){
    initialFailures++
    return Response.json({error:'THROTTLED'},{status:409,headers:{'Retry-After':'1'}})
   }
   return offer()
  }
  if(url===origin+'/intent'&&opts.method==='POST'){
   a.equal(++posts,1)
   const packet=JSON.parse(opts.body),i=packet.intent,now=Date.now()
   a.equal(verify(c,packet),digest)
   const grant=selectGrant([live],issued,i,now)
   a(grant&&validateOffer({...grant,accepted:now,digest},i,now))
   if(slow)a(grant.origin.until<now)
   if(mode==='uncertain')throw Error('local lost response')
   const q=quote(live.frame,buy,BigInt(i.size)),amount=buy?q.value:BigInt(i.size),out=buy?BigInt(i.size):q.value
   emit(erc,i.tokenIn,'Transfer',[owner,c.amm,amount])
   emit(erc,i.tokenIn,'Transfer',[owner,c.executor,BigInt(i.executorFee)])
   emit(erc,i.tokenOut,'Transfer',[c.amm,owner,out])
   emit(iface,c.router,'Settled',[digest,anchor,owner,trader,c.executor,7n,amount+BigInt(i.executorFee),out,q.fee,BigInt(i.executorFee)])
   receipt={hash,blockHash:anchor,blockNumber:44,index:0,gasUsed:680000n,gasPrice:500000000n,fee:340000000000000n,status:1,from:c.executor,logs}
   return Response.json({id:digest})
  }
  a.equal(url,origin+'/intent/'+digest)
  a.equal(opts.method,'GET')
  return Response.json({id:digest,chain:c.chain,router:c.router,...(mode==='uncertain'?{stage:'QUEUED'}:{hash})})
 }
 const ui={stage(){},finish(){},start(title,reuse){a.equal(reuse,true)},
  async ask(args){
   asks++
   a.equal(signs,0)
   a(asks<=(mode==='double-409'?3:2))
   if(asks===1&&slow){atReview=Date.now();await sleep(16000);a(Date.now()>=atReview+16000);console.log('LOCAL_REVIEW_MS',Date.now()-atReview)}
   if(asks===1&&mode==='original-window')await sleep(13000)
   if(mode==='double-409'&&asks===2){
    a.equal(args.label,'Refresh review')
    a.equal(args.data,null)
    a.equal(args.prepared,true)
    a.equal(initialFailures,2)
   }
   else if(asks===3&&mode==='double-409'){a.match(args.notice,/Updated terms/);a(args.data)}
   else if(asks===2&&mode==='original-window'){a.match(args.notice,/Updated terms/);a.equal(args.prepared,true)}
   else if(asks===2){a.equal(mode,'change');a.match(args.notice,/Updated terms/);a.match(args.rows['Executor fee · included'],/0.000366/)}
   return true
  },
  async handoff(wallet,{method,params}){
   a.equal(method,'eth_signTypedData_v4')
   a.equal(++signs,1)
   a.equal(asks,mode==='double-409'?3:mode==='change'||mode==='original-window'?2:1)
   const typed=JSON.parse(params[1])
   digest=E.TypedDataEncoder.hash(typed.domain,{SwapIntent:typed.types.SwapIntent},typed.message)
   walletAt=Date.now()
   if(mode==='downgrade')await sleep(13000)
   if(slow){await sleep(18000);a(Date.now()>=walletAt+18000);console.log('LOCAL_WALLET_MS',Date.now()-walletAt)}
   return w.signTypedData(typed.domain,{SwapIntent:typed.types.SwapIntent},typed.message)
  }}
 const latest=()=>{
  const t=Date.now(),price=69n*10n**18n,levels=[{price,size:10n**18n}]
  return {chain:c.chain,atomic:true,started:t,stamp:t,mark:price,oracle:price,freshInfo:true,market:{address:c.amm,paused:false,fee:10n},book:{time:t,bids:levels,asks:levels}}
 }
 route.detach(true)
 const start=Date.now()
 const call=route.route({owner,provider,valid:()=>true,ui,chain:c.chain,order:{buy,budget:buy?90000n:1000000000000000n},latest,view:latest(),notify(){},refresh:async()=>{}})
 if(mode==='signed-change'||mode==='pool-change'||mode==='downgrade'){
  await a.rejects(call,/Signed locally. Not sent/)
  a.equal(posts,0);a.equal(journal.length,0)
 }else{
  await call
  a.equal(posts,1)
  a.equal(journal.filter(x=>x==='AUTHORIZED').length,1)
  a.equal(journal.at(-1),mode==='uncertain'?'DELIVERY_UNCERTAIN':'FINALIZED')
 }
 a.equal(signs,1)
 if(mode==='open-409')a.equal(initialFailures,1)
 console.log('LOCAL_FIXTURE',buy?'BUY':'SELL',mode,Date.now()-start,'ms',asks,'reviews',signs,'local signatures',posts,'mock deliveries',journal.at(-1)||'NOT_SENT')
}
;(async()=>{
 for(const mode of ['open-409','double-409','change','signed-change','pool-change','uncertain','original-window','downgrade','slow'])await run(false,mode)
 await run(true,'slow')
 const M=require('../../vault/modal2312a.cjs')
 const old=Object.getOwnPropertyDescriptor(globalThis,'performance')
 let now=performance.now()
 try{
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})
  for(const [code,category,transient] of [['NO_MARKET','market-absent',false],['NO_MARKET','paused',false],['UNAVAILABLE','transport',true],['NO_MARKET','candles',true]]){
   now+=60000
   route.detach(true)
   let calls=0
   globalThis.fetch=async(_,o)=>{
    a.equal(o.method,'GET')
    calls++
    return Response.json({error:code},{status:409,headers:{'Retry-After':'15','X-Quote-Class':category}})
   }
   const matches=e=>e.message==='QUOTE_'+code&&e.category===category&&M.transient(e)===transient
   await a.rejects(route.pricing(c),matches)
   now+=1000
   await a.rejects(route.pricing(c),e=>matches(e)&&e.retryMs>=14000&&e.retryMs<14500)
   a.equal(calls,1)
  }
 }finally{Object.defineProperty(globalThis,'performance',old)}
 console.log('COOLDOWN_CLASSES_2312A PASS')
})().catch(e=>{console.error('FIXTURE_FAILED',e.code||String(e.message).replace(/0x[a-f0-9]+/ig,'[redacted]').slice(0,90),e.stack.split('\n').filter(x=>x.includes('.cjs:')).slice(0,5));process.exitCode=1})
