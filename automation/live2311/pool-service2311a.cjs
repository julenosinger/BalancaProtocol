'use strict'
// Private RPC factories. Instantiate only on independent bindings with their
// own verified state reader, account, grant, D1 evidence records and leases.
// The parent application's bindings are insufficient to create this service.
const E=require('../v5/typed-ethers23.mjs')
const {check,hash,fresh}=require('../v5/finality.cjs')
const {candidate}=require('../v5/prepare.cjs')
const {collectState}=require('../v5/operations232.cjs')
const {propose}=require('../../market/oracle.cjs')
const {profiles}=require('../networks.cjs')
const {domain,inspect,parse}=require('../../worker/pool-proofs2311a.cjs')
const all=['witness','reconciler','reporter','verifier']
const roles=q=>q.operation==='reconcileAtomic'?all.slice(0,2):all
const copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x))
const fingerprint=v=>E.id(JSON.stringify(copy(v)))
const digest=(types,values)=>E.keccak256(E.AbiCoder.defaultAbiCoder().encode(types,values))
function profile(c){return {...domain(c),network:'mainnet',planHash:c.manifestHash}}
async function authorize(ctx,p,packet){
 const {config:c,role,clock=Date.now,control}=ctx
 const q=parse(c,JSON.stringify(packet.request)),g=await control()
 check(g.role===role&&g.ready===true&&g.active===true&&g.chain===p.chain&&g.manifestHash===p.planHash&&
  g.pool===p.amm&&g.proofs===p.proofs&&g.independentAccount===p.roles.account&&g.marketId===c.marketId&&
  g.stop===false&&g.breaker===false&&g.finalizedGenesis===true&&g.operator===E.ZeroAddress&&
  hash(g.grant)&&g.grant===packet.grant&&Number.isSafeInteger(g.generation)&&g.generation>0&&
  Number.isSafeInteger(g.begin)&&g.begin<=clock()&&Number.isSafeInteger(g.expires)&&g.expires>=clock()+5000&&
  Array.isArray(g.operations)&&g.operations.includes(q.operation)&&
  (role==='coordinator'||roles(q).includes(role)&&g.signer===p.roles[role]),'DENIED')
 return {q,g,permit:fingerprint([p.planHash,q,g.grant,g.generation,g.begin,g.expires])}
}
function assemble(c,p,q,g,s,samples,now){
 const first=samples.witness.t,second=samples.reconciler.t.external
 const trade=q.operation==='swapAtomic',opening=q.operation==='prime',priced=trade||opening
 const quantity=trade?BigInt(q.size):5000000000000000n
 let expires=g.expires
 for(const k of roles(q)){
  const {t,c:bars}=samples[k]
  check(t.chain===99901&&t.coin==='HYPE'&&t.key==='mainnet'&&t.index===159&&
   t.account.user===p.roles.account&&t.external.account===p.roles.account&&
   t.external.chain===999&&t.external.index===159&&hash(t.external.hash)&&
   t.orders.user===p.roles.account&&t.orders.all===0&&!t.stale&&
   [t.account,t.external].every(x=>BigInt(x.position)===0n&&BigInt(x.free)>=10000000n),'ACCOUNT')
  for(const at of [t.started,t.account.time,t.orders.at,t.external.time,...(priced?[t.book.time,t.context.received]:[])]){
   check(Number.isSafeInteger(at)&&at<=now,'TIME')
   expires=Math.min(expires,at+15000)
  }
  if(priced){
   const own=propose(t,bars,profiles.mainnet,quantity,null,now)
   check(own.ready,'SOURCE')
   expires=Math.min(expires,bars.end+60000)
   for(const key of ['mark','oracle']){
    const a=BigInt(t.context[key]),b=BigInt(second[key])
    check((a>b?a-b:b-a)*100n<=b,'DIVERGENCE')
   }
  }
 }
 const order={trader:q.trader,buy:q.buy,size:q.size,maxIn:q.maxIn,minOut:q.minOut,version:q.version,
  nonce:String(s.nonce),sequence:String(BigInt(s.sequence)+1n),height:Number(s.block.number)-1,
  anchor:s.block.parentHash,deadline:Math.min(Number(s.block.timestamp)+18,Math.floor(g.expires/1000))}
 const tape={...(priced?samples.reporter:samples.reconciler).t,external:second}
 const {pair,prices}=candidate(p,order,s,first,tape,samples.reporter?.c,now)
 let market=prices
 if(opening){
  const proposal=propose(tape,samples.reporter.c,profiles.mainnet,quantity,s,now)
  check(proposal.ready,'OPENING')
  const rows=k=>tape.book[k].map(r=>[r.price,r.size])
  market={feed:proposal.market,price:proposal.reference.price,time:proposal.reference.time,sourceBlock:second.hash,
   book:digest(['uint256','uint256','uint256[2][]','uint256[2][]'],[p.chain,tape.book.time,rows('bids'),rows('asks')])}
 }
 const data=copy({state:s,order,pair,prices:market,samples,expires:Math.min(expires,
  order.deadline*1000,Number(pair.info.observedAt)*1000+15000)})
 const {typed}=inspect(c,p,q,data,now)
 return {data,typed}
}
function coordinator(ctx){
 const {config:c,readState,canonical,services,clock=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))}=ctx
 const p=profile(c)
 check(ctx.role==='coordinator'&&new Set(all.map(k=>services[k])).size===4,'SERVICES')
 return Object.freeze({
  async health(){
   const g=await ctx.control()
   const {ready,active,chain,manifestHash,pool,proofs,marketId,independentAccount,grant,operations,expires}=g
   return {ready:ready&&!g.stop&&!g.breaker,active,chain,manifestHash,pool,proofs,marketId,independentAccount,grant,operations,expires}
  },
  async prepare2311a(packet){
   const {q,g,permit}=await authorize(ctx,p,packet),list=roles(q),samples={}
   const desks=Object.fromEntries(list.map(k=>[k,{observe:()=>services[k].observe2311a({request:q,grant:g.grant})}]))
   const purpose=list.length===4?'SWAP_ATOMIC':'RECONCILE_ATOMIC'
   const state=await collectState(list,desks,{purpose},samples,wait,()=>readState(q.trader),true,true)
   check(await canonical(state.block,samples,g)&&(await authorize(ctx,p,packet)).permit===permit,'STATE_CHANGED')
   return assemble(c,p,q,g,state,samples,clock()).data
  }
 })
}
function signer(ctx){
 const {config:c,role,ownRead,readState,canonical,wallet,store,clock=Date.now}=ctx
 const p=profile(c)
 check(all.includes(role)&&wallet.address===p.roles[role],'ROLE')
 return Object.freeze({
  async observe2311a(packet){
   const {permit}=await authorize(ctx,p,packet)
   const own=await ownRead()
   const sample=copy({t:own.t,c:own.c})
   await store.record(permit,fingerprint(sample))
   return sample
  },
  async seal2311a(packet){
   const {q,g,permit}=await authorize(ctx,p,packet)
   const {state,samples}=packet.challenge
   const [pinned,current,ok,peers]=await Promise.all([
    readState(q.trader,state.block),readState(q.trader),canonical(state.block,samples,g),
    Promise.all(roles(q).map(k=>store.seen(permit,fingerprint(samples[k]),k)))])
   fresh(current.block,clock())
   check(ok&&peers.every(Boolean)&&Number(current.block.number)>=Number(pinned.block.number)&&
    pinned.block.hash===state.block.hash&&current.stop===false&&current.breaker===false&&
    current.verified===true&&current.paused===false&&current.manifestHash===p.planHash&&
    ['revision','sequence','nonce','roleEpoch','epoch','lastObservation'].every(k=>String(pinned[k])===String(current[k])),
    'SUBSTITUTED_SOURCE')
   const {data,typed}=assemble(c,p,q,g,pinned,samples,clock())
   check(fingerprint(data)===fingerprint(packet.challenge),'CHANGED_ROUND')
   const x=typed[role],scope=[p.chain,p.planHash,role,q.trader,data.order.nonce,data.order.sequence].join('/')
   const evidence=fingerprint(samples[role])
   check(await store.reserve(scope,g.grant,x.digest,{generation:g.generation,evidence,
    deadline:data.order.deadline*1000,blockTime:Number(pinned.block.timestamp)*1000}),'BUSY')
   async function live(){
    check((await authorize(ctx,p,packet)).permit===permit&&clock()+5000<=data.expires,'GRANT_CHANGED')
   }
   await live()
   const signature=await wallet.signTypedData(x.domain,x.types,x.value)
   await live()
   return {role,signature,digest:x.digest,expiry:data.expires,grant:g.grant}
  }
 })
}
module.exports={coordinator,signer,profile}
