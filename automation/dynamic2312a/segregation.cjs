'use strict'
// Read-only second calculation for the signed 99901 candidate. Requires the
// reviewed route, an independent executor reconciliation and budgeted RPCs.
// Does not price an order or authorize a transaction. Never used for exit.
const E=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual}=require('node:util')
const {mainnet}=require('./mainnet.cjs')
const {identity}=require('./client.cjs')
const {inspect}=require('./startup.cjs')
const L=require('../live239/release.json')
const check=(ok,code)=>{if(!ok)throw Error(code)}
const abs=x=>x<0n?-x:x,ceil=(n,d)=>(n+d-1n)/d
const min=(x,y)=>x<y?x:y,max=(x,y)=>x>y?x:y
const word=x=>E.isHexString(x,32)&&BigInt(x)!==0n
const token=new E.Interface(['function balanceOf(address) view returns(uint256)'])
const uint=x=>typeof x==='bigint'&&x>=0n
function distinct(c){
 const active=[c.pool,c.executor,c.hedge,c.owner,c.base,c.usd,c.guardian,...c.observers].map(E.getAddress)
 const blocked=[L.amm,L.executor,L.router,L.implementation,L.mandate,L.proofs,E.ZeroAddress,...c.excluded].map(E.getAddress)
 check(c.mode==='SIGNED'&&c.chain===99901&&c.excluded.length&&c.observers.length===4&&
  word(c.market)&&word(c.mandate)&&uint(c.openingNative)&&c.openingNative>0n&&
  active[4]===L.tokens[0]&&active[5]===L.tokens[1]&&new Set(active).size===active.length&&
  !active.some(x=>blocked.includes(x)),'ECONOMIC_SCOPE')
}
// Independent form of the solvency inequality. A proportional redemption
// leaves spot in [0, X']. The maximum of |spot + position| is at an endpoint.
function requirement(f,t){
 const x=t.s.x,p=f.infoPosition
 check(uint(x)&&uint(t.s.y)&&typeof p==='bigint'&&p===f.readPosition&&
  f.openOrders===0n&&f.sourceChain===999&&f.asset===159&&
  [f.oracle,f.freeInfo,f.freeRead,f.hedgeDepth,f.bidDepth,f.askDepth].every(v=>uint(v)&&v>0n)&&
  ['join','swap'].includes(t.kind),'EXPOSURE')
 const risk=[f.marginBps,f.costBps,f.volatilityBps].map(v=>{
  check(uint(v)||Number.isSafeInteger(v)&&v>=0,'RISK')
  return BigInt(v)
 })
 check(risk[0]>0n&&risk[0]<=10000n&&risk[1]<40n&&risk[2]<=65535n,'RISK')
 let after=x,cash=t.s.y
 if(t.kind==='join'){
  check(uint(t.a)&&t.a>0n&&uint(t.b)&&t.b>0n&&f.pricedSize===0n&&(t.s.supply!==0n||p===0n),'JOIN')
  after+=t.a;cash+=t.b
 }else{
  const q=t.q,o=t.message
  check(typeof o.buy==='boolean'&&uint(q.input)&&q.input>0n&&uint(q.output)&&q.output>0n&&
   f.pricedSize===(o.buy?q.output:q.input)&&BigInt(o.size)===f.pricedSize&&
   f.pricedSize<=f.hedgeDepth&&t.total===q.input+BigInt(o.executorFee),'ORDER')
  after+=o.buy?-q.output:q.input
  cash+=o.buy?q.input:-q.output
 }
 check(after>0n&&cash>0n&&after<(1n<<128n)&&cash<(1n<<128n),'RESERVES')
 const peak=[abs(p),abs(x+p),abs(after+p)].reduce(max)
 const upper=ceil(f.oracle*10050n,10000n)
 const charge=upper*(risk[0]+risk[1]+risk[2])
 const needed=ceil(peak*charge,10n**22n)
 const margin=min(f.freeInfo,f.freeRead)
 const depth=[f.hedgeDepth,f.bidDepth,f.askDepth].reduce(min)
 check(needed<=margin&&peak<=depth,'SEGREGATED_SHORTFALL')
 return {peak,needed,margin,depth,residual:after+p,capacity:min(depth,margin*10n**22n/charge)}
}
async function snapshot(rpc,c,s){
 const h=s.at.blockTag
 check(Number.isSafeInteger(h)&&h>0&&word(s.block),'PIN')
 const tag=E.toQuantity(h)
 async function header(){
  const b=await rpc.send('eth_getBlockByNumber',[tag,false])
  check(b.hash===s.block&&BigInt(b.number)===BigInt(h)&&BigInt(b.timestamp)===s.now,'FORK')
 }
 check(BigInt(await rpc.send('eth_chainId',[]))===99901n,'CHAIN')
 await header()
 async function balance(to,who){
  const data=token.encodeFunctionData('balanceOf',[who])
  const raw=await rpc.send('eth_call',[{to,data},tag])
  check(E.isHexString(raw,32),'BALANCE')
  return BigInt(raw)
 }
 const amounts=[],hashes=[]
 for(const asset of L.tokens){
  hashes.push(E.keccak256(await rpc.send('eth_getCode',[asset,tag])))
  amounts.push([await balance(asset,c.pool),await balance(asset,c.executor)])
 }
 const lp=[await balance(c.pool,c.hedge),await balance(c.pool,c.executor)]
 const native=BigInt(await rpc.send('eth_getBalance',[c.executor,tag]))
 const nonce=[]
 for(const at of [tag,'latest','pending'])nonce.push(BigInt(await rpc.send('eth_getTransactionCount',[c.executor,at])))
 await header()
 return {hashes,amounts,lp,native,nonce}
}
// Inputs to this stage are checked arithmetic, not provenance. Only the
// audit entry below reconstructs the signed review and verifies legacy pins.
function reconcile(c,review,f,ledger,rows,start,now){
 distinct(c)
 const t=review.ticket,s=t.s
 check(review.legacyVerified===true&&review.submissionEnabled===false&&s.key===identity(c)&&
  s.paused===false&&s.rev===f.revision&&ledger.anchor===s.block&&word(ledger.anchor)&&
  Number.isSafeInteger(start)&&Number.isSafeInteger(now)&&s.now*1000n<=BigInt(now),'BINDING')
 const req=requirement(f,t)
 check(req.capacity===review.coverage.capacity&&req.residual===review.coverage.residual,'CALCULATION')
 const [a,b]=rows
 check(rows.length===2&&a!==b&&isDeepStrictEqual(a,b),'UNCONFIRMED_BALANCES')
 check(isDeepStrictEqual(a.hashes,L.tokensHash)&&a.lp.length===2&&a.nonce.length===3,'TOKEN')
 const [[vaultW,execW],[vaultU,execU]]=a.amounts
 check(vaultW>=s.x&&vaultU>=s.y&&a.lp.every(x=>x===0n),'VAULT')
 check(a.nonce.every(v=>v===ledger.nonce)&&a.native===ledger.native&&
  execW===ledger.whype&&execU===ledger.usdc,'EXECUTOR_BALANCES')
 check(now>=start&&BigInt(now)<1000n*min(t.deadline,f.validUntil)&&
  BigInt(now)-s.now*1000n<15000n,'AUDIT_EXPIRED')
 // Never offset a loss with the other side, LP reserves or the hedge account.
 for(const buy of [false,true])inspect(c,ledger,buy,now)
 let native=c.openingNative,batch=null
 for(const r of ledger.receipts){
  check(r.block<=s.at.blockTag,'FUTURE_RECEIPT')
  check(native>=r.cost,'NATIVE_DEFICIT')
  if(r.kind==='batch')batch=r.received
  if(r.kind==='unwrap'){
   check(batch===null||batch===r.converted,'MIXED_CONVERSION')
   native+=r.converted;batch=null
  }
  native-=r.cost
 }
 check(native===a.native,'NATIVE_RECONCILIATION')
 return Object.freeze({...req,uncreditedWHYPE:vaultW-s.x,uncreditedUSDC:vaultU-s.y,
  submissionEnabled:false,certified:false,scope:'SIGNED_SNAPSHOT_ONLY'})
}
async function audit({config,abi,sources,plan,action,inputs,readExecutor,clock=Date.now}){
 const c=structuredClone(config),p=structuredClone(plan),start=clock()
 distinct(c)
 const service=mainnet(c,abi,sources)
 const review=await service.signedAdmission(p,structuredClone(action),inputs,clock)
 const s=review.ticket.s
 const state=structuredClone(await readExecutor({market:c.market,account:c.executor,height:s.at.blockTag,anchor:s.block}))
 const rows=await Promise.all(sources.map(x=>snapshot(x.rpc,c,s)))
 return reconcile(c,review,p.f,state,rows,start,clock())
}
module.exports={requirement,reconcile,snapshot,audit}
