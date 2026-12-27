'use strict'
// Browser-only direct route. The release, never a proof response, owns the
// recipient, token pair, deployment pins, proof domain and RPC transports.
const E=require('ethers'),M=require('./lp2311-model.cjs'),L=require('./operation-log.cjs')
const G=require('./gas2311.cjs'),{abi,prices}=require('./direct-abi2311a.cjs')
const {C,V,check,encode}=M
const hash=L.validHash, coder=E.AbiCoder.defaultAbiCoder()
const same=(x,y)=>typeof x==='string'&&typeof y==='string'&&x.toLowerCase()===y.toLowerCase()
const ceil=(a,b)=>(a+b-1n)/b
const abs=x=>x<0n?-x:x
const act=['prime','reconcileAtomic','swapAtomic']
function active(){
 return M.enabled()&&C.proofPath==='/api/public-pool/proofs'&&hash(C.manifestHash)&&hash(C.marketId)&&
  E.isAddress(C.independentAccount)&&E.isAddress(C.review)&&E.isAddress(C.inert)&&hash(C.hashes.review)&&hash(C.hashes.inert)
}
function terms(c,s,operation,buy,size,limit){
 check(act.includes(operation)&&s.account&&c.chain===99901&&s.currentRoles===true&&!s.paused,'MARKET')
 const trade=operation==='swapAtomic',opening=operation==='prime'
 check(opening?s.supply===0n&&s.bootstrapPrice===0n:s.supply>0n,'POOL_STATE')
 if(trade){
  check(typeof buy==='boolean'&&size>0n&&size<=5000000000000000n&&limit>0n&&limit<(1n<<128n),'LIMIT')
  check(s.wallet[buy?1:0]>=(buy?limit:size),'BALANCE')
  check(buy?s.free[0]>=size:s.b+size<=50000000000000000n,'INVENTORY')
 }else check(!buy&&size===0n&&limit===0n,'SCOPE')
 return Object.freeze({chain:99901,manifestHash:c.manifestHash,pool:c.pool,operation,
  trader:opening?c.controller:s.account,payer:s.account,buy,size:String(size),maxIn:String(buy?limit:size),
  minOut:String(buy?size:limit),version:String(s.version)})
}
// Mirror the newly attested market in AtomicCore.quote. No previous book is
// carried across an observation. Two full contract simulations are mandatory.
function economics(s,o,m){
 const f=m.feed,n=o.size,d=f.depth
 const exposure=s.b+(o.buy?-n:n)-40000000000000000n
 const skew=abs(exposure)*50n/5000000000000000n
 const penalize=o.buy?exposure<0n:exposure>0n
 check(n>0n&&d>=n&&f.oracle>0n&&f.mark>0n&&m.price>0n&&abs(f.oracle-m.price)*100n<=m.price&&
  abs(f.mark-f.oracle)*100n<=f.oracle,'DEPTH')
 const edge=ceil(f.spread,2n)+f.volatility+f.slippage+abs(f.funding)+ceil(n*30n,d)+4n+(penalize?(skew>100n?100n:skew):0n)
 check(edge<=500n,'EDGE')
 const mid=(f.oracle+f.mark)/2n
 const price=o.buy?ceil(mid*(10000n+edge),10000n):mid*(10000n-edge)/10000n
 const value=o.buy?ceil(n*price,10n**18n):n*price/10n**18n
 const fee=ceil(value*10n,10000n),input=o.buy?value+fee:n,output=o.buy?n:value-fee
 check(value>1n&&input<=o.maxIn&&output>=o.minOut&&(o.buy?s.free[0]>=n:s.free[1]>=value),'PRICE_LIMIT')
 return {input,output,price,fee}
}
function inspect(c,s,w,data){
 check(/^0x[0-9a-f]{8,18000}$/.test(data)&&act.includes(w.operation),'CALLDATA')
 const args=abi.decodeFunctionData(w.operation,data)
 check(abi.encodeFunctionData(w.operation,args)===data,'CANONICAL')
 const [o,p]=args,trade=w.operation==='swapAtomic',opening=w.operation==='prime'
 check(w.manifestHash===c.manifestHash&&w.pool===c.pool&&w.chain===99901&&s.account===w.payer&&
  o.trader===(opening?c.controller:s.account)&&o.trader===w.trader&&o.buy===w.buy&&
  ['size','maxIn','minOut','version'].every(k=>String(o[k])===w[k])&&o.version===s.version,'TERMS')
 check(hash(o.anchor)&&p.sourceChain===999n&&p.asset===159n&&p.firstHeight>0n&&p.nextHeight>p.firstHeight&&
  hash(p.firstBlock)&&hash(p.nextBlock)&&p.firstBlock!==p.nextBlock,'ANCHOR')
 for(const x of [p.info,p.read])check(x.user===c.independentAccount&&x.market===c.marketId&&x.size===0n&&
  x.freeMargin>=10000000n&&x.next===o.sequence&&hash(x.evidence),'MARGIN')
 check(p.info.evidence!==p.read.evidence&&p.read.observedAt>p.info.observedAt&&p.read.observedAt<=s.time&&
  o.deadline<=s.time+30n,'CLOCK')
 const until=p.info.observedAt+15n<o.deadline?p.info.observedAt+15n:o.deadline
 check(until>=s.time+5n,'EXPIRED')
 const sig=trade||opening?args[3]:args.slice(2)
 check(sig.length===(trade||opening?4:2)&&sig.every(x=>E.isHexString(x,65))&&new Set(sig).size===sig.length,'PROOFS')
 const result={until,sequence:o.sequence,info:p.info.evidence,read:p.read.evidence,buy:o.buy,size:o.size,version:o.version}
 if(trade||opening){
  const m=args[2]
  check(m.sourceBlock===p.nextBlock&&m.time===p.read.observedAt&&hash(m.book)&&
   m.feed.time>=p.info.observedAt&&m.feed.time<=s.time,'FEED')
  if(opening){
   check(m.price>0n&&m.price<=BigInt(c.priceCeiling),'PRICE_LIMIT')
   Object.assign(result,{price:m.price,book:m.book})
  }else Object.assign(result,economics(s,o,m),{
   prices:E.keccak256(coder.encode([prices],[m])),
   id:E.keccak256(coder.encode(['uint256','address','address','uint256'],[99901,c.pool,o.trader,o.nonce])),
   before0:s.b,before1:s.q,fees:s.fees})
 }
 return result
}
async function proofs(w,signal){
 check(active(),'INACTIVE')
 const response=await fetch(C.proofPath,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
  headers:{'Content-Type':'application/json'},body:JSON.stringify(w),
  signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])})
 check(response.ok,'PROOFS_UNAVAILABLE')
 const body=await response.text()
 check(body.length<20000,'PROOFS')
 const packet=JSON.parse(body)
 check(packet.manifestHash===w.manifestHash&&typeof packet.data==='string','DOMAIN')
 return packet.data
}
async function allowance(rs,s,w){
 const token=V.tokens[w.buy?1:0]
 const data=abi.encodeFunctionData('allowance',[s.account,C.pool])
 const out=await Promise.all(rs.map(read=>read('eth_call',[{to:token,data},s.tag])))
 check(out.length===2&&out[0]===out[1],'RPC_MISMATCH')
 const amount=abi.decodeFunctionResult('allowance',out[0])[0]
 if(amount===BigInt(w.maxIn))return null
 return {token,amount:amount===0n?BigInt(w.maxIn):0n}
}
// The 15-second opening is intentionally too short to assume that two
// approvals can also be mined. A holder can preapprove explicit bilateral
// maxima on the controller before opening. This call never submits a deposit.
function openingAllowance(c,s,b,q){
 check(s.account&&s.controller===c.controller&&s.supply===0n&&s.currentRoles===true&&!s.paused,'POOL_STATE')
 check(b>=1000000000000n&&b<=50000000000000000n&&q>0n&&q<(1n<<128n)&&
  q<=ceil(b*BigInt(c.priceCeiling),10n**18n)&&s.wallet[0]>=b&&s.wallet[1]>=q,'LIMIT')
 const amounts=[b,q]
 const i=amounts.findIndex((n,k)=>s.allowance[k]!==n)
 if(i===-1)return null
 const amount=s.allowance[i]===0n?amounts[i]:0n
 const a={token:V.tokens[i],amount,spender:c.controller}
 const w={operation:'approveOpening',size:String(b),maxIn:String(q),version:String(s.version),payer:s.account}
 return {name:'approve',w,a,tx:{to:a.token,from:s.account,
  data:abi.encodeFunctionData('approve',[c.controller,amount]),value:'0x0'}}
}
async function plan(rs,s,w,signal){
 check(active()&&C.controller===s.controller&&s.account===w.payer,'INACTIVE')
 if(w.operation==='swapAtomic'){
  const a=await allowance(rs,s,w)
  if(a)return {name:'approve',w,tx:{to:a.token,from:s.account,data:abi.encodeFunctionData('approve',[C.pool,a.amount]),value:'0x0'},a}
 }
 const data=await proofs(w,signal)
 return {name:w.operation,w,tx:{to:w.operation==='prime'?C.controller:C.pool,from:s.account,data,value:'0x0'}}
}
function fresh(p){
 check(p.v.until*1000n>=BigInt(Date.now())+5000n,'EXPIRED')
}
async function simulate(rs,p){
 const {w,tx}=p
 check(active()&&rs.length===2,'INACTIVE')
 const [s,g,results]=await Promise.all([M.snapshot(rs,tx.from),G.quote({chain:99901,rpc:rs,tx}),
  Promise.all(rs.map(async read=>{
   const [nonce,confirmed,balance,output]=await Promise.all([
    read('eth_getTransactionCount',[tx.from,'pending']),read('eth_getTransactionCount',[tx.from,'latest']),
    read('eth_getBalance',[tx.from,'latest']),read('eth_call',[tx,'latest'])])
   check(nonce===confirmed,'PENDING')
   return {nonce,balance:BigInt(balance),output}
  }))])
 check(String(s.version)===w.version&&s.currentRoles===true&&!s.paused,'CHANGED')
 const [a,b]=results
 check(a.nonce===b.nonce&&a.output===b.output,'RPC_MISMATCH')
 const fees=M.projected(g,s)
 check(a.balance>=BigInt(g.ceiling)&&b.balance>=BigInt(g.ceiling),'GAS_BALANCE')
 let v
 if(p.name==='approve'){
  const current=w.operation==='approveOpening'?openingAllowance(C,s,BigInt(w.size),BigInt(w.maxIn))?.a:await allowance(rs,s,w)
  check(encode(current)===encode(p.a)&&abi.decodeFunctionResult('approve',a.output)[0],'ALLOWANCE')
  v={...p.a,until:s.time+60n}
 }else{
  v=inspect(C,s,w,tx.data)
  check(a.output===(v.id||'0x'),'SIMULATION')
  if(v.id)check(!await allowance(rs,s,w),'ALLOWANCE')
 }
 const prepared={...p,nonce:a.nonce,v,fees}
 fresh(prepared)
 return prepared
}
function event(row,r,c=C){
 const {kind,tx,v}=row
 const logs=(addr,name)=>r.logs.filter(l=>!l.removed&&same(l.address,addr)&&same(l.transactionHash,row.hash)&&
  same(l.blockHash,r.blockHash)&&l.topics[0]===abi.getEvent(name).topicHash).map(l=>abi.parseLog(l).args)
 const one=(addr,name)=>{const x=logs(addr,name);check(x.length===1,'EVENT');return x[0]}
 if(kind==='approve'){
  const a=one(tx.to,'Approval')
  check(V.tokens.includes(tx.to)&&a.owner===tx.from&&a.spender===(v.spender===c.controller?c.controller:c.pool)&&a.value===BigInt(v.amount),'APPROVAL')
  return {token:tx.to,amount:String(a.value)}
 }
 check(act.includes(kind)&&tx.to===(kind==='prime'?c.controller:c.pool),'DESTINATION')
 const h=one(c.pool,'Checkpoint')
 check(h.sequence===BigInt(v.sequence)&&h.info===v.info&&h.read===v.read,'CHECKPOINT')
 if(kind==='prime'){
  const x=one(c.controller,'Primed')
  check(x.version===BigInt(v.version)+2n&&x.price===BigInt(v.price)&&x.book===v.book&&x.validThrough===BigInt(v.until),'OPENING')
  return {price:String(x.price),validThrough:String(x.validThrough)}
 }
 if(kind==='reconcileAtomic')return {sequence:String(h.sequence)}
 const a=one(c.pool,'AtomicTrade'),b=one(c.pool,'Swap')
 check(a.scope===h.scope&&a.id===v.id&&a.prices===v.prices&&b.id===v.id&&b.trader===tx.from&&
  b.buy===v.buy&&b.size===BigInt(v.size)&&b.quote.version===BigInt(v.version)+4n&&
  ['input','output','fee','price'].every(k=>b.quote[k]===BigInt(v[k])),'TRADE')
 const capital=logs(c.pool,'Capital')
 check(capital.length===2,'LEDGER')
 for(const [i,token] of V.tokens.entries()){
  const inbound=i===Number(v.buy)
  const q=inbound?b.quote.input:b.quote.output
  const transfers=logs(token,'Transfer')
  check(transfers.length===1&&transfers[0].from===(inbound?tx.from:c.pool)&&
   transfers[0].to===(inbound?c.pool:tx.from)&&transfers[0].value===q,'DELTA')
  const x=capital[i],fee=i?b.quote.fee:0n
  check(x.token===token&&x.revision===b.quote.version+BigInt(i+1)&&
   x.balances.reserves===BigInt(i?v.before1:v.before0)+(inbound?q:-q)-fee&&
   x.balances.fees===(i?BigInt(v.fees):0n)+fee&&x.balances.committed===0n&&x.balances.hedge===0n,'LEDGER')
 }
 return {id:v.id,buy:v.buy,input:String(b.quote.input),output:String(b.quote.output),fee:String(b.quote.fee),
  reserves:capital.map(x=>String(x.balances.reserves))}
}
module.exports={active,openingAllowance,terms,economics,inspect,plan,simulate,event,fresh}
