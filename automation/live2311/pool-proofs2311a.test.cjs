'use strict'
// Synthetic permissioned services. These wallets have no funds or connection
// to a chain. Never measure this as operational proof latency.
const test=require('node:test')
const a=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {issue,domain}=require('../../worker/pool-proofs2311a.cjs')
const {messages}=require('../v5/typed.cjs')
const {abi}=require('../../vault/direct-abi2311a.cjs')
const release=require('../live239/release.json')
const roleNames=['witness','reconciler','reporter','verifier']
const addr=n=>E.getAddress('0x'+(1000000+n).toString(16).padStart(40,'0'))
const pool=addr(1),controller=addr(2),from=(from,nonce)=>E.getCreateAddress({from,nonce})
const origin='https://prommx-2311a-preview.julenosinger.workers.dev'
const path='/api/public-pool/proofs'
const now=1800000000000,t=now/1000
const marketId=E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],
 ['Balanca.Position.v1',99901,pool,...release.tokens]))
function fixture(operation='swapAtomic',buy=false){
 const grant=E.id('local-only'),manifestHash=E.id('test')
 const names=['pool','proofs','controller','review','inert','mandate']
 const keys=roleNames.map(()=>new E.Wallet(E.hexlify(E.randomBytes(32))))
 const c={active:true,chain:99901,origin,proofPath:path,manifestHash,marketId,pool,controller,mandate:addr(3),guardian:addr(4),
  independentAccount:addr(5),proofs:from(pool,1),review:from(controller,1),inert:from(controller,2),priceCeiling:'90000000',
  hashes:Object.fromEntries(names.map(k=>[k,E.id(k)])),...Object.fromEntries(roleNames.map((r,i)=>[r,keys[i].address]))}
 const p=domain(c)
 const swap=operation==='swapAtomic',prime=operation==='prime',payer=addr(8),trader=prime?controller:payer
 const size=swap?'1000000000000000':'0'
 const q={chain:99901,manifestHash,pool,operation,trader,payer,buy,size,version:'13',
   maxIn:buy?'75000':size,minOut:swap&&!buy?'65000':size}
 const s={verified:true,chain:99901,amm:pool,mandate:c.mandate,proofs:c.proofs,marketId,manifestHash,hashes:{...c.hashes},
  ...p.roles,paused:false,stop:false,breaker:false,active:E.ZeroHash,pending:'0',roleEpoch:1,epoch:1,trader,revision:'13',
  block:{number:'0x70',timestamp:E.toQuantity(t),hash:E.id('header'),parentHash:E.id('previous')},
  nonce:'0',sequence:'8',lastObservation:t-60,expiry:'0',maxOrder:'0',supply:prime?'0':'1',bootstrapPrice:'0',
  maxSize:'5000000000000000',target:'40000000000000000',minInventory:'0',maxPosition:'100000000000000000',
  maxInventory:'50000000000000000',maxGrossExposure:'50000000000000000',maxSkew:'40000000000000000',
  dailyVolumeLimit:'20000000000000000',maxResidual:'50000000000000000',minMargin:'10000000',volumeDay:0,
  economicExposure:'40000000000000000',baseLedger:{available:'40000000000000000'},quote:{available:'2800000'}}
 const order={trader,buy,size,version:q.version,maxIn:q.maxIn,minOut:q.minOut,nonce:'0',sequence:'9',
  deadline:t+12,height:111,anchor:s.block.parentHash}
 const obs=i=>({user:c.independentAccount,market:marketId,next:9,size:'0',freeMargin:'10000000',observedAt:t-i,evidence:E.id('obs'+i)})
 const pair={info:obs(3),read:obs(1),firstHeight:1,nextHeight:2,firstBlock:E.id('a'),nextBlock:E.id('b'),sourceChain:999,asset:159}
 const prices=operation==='reconcileAtomic'?null:{price:70000000,book:E.id('book'),time:t-1,sourceBlock:pair.nextBlock,
  feed:{mark:70000000,oracle:70000000,depth:'1000000000000000000',time:t-1,spread:6,volatility:8,slippage:3,funding:0}}
 const challenge={order,pair,prices,state:s,expires:now+10000}
 const health={chain:99901,pool,ready:true,active:true,manifestHash,proofs:c.proofs,marketId,
  independentAccount:c.independentAccount,grant,operations:[operation],expires:now+60000}
 const env={PUBLIC_POOL_2311A:{health:async()=>health,prepare2311a:async()=>challenge}}
 const calls=[]
 roleNames.forEach((role,i)=>{
  env['PUBLIC_POOL_'+role.toUpperCase()]={async seal2311a({request,grant:g,challenge:round}){
   a.equal(g,grant);a.deepEqual(request,q);a.equal(round,challenge)
   calls.push(role)
   const x=messages(p,order,pair,prices,s)[role]
   return {grant,role,digest:x.digest,expiry:challenge.expires,signature:await keys[i].signTypedData(x.domain,x.types,x.value)}
  }}
 })
 function run(clock=()=>now){
  const body=JSON.stringify(q)
  const req=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','content-length':String(body.length)},body})
  return issue(req,env,c,clock)
 }
 return {c,q,s,challenge,health,env,calls,run}
}
for(const [operation,buy] of [['swapAtomic',true],['swapAtomic',false],['prime',false],['reconcileAtomic',false]]){
 test('2311A synthetic independent proof round '+operation+' buy='+buy,async()=>{
  const {c,q,calls,run}=fixture(operation,buy)
  const r=await run()
  a.equal(r.status,200)
  const body=await r.json()
  a.deepEqual(Object.keys(body).sort(),['data','manifestHash'])
  a.equal(body.manifestHash,c.manifestHash)
  const args=abi.decodeFunctionData(operation,body.data)
  a.equal(abi.encodeFunctionData(operation,args),body.data)
  a.equal(args[0].trader,q.trader)
  a.equal(String(args[0].minOut),q.minOut)
  a.deepEqual(calls,roleNames.slice(0,operation==='reconcileAtomic'?2:4))
 })
}
test('2311A no proof collection for stale inputs, wrong identity or risk failure',async()=>{
 const mutations=[x=>x.c.active=false,x=>x.q.pool=release.amm,x=>x.q.extra='url',x=>x.s.reporter=x.c.witness,
  x=>x.health.active=false,x=>x.health.pool=release.amm,x=>x.s.epoch++,x=>x.q.size='01',
  x=>x.challenge.pair.info.freeMargin='9999999',x=>x.challenge.order.nonce='2',x=>x.challenge.expires=now+4900,
  x=>x.challenge.prices.feed.oracle=64000000,x=>x.s.hashes.controller=E.id('wrong'),x=>x.s.paused=true,
  x=>x.challenge.pair.read.size='1',x=>x.s.quote.available='0',x=>x.challenge.order.minOut='1']
 for(const change of mutations){
  const f=fixture()
  change(f)
  const r=await f.run()
  a(!r.ok,String(change));a.equal(f.calls.length,0,String(change))
 }
})
test('2311A rejects mismatched key, expired observation or revoked grant after collection',async()=>{
 for(const issue of ['key','expired','revoked']){
  const f=fixture()
  const member=f.env.PUBLIC_POOL_VERIFIER,seal=member.seal2311a
  let at=now
  member.seal2311a=async request=>{
   const result=await seal(request)
   if(issue==='key')result.signature=E.Signature.from(E.Wallet.createRandom().signingKey.sign(result.digest)).serialized
   if(issue==='expired')at+=7000
   if(issue==='revoked')f.health.ready=false
   return result
  }
  const r=await f.run(()=>at)
  a.equal(r.status,409)
  a.deepEqual(await r.json(),{error:'POOL_PROOFS_UNAVAILABLE'})
  a.equal(f.calls.length,4)
 }
})
