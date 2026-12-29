'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const M=require('../../vault/modal2312a.cjs')
const flush=async()=>{for(let n=0;n<10;n++)await Promise.resolve()}
function fixture(overrides={}){
 let time=0,reads=0,alive=true
 const cfg={until:12000,deadline:180000,clock:()=>time,cooldown:()=>0,jitter:()=>0,
  valid:()=>alive,cancel:()=>{alive=false},read:async()=>{reads++;return {until:time+12000,same:true}},...overrides}
 const dialog=M.monitor(cfg)
 return {dialog,count:()=>reads,cfg,
  async at(t){time=t;dialog.tick();await flush();return dialog.tick()}}
}
for(const seconds of [5,12,16,35,60,120,180])test('modal clock with '+seconds+' seconds of review',async()=>{
 const f=fixture()
 let state
 for(let ms=0;ms<=seconds*1000;ms+=200){
  state=await f.at(ms)
  a(!state.reprice)
  a.equal(state.confirm,undefined)
  if(state.ready)a(state.remaining>0)
  if(state.blocked)a(!state.clock.includes('in 0s'))
 }
 if(seconds===180)a.match(state.end,/expired/)
 else a(!state.end)
 a.equal(f.count(),Math.floor(Math.min(seconds,179)/12))
})
test('throttle and candles automatically recover with Retry-After, without another click',async()=>{
 let calls=0
 const f=fixture({error:Object.assign(Error('QUOTE_THROTTLED'),{retryMs:41000}),read:async()=>{
  if(++calls===1)throw Object.assign(Error('QUOTE_NO_MARKET'),{category:'candles',retryMs:21000})
  return {until:75000,same:true}
 }})
 a.match((await f.at(41000)).clock,/1s/)
 a.equal(calls,0)
 a.match((await f.at(41100)).notice,/candles/)
 a.equal(calls,1)
 a((await f.at(62100)).blocked)
 a((await f.at(62200)).reprice)
 a.equal(calls,2)
})
test('cancel ignores late result and never starts another read',async()=>{
 let finish,calls=0
 const f=fixture({read:()=>{calls++;return new Promise(r=>{finish=r})}})
 a((await f.at(12000)).blocked)
 a((await f.at(16000)).blocked)
 f.dialog.cancel()
 finish({until:30000,same:true})
 a.match((await f.at(18000)).end,/cancelled/)
 a.equal(calls,1)
})
test('updated terms can only lead to a separate review action until explicit consent',async()=>{
 const f=fixture({read:async()=>({until:24000,same:false})})
 const s=await f.at(12000)
 a(s.changed);a(!s.confirm)
 a((await f.at(22000)).blocked)
})
test('recovery terminates on exhaustion or a hint past deadline',async()=>{
 const f=fixture({error:Error('QUOTE_BUSY'),read:async()=>{throw Error('QUOTE_NO_MARKET')}})
 for(let ms=0;ms<60000;ms+=1000)await f.at(ms)
 a.match((await f.at(61000)).end,/Recovery stopped/)
 const far=fixture({error:Object.assign(Error('QUOTE_BUSY'),{retryMs:250000})})
 a((await far.at(1)).end);a.equal(far.count(),0)
})
test('policy, identity, signer, chain and integrity failures never auto recover',()=>{
 for(const message of ['FEE_POLICY','QUOTE_INCONSISTENT','SIGNATURE','NONCE_CHANGED','RPC_REORG','ACCOUNT','GAS_REVIEW','DELIVERY_UNCERTAIN','QUOTE_COVERAGE','MARKET'])
  a(!M.transient(Error(message)))
 for(const category of ['integrity','unsupported','market-absent','paused','divergence'])
  a(!M.transient(Object.assign(Error('QUOTE_NO_MARKET'),{category})))
})
test('post-wallet price read is bounded and requires repeated state verification',async()=>{
 let now=35000,calls=0
 const args={valid:()=>true,clock:()=>now,cooldown:()=>0,jitter:()=>0,until:300000,stage(){},sleep:async n=>{now+=n},
  check:async()=>{
   if(!calls++)throw Object.assign(Error('QUOTE_NO_MARKET'),{retryMs:16000})
   return 64000
  }}
 const r=await M.afterWallet(args)
 a.equal(r.repeat,true);a.equal(r.value,64000);a(now>=51000);a.equal(calls,2)
 calls=0
 await a.rejects(M.afterWallet({...args,until:now+24000}),/QUOTE_NO_MARKET/)
 a.equal(calls,1)
 calls=0
 await a.rejects(M.afterWallet({...args,check:async()=>{calls++;throw Error('NEW_REVIEW')}}),/NEW_REVIEW/)
 a.equal(calls,1)
})
