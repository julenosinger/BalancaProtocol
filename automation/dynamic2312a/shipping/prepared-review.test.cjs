'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {prepare}=require('./prepared-review.cjs')
const {height,position}=require('./pool-state.cjs')
test('One preparation binds a single fresh observation to the four proofs and the requested direction',async()=>{
 let reads=0,now=5000,fees=0
 const frame={validUntil:12n}
 const service={async prepareAdmission(){
  reads++
  return {frame,async review(p){a.deepEqual(p.f,frame);a.equal(p.sig.length,4);return 'checked'}}
 }}
 const args={clock:()=>now,draft:{kind:'swap',action:{buy:false,size:1n},order:{buy:false,size:1n}},
  service,checkSession:async()=>{},kind:'swap',buy:false,size:1n,fees:async()=>++fees,
  proofs:async({frame})=>({frame,sig:[1,2,3,4]})}
 const admission=await prepare(args)
 a.equal((await admission.consume()).review,'checked')
 await a.rejects(admission.consume(),/Consumed/)
 await a.rejects(prepare({...args,buy:true}),/REQUEST/)
 a.equal(reads,1);a.equal(fees,1)
 await a.rejects(prepare({...args,proofs:async()=>({frame:{...frame,extra:true},sig:[]})}),/Evidence changed/)
 await a.rejects(prepare({...args,proofs:async()=>({frame,sig:[1,2,3]})}),/UNVERIFIED/)
 const slow=await prepare(args)
 now=11500
 await a.rejects(slow.consume(),/Expired/)
})
test('Common height tolerates one advancing tip but rejects forks, age and future blocks',async()=>{
 const hash='0x'+'12'.repeat(32),next='0x'+'13'.repeat(32)
 const head=(number,hash,timestamp=42)=>({rpc:{getBlock:async()=>({number,hash,timestamp})}})
 const pin=(n,t=43000)=>height([head(21,hash),n],()=>t)
 a.deepEqual(await pin(head(22,next)),{height:21,hash})
 await a.rejects(pin(head(21,next)),/FORK/)
 await a.rejects(pin(head(22,next),57000),/STALE/)
 await a.rejects(pin(head(22,next,44)),/STALE/)
 const v=position({at:{blockTag:21},block:hash,x:5n,y:8n,shares:1n,supply:3n,fee:10n,paused:true})
 a.match(v.balances,/Redeemable 0.000000000000000001 WHYPE \+ 0.000002 USDC/)
 a.match(v.balances,/paused/)
})
test('Price observation overlaps the draft and frame, shares no mutable values and skips LP',async()=>{
 const {planWithFees}=require('./prepared-review.cjs')
 let count=0,done
 const fees=()=>{count++;return new Promise(resolve=>{done=resolve})}
 const pending=await planWithFees(async()=>{a.equal(count,1);return 'first'},'swap',true,1n,0n,fees)
 a.equal(pending.draft,'first')
 done({block:12n})
 a.deepEqual(await pending.header,{block:12n})
 const second=await planWithFees(async(k,b,s,c,copy)=>{
  const v=await copy();v.block=37n;return 1
 },'swap',true,1n,0n,()=>pending.header)
 a.equal((await second.header).block,12n)
 await planWithFees(async()=>1,'join',false,1n,2n,fees)
 a.equal(count,1)
})
