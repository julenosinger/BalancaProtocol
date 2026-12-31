'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {bind02,url}=require('./http02.cjs')
const {number,balance}=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const req=(u=url,o={})=>new Request(u,{credentials:'omit',...o})
// Test only. Expected values from the closed activation archive.
const input=()=>({block:{number:number+1,time:Math.floor(Date.now()/1000),hash:'0x'+'12'.repeat(32),base:500000000n},
 providers:['PUBLICNODE','DRPC'],prices:[500000000n,500000000n],balance:{...balance},pending:balance.nonce})
test('02 archive projection only, immutable, no offer, single use',async()=>{
 const x=input(),read=bind02(x)
 x.prices[1]=999999999n
 const r=read(req())
 a.equal(r.status,200)
 a.equal(r.headers.get('cache-control'),'no-store')
 a.deepEqual(await r.json(),{scope:'READ_ONLY_02',chain:99901,blockNumber:number+1,
  feeSell:'365802500000000',feeBuy:'40596',gasSell:'341853500000000',gasBuy:'375504000000000',
  writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false})
 a.equal(read(req()).status,409)
})
test('02 maximum of paired prices matches second historical pair',async()=>{
 const x=input()
 x.prices[1]=500050000n
 const r=await bind02(x)(req()).json()
 a.deepEqual([r.feeSell,r.feeBuy,r.gasSell,r.gasBuy],['365839080250000','40600','341887685350000','375541550400000'])
})
test('02 route and credentials closed',()=>{
 for(const q of [req(url+'?offer=1'),req('https://other.invalid/intent/fees'),req(url,{method:'POST'}),
  req(url,{headers:{x:'1'}}),req(url,{signal:AbortSignal.abort()}),new Request(url),{}])
  a.equal(bind02(input())(q).status,403)
})
test('02 fail closed for stale, state, sources and gas',async()=>{
 for(const mutate of [x=>x.block.time-=15,x=>x.pending=Number(balance.nonce)+1,x=>x.providers.fill('DRPC'),x=>x.prices[0]=0n]){
  const x=input()
  mutate(x)
  const r=bind02(x)(req())
  a.equal(r.status,409)
  a.deepEqual(await r.json(),{error:'UNVERIFIED'})
 }
})
