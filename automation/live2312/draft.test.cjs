'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {combine}=require('../../vault/draft2312.cjs')
const M=require('../../vault/lp2311-model.cjs')
const fee=684608283000000n,one=10n**15n,cap=5n*one
const price=budget=>({budget,buy:false,size:budget-fee,minOut:1n,reference:(budget-fee)/1000000000n,poolFee:1n})
test('two same-side draft budgets pay a single accepted fee and keep total base',()=>{
 const p=combine(one,one,fee,false,price,cap)
 a.equal(p.total,1315391717000000n)
 a.equal(p.total-fee,2n*(one-fee))
 a.equal(p.saved,fee)
})
for(const [name,f] of Object.entries({
 cap:()=>combine(4n*one,4n*one,fee,false,price,cap),
 side:()=>combine(one,one,fee,true,price,cap),
 economics:()=>combine(one,one,fee,false,n=>({...price(n),reference:4n}),cap),
 dust:()=>combine(fee,one,fee,false,price,cap),
 negative:()=>combine(-1n,one,fee,false,price,cap),
 overrun:()=>combine(one,one,fee,false,n=>({...price(n),budget:n+1n}),cap)
}))test('draft refuses '+name,()=>a.throws(f))
const lp={supply:4n,b:4000000000000n,q:260n,capB:5000000000000n,capQ:500n,wallet:[2000000000000n,130n],
 user:{shares:4n,earned:7n,unlockedAt:0n},time:5n,version:9n,account:'0x'+'1'.repeat(40),controller:'0x'+'2'.repeat(40),
 canJoin:false,canExit:true,paused:true,currentRoles:false}
test('public bilateral MAX agrees in both directions',()=>{
 a.deepEqual(M.input(lp,0,lp.wallet[0]),M.input(lp,1,lp.wallet[1]))
 a.equal(M.maximum(lp).shares,2n)
 a.throws(()=>M.plan(lp,M.maximum(lp),55n),/JOIN_UNAVAILABLE/)
})
for(const percent of [25,50,75,100])test('pro-rata exit while paused without proof '+percent,()=>{
 const v=M.exit(lp,percent),shares=BigInt(percent/25)
 a.deepEqual(M.plan(lp,v,55n).args,[shares,shares*10n**12n,shares*65n,9n,55n])
 a.equal(v.fee,7n)
 a.throws(()=>M.plan({...lp,canExit:false},v,55n))
 a.throws(()=>M.plan(lp,{...v,shares:5n},55n))
 a.throws(()=>M.plan(lp,{...v,fee:8n},55n))
})
