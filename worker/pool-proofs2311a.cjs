'use strict'
// The independent pool has its own scope, state reader and proof services.
// No generic signing method, user-selected service or transaction submission.
const C=require('../vault/public-lp2311.json')
const {abi}=require('../vault/direct-abi2311a.cjs')
const E=require('../automation/v5/typed-ethers23.mjs')
const {messages}=require('../automation/v5/typed.cjs')
const {price,assess}=require('../automation/v5/economics232.cjs')
const {check,hash,fresh}=require('../automation/v5/finality.cjs')
const old=require('../automation/live239/release.json')
const roles=['witness','reconciler','reporter','verifier']
const contracts=['pool','proofs','controller','review','mandate','inert']
const origin=C.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'?'https://prommx-2311b-preview.julenosinger.workers.dev':'https://prommx-2311a-preview.julenosinger.workers.dev'
const path='/api/public-pool/proofs'
const addr=v=>typeof v==='string'&&/^0x[0-9a-f]{40}$/i.test(v)&&BigInt(v)>65535n&&E.getAddress(v)
const uint=(s,bits=128)=>typeof s==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(s)&&BigInt(s)<2n**BigInt(bits)
const held=new Map()
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
function domain(c){
 check(c.active===true&&c.chain===99901&&c.origin===origin&&c.proofPath===path&&hash(c.manifestHash),'DOMAIN')
 const addresses=[...contracts,'independentAccount','guardian',...roles].map(k=>addr(c[k]))
 const reserved=[old.amm,old.router,old.implementation,old.mandate,old.proofs,old.executor,...old.tokens].map(E.getAddress)
 check(addresses.every(a=>a&&!reserved.includes(a))&&new Set(addresses).size===addresses.length&&
  addr(c.independentAccount)!==require('../automation/v5/mainnet-history234.json').input.account,'IDENTITY')
 check(contracts.every(k=>hash(c.hashes[k]))&&new Set(contracts.map(k=>c.hashes[k])).size===contracts.length&&
  E.getCreateAddress({from:c.pool,nonce:1})===c.proofs&&E.getCreateAddress({from:c.controller,nonce:1})===c.review&&
  E.getCreateAddress({from:c.controller,nonce:2})===c.inert,'PINS')
 check(c.marketId===E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
  ['string','uint256','address','address','address'],['Balanca.Position.v1',c.chain,c.pool,...old.tokens]))&&
  uint(c.priceCeiling)&&BigInt(c.priceCeiling)>0n&&BigInt(c.priceCeiling)<=200000000n,'MARKET')
 return {schema:'balanca.atomic/5',chain:c.chain,amm:c.pool,proofs:c.proofs,mandate:c.mandate,
  roles:{treasury:c.controller,guardian:c.guardian,recoveryAdmin:c.inert,account:c.independentAccount,
   operator:E.ZeroAddress,...Object.fromEntries(roles.map(k=>[k,c[k]]))}}
}
function parse(c,body){
 const q=JSON.parse(body)
 check(Object.keys(q).sort().join()===
  'buy,chain,manifestHash,maxIn,minOut,operation,payer,pool,size,trader,version'&&
  q.manifestHash===c.manifestHash&&q.chain===c.chain&&q.pool===c.pool&&addr(q.payer)&&addr(q.trader)&&
  ![...contracts.map(k=>c[k]),old.executor,old.router,old.amm,...old.tokens].map(E.getAddress).includes(addr(q.payer))&&
  typeof q.buy==='boolean'&&uint(q.version,256)&&['size','maxIn','minOut'].every(k=>uint(q[k])),'REQUEST')
 const prime=q.operation==='prime',swap=q.operation==='swapAtomic'
 check((swap||prime||q.operation==='reconcileAtomic')&&addr(q.trader)===(prime?c.controller:addr(q.payer)),'SCOPE')
 check(swap?BigInt(q.size)>0n&&BigInt(q.size)<=5000000000000000n&&BigInt(q.maxIn)>0n&&
  BigInt(q.minOut)>0n&&(q.buy?q.minOut===q.size:q.maxIn===q.size):
  !q.buy&&q.size==='0'&&q.maxIn==='0'&&q.minOut==='0','BOUNDS')
 return {...q,trader:addr(q.trader),payer:addr(q.payer)}
}
function inspect(c,p,q,challenge,now){
 const {state:s,order:o,pair:a,prices:m,expires}=challenge
 check(s.verified===true&&s.chain===c.chain&&s.amm===c.pool&&s.mandate===c.mandate&&s.proofs===c.proofs&&
  s.marketId===c.marketId&&s.manifestHash===c.manifestHash&&contracts.every(k=>s.hashes[k]===c.hashes[k])&&
  s.paused===false&&s.stop===false&&s.breaker===false&&s.active===E.ZeroHash&&BigInt(s.pending)===0n&&
  s.roleEpoch===s.epoch&&Object.keys(p.roles).every(k=>s[k]===p.roles[k]),'STATE')
 fresh(s.block,now)
 check(o.trader===q.trader&&o.buy===q.buy&&s.trader===q.trader&&String(s.revision)===q.version&&
  ['version','size','maxIn','minOut'].every(k=>String(o[k])===q[k])&&
  BigInt(o.nonce)===BigInt(s.nonce)&&BigInt(o.sequence)===BigInt(s.sequence)+1n&&
  BigInt(o.height)+1n===BigInt(s.block.number)&&hash(o.anchor)&&o.anchor===s.block.parentHash,'ORDER')
 check(Number(a.sourceChain)===999&&Number(a.asset)===159&&BigInt(a.nextHeight)>BigInt(a.firstHeight)&&
  BigInt(a.firstHeight)>0n&&hash(a.firstBlock)&&hash(a.nextBlock)&&a.firstBlock!==a.nextBlock&&
  BigInt(a.info.observedAt)>BigInt(s.lastObservation)&&BigInt(a.read.observedAt)>BigInt(a.info.observedAt)&&
  a.info.evidence!==a.read.evidence,'PAIR')
 for(const x of [a.info,a.read])check(x.user===c.independentAccount&&x.market===c.marketId&&
  BigInt(x.next)===BigInt(o.sequence)&&BigInt(x.size)===0n&&BigInt(x.freeMargin)>=10000000n&&
  hash(x.evidence)&&Number(x.observedAt)*1000<=now,'MARGIN')
 const until=Math.min(Number(o.deadline)*1000,Number(a.info.observedAt)*1000+15000,expires)
 check(Number.isSafeInteger(expires)&&until>=now+5000&&Number(o.deadline)*1000<=now+30000,'EXPIRED')
 if(q.operation==='reconcileAtomic')check(m===null,'PRICES')
 else{
  const f=m.feed,near=(x,y)=>(x>y?x-y:y-x)*100n<=y
  const mark=BigInt(f.mark),oracle=BigInt(f.oracle),reference=BigInt(m.price)
  check(hash(m.book)&&m.book!==a.nextBlock&&m.sourceBlock===a.nextBlock&&BigInt(m.time)===BigInt(a.read.observedAt)&&
   BigInt(f.time)>=BigInt(a.info.observedAt)&&Number(f.time)*1000<=now&&reference>0n&&
   near(oracle,reference)&&near(mark,oracle),'PRICE')
  if(q.operation==='prime'){
   const carry=BigInt(f.funding)
   check(BigInt(s.supply)===0n&&BigInt(s.bootstrapPrice)===0n&&near(mark,reference)&&
    reference<=BigInt(c.priceCeiling)&&BigInt(f.depth)>=5000000000000000n&&
    (BigInt(f.spread)+1n)/2n+BigInt(f.volatility)+BigInt(f.slippage)+(carry<0n?-carry:carry)+34n<=500n,'OPENING')
  }else{
   const limits={maxSize:'5000000000000000',target:'40000000000000000',minInventory:'0',
    maxInventory:'50000000000000000',maxGrossExposure:'50000000000000000',maxSkew:'40000000000000000',
    dailyVolumeLimit:'20000000000000000',maxResidual:'50000000000000000',minMargin:'10000000'}
   check(Object.entries(limits).every(([k,v])=>String(s[k])===v),'LIMITS')
   const quote=price(s,q.buy,q.size,f)
   check(quote.input<=BigInt(q.maxIn)&&quote.output>=BigInt(q.minOut),'SLIPPAGE')
   assess(s,{...o,maxIn:quote.input,minOut:quote.output},a,m)
  }
 }
 return {typed:messages(p,o,a,m,s),until}
}
async function issue(req,env,c,clock=Date.now){
 if(req.method!=='POST'||req.url!==origin+path||req.headers.get('origin')!==origin||
   req.headers.get('content-type')!=='application/json'||!(Number(req.headers.get('content-length'))>0&&
   Number(req.headers.get('content-length'))<=1024))return reply({error:'REQUEST_DENIED'},403)
 if(!c.active||!env.PUBLIC_POOL_2311A)return reply({error:'POOL_NOT_DEPLOYED'},409)
 let q,p
 try{
  p=domain(c)
  const bytes=await req.arrayBuffer()
  check(bytes.byteLength===Number(req.headers.get('content-length')),'LENGTH')
  q=parse(c,new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 }catch{return reply({error:'INVALID_POOL_REQUEST'},400)}
 const desk=env.PUBLIC_POOL_2311A
 const list=q.operation==='reconcileAtomic'?roles.slice(0,2):roles
 const key=c.manifestHash+'/'+q.trader
 for(const [k,v] of held)if(v<=clock())held.delete(k)
 if(held.size>=4||held.has(key))return reply({error:'BUSY'},429)
 const ticket=clock()+30000
 held.set(key,ticket)
 try{
  const services=list.map(k=>env['PUBLIC_POOL_'+k.toUpperCase()])
  check(services.every(Boolean)&&new Set([...services,desk]).size===services.length+1,'SERVICE')
  const health=async()=>{
   const x=await desk.health()
   check(x.ready===true&&x.active===true&&x.chain===c.chain&&x.manifestHash===q.manifestHash&&
    x.pool===c.pool&&x.proofs===c.proofs&&x.marketId===c.marketId&&x.independentAccount===c.independentAccount&&
    hash(x.grant)&&Array.isArray(x.operations)&&x.operations.includes(q.operation)&&Number.isSafeInteger(x.expires)&&x.expires>=clock()+5000,'SCOPE')
   return x.grant
  }
  const grant=await health()
  const challenge=await desk.prepare2311a({request:q,grant})
  const {typed,until}=inspect(c,p,q,challenge,clock())
  check(clock()<ticket&&await health()===grant,'CHANGED')
  // Each independently provisioned service must verify its own observation,
  // lease and peer evidence. No signer receives a caller-provided digest.
  const signed=await Promise.allSettled(services.map(async s=>s.seal2311a({request:q,grant,challenge})))
  const sigs=signed.map((r,i)=>{
   const k=list[i],v=r.value,x=typed[k]
   check(r.status==='fulfilled'&&v.role===k&&v.digest===x.digest&&v.grant===grant&&
    Number.isSafeInteger(v.expiry)&&v.expiry>=until&&/^0x[a-f0-9]{130}$/.test(v.signature)&&
    E.verifyTypedData(x.domain,x.types,x.value,v.signature)===p.roles[k],'SIGNATURE')
   return v.signature
  })
  check(new Set(sigs).size===list.length&&await health()===grant&&clock()<ticket,'STOPPED')
  const {order,pair,prices}=challenge
  const data=abi.encodeFunctionData(q.operation,prices?[order,pair,prices,sigs]:[order,pair,...sigs])
  check(until>=clock()+5000,'EXPIRED')
  return reply({manifestHash:c.manifestHash,data})
 }catch{return reply({error:'POOL_PROOFS_UNAVAILABLE'},409)}
 finally{if(held.get(key)===ticket)held.delete(key)}
}
module.exports={serve:(req,env)=>issue(req,env,C),issue,domain,inspect,parse}
