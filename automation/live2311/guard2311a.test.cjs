'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const E=require('../../vault/node_modules/ethers')
const M=require('../../vault/lp2311-model.cjs')
const c=require('./ceremony2311a.cjs')
const prior=require('../v5/releases234.cjs').record(99901).input
const names=['controller','pool','mandate','proofs','review','inert']
function config(){
 const id=i=>E.getAddress('0x'+(i+100000).toString(16).padStart(40,'0'))
 const pins=Object.fromEntries([...names,'guardian','reporter','verifier','witness','reconciler','independentAccount'].map((k,i)=>[k,id(i)]))
 const marketId=E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],['Balanca.Position.v1',99901,pins.pool,...M.V.tokens]))
 return {...M.C,...pins,active:true,origin:'https://prommx-2311a-preview.julenosinger.workers.dev',marketId,
  manifestHash:E.id('sample'),priceCeiling:'100000000',hashes:Object.fromEntries(names.map(k=>[k,E.id(k)]))}
}
test('2311A validates all six bytecode pins, market id and independent account before opening any LP writes',()=>{
 const v=config(),ok=other=>M.enabled({...v,...other},v.origin)
 a(ok({}))
 for(const other of [{independentAccount:prior.account},{pool:M.V.amm},{inert:v.review},{marketId:E.id('wrong')},
  {witness:v.verifier},{priceCeiling:'200000001'},{priceCeiling:'0'},{bootstrapPrice:'70000000'},{proofPath:'/'},
  {hashes:{...v.hashes,review:v.hashes.inert}},{hashes:{...v.hashes,proofs:null}}])a.equal(ok(other),false)
 a.equal(M.enabled(v,M.C.origin),false)
 a.throws(()=>c.ceremony({...c.fixture(),independentAccount:prior.account}),/shared V5 risk account/)
})
test('2311A empty pool requires fresh opening. Withdrawal needs neither an opening nor live signers',()=>{
 const s={bootstrapPrice:0n,supply:0n}
 a.throws(()=>M.join(s,1000000000000000n,70000n),/POOL_RATIO/)
 const v=config()
 const pool={...s,controller:v.controller,account:v.guardian,paused:true,canExit:true,canJoin:false,currentRoles:false,
  supply:1000n,b:2000n,q:4000n,version:1n,time:20000n,user:{unlockedAt:19000n,shares:500n,earned:5n}}
 const detail=M.exit(pool,100)
 a.equal(detail.amount0,1000n);a.equal(detail.amount1,2000n);a.equal(detail.fee,5n)
 a.equal(M.plan(pool,detail,pool.time+30n).name,'exit')
 a.throws(()=>M.plan({...pool,canExit:false},detail,pool.time+30n),/LOCKED/)
})
test('2311A unprivileged wallet can redeem immediately without live proofs or LP margin',()=>{
 const cfg=config(),account=E.getAddress('0x'+'cd'.repeat(20))
 const now=10000n,position={account,controller:cfg.controller,canJoin:false,canExit:true,
  currentRoles:false,paused:true,validThrough:0n,bootstrapPrice:0n,supply:8000n,b:4000n,q:8000n,
  time:now,version:2n,user:{unlockedAt:0n,shares:4000n,earned:123n}}
 for(const n of [25,50,75,100]){
  const detail=M.exit(position,n)
  const p=M.plan(position,detail,now+30n)
  a.equal(p.tx.from,account)
  a.equal(p.tx.to,cfg.controller)
  a.deepEqual(p.args,[BigInt(n)*40n,BigInt(n)*20n,BigInt(n)*40n,2n,now+30n])
  a.equal(p.name,'exit')
  a.equal(detail.fee,123n)
  a.throws(()=>M.plan(position,{...detail,fee:124n},now+30n),/POSITION/)
 }
 const detail=M.exit(position,100)
 a.throws(()=>M.plan(position,{...detail,shares:4002n,amount0:2001n,amount1:4002n},now+30n),/POSITION/)
 a.throws(()=>M.plan({...position,canExit:false},detail,now+30n),/LOCKED/)
})
