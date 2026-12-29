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
test('unknown vetoes are not transport failures',()=>{
 a(!M.transient(Error('QUOTE_UNAVAILABLE')))
 a(M.transient(Object.assign(Error('QUOTE_UNAVAILABLE'),{category:'transport'})))
})
// Exercise the same review.js source in the ordinary repository and
// in the disposable overlay build. No provider or external network.
function harness(){
 const src=require('node:path').join(__dirname,'../../review.js')
 let code=require('node:fs').readFileSync(src,'utf8')
 if(!code.includes('readGuard:true'))require('./review-overlay.cjs')((file,from,to)=>{
  if(file!=='../review.js')return
  a.equal(code.split(from).length,2)
  code=code.replace(from,()=>to)
 },'intent239-ui.cjs')
 const nodes={},at={ms:0}
 function element(){
  return {dataset:{},setAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false},
   children:[],append(...rows){this.children.push(...rows)},replaceChildren(){this.children=[]},
   querySelector:q=>nodes[q]??=element()}
 }
 const wallet={},document={createElement:element,body:element(),documentElement:{lang:"en"}}
 const ui=require('node:vm').runInNewContext(code+'\nTxReview',{document,window:{ethereum:wallet},setTimeout(fn,ms){a.equal(ms,45000);at.warn=fn;return fn},clearTimeout(){at.warn=null},
  Date:{now:()=>at.ms},setInterval(fn){at.tick=fn;return fn},clearInterval(fn){if(fn===at.tick)at.tick=null}})
 async function step(now){at.ms=now;at.tick?.();await flush();at.tick?.()}
 return {ui,nodes,step,wallet,warn:()=>at.warn(),show(opt){
  return ui.ask({watch:M.monitor({until:12000,deadline:180000,clock:()=>at.ms,cooldown:()=>0,
   valid:()=>true,jitter:()=>0,...opt}),rows:{Amount:'1'},expires:180000,data:{},label:'Sign intent',valid:()=>true})
 }}
}
test('dialog holds its rows on a 409 and automatically wakes at zero',async()=>{
 const {ui,nodes,show,step}=harness()
 const answer=show({error:Object.assign(Error('QUOTE_NO_MARKET'),{category:'candles',retryMs:26000}),
  read:async()=>({same:true,until:38000})})
 a(nodes['#txConfirm'].disabled)
 const row=nodes.dl.children[1]
 nodes['#txConfirm'].onclick()
 await step(26000)
 a(nodes['#txConfirm'].disabled)
 await step(26200)
 a.equal(nodes.dl.children[1],row)
 a.equal(await answer,ui.refresh)
 a(nodes['#txConfirm'].hidden)
})
test('changed terms cannot resolve the old consent as true',async()=>{
 const {ui,nodes,show,step}=harness()
 const answer=show({read:async()=>({same:false,until:24000})})
 await step(12000)
 a.match(nodes['#txConfirm'].textContent,/Review updated/)
 nodes['#txConfirm'].onclick()
 a.equal(await answer,ui.refresh)
})
test('cancel is available through checking and sealed at delivery',async()=>{
 for(const seal of [false,true]){
  const {ui,nodes,show}=harness()
  let cancelled=false
  const answer=show({cancel(){cancelled=true}})
  nodes['#txConfirm'].onclick()
  a.equal(await answer,true)
  a(!nodes['#txCancel'].hidden)
  if(seal)ui.seal()
  nodes['#txCancel'].onclick()
  a.equal(cancelled,!seal)
 }
})
test('a running review expires automatically at 180 seconds',async()=>{
 const {nodes,show,step}=harness()
 const answer=show({})
 await step(180000)
 a.equal(await answer,false)
 a(nodes['#txConfirm'].hidden)
 a.match(nodes['[role=status]'].textContent,/expired/)
})

for(const late of [false,true])test('discard pending signature '+(late?'after':'before')+' 45s keeps the lock and blocks delivery',async()=>{
 const {ui,nodes,show,wallet,warn}=harness()
 let cancelled=0,posts=0,reply
 const answer=show({cancel:()=>cancelled++})
 nodes['#txConfirm'].onclick()
 a.equal(await answer,true)
 wallet.request=()=>new Promise(r=>{reply=r})
 const pending=ui.handoff(wallet,{method:'eth_signTypedData_v4'}).then(()=>posts++)
 if(late)warn()
 a.equal(nodes['#txCancel'].hidden,false)
 nodes['#txCancel'].onclick()
 if(!late)warn()
 a.match(nodes['[role=status]'].textContent,/Delivery cancelled/)
 a.equal(cancelled,1)
 a.throws(()=>ui.start('Second review'),/open review/)
 nodes['#txCancel'].onclick()
 reply('discard')
 await a.rejects(pending,/Nothing sent/)
 a.equal(posts,0)
 ui.start('New review')
 ui.close()
})
test('pending token transaction remains under wallet control',async()=>{
 const {ui,nodes,show,wallet}=harness()
 let cancelled=0,reply
 const answer=show({cancel:()=>cancelled++})
 nodes['#txConfirm'].onclick()
 a.equal(await answer,true)
 wallet.request=()=>new Promise(r=>{reply=r})
 const result=ui.handoff(wallet,{method:'eth_sendTransaction'})
 a.equal(nodes['#txCancel'].hidden,true)
 nodes['#txCancel'].onclick()
 const hash='0x'+'ab'.repeat(32)
 reply(hash)
 a.equal(await result,hash)
 a.equal(cancelled,0)
 ui.close()
})

test('mobile buy review, 16s delay, mixed read failures keep prior terms blocked',async()=>{
 const {ui,nodes,step:advance,show}=harness()
 let calls=0,release,now=0,blockedUntil=0
 const step=t=>advance(now=t)
 const start=9300
 const answer=show({until:start-44,cooldown:()=>Math.max(0,blockedUntil-now),read:()=>{calls++;return new Promise((resolve,reject)=>{release={resolve,reject}})}})
 const row=nodes.dl.children[1],go=nodes['#txConfirm']
 // Job 162190994655, reads 6-10. Offsets, durations and retry hints in milliseconds.
 const trace=[[0,1255,2000],[3800,287,3000],[7400,1220,9000],[17800,1212,13000],[37000,1332,13000]]
 for(const [i,[offset,ms,retryMs]] of trace.entries()){
  await step(start+offset)
  a.equal(calls,i+1)
  await step(start+offset+ms)
  const [code,category]=i<2?['UNAVAILABLE','transport']:['THROTTLED','rpc']
  blockedUntil=now+Math.max(retryMs,Math.min(30000,(i<2?900:2200)*2**i))
  release.reject(Object.assign(Error('QUOTE_'+code),{category,retryMs}))
  await flush()
  await step(start+offset+ms)
  a(go.disabled);a.equal(nodes.dl.children[1],row)
  if(i===1){await step(16000);a(go.disabled);go.onclick()}
 }
 await step(start+68381)
 a(go.disabled);a.equal(calls,5)
 // Hypothetical recovery following the observed trace. Never accept old consent.
 await step(start+68400)
 a.equal(calls,6)
 release.resolve({until:start+79400,same:false})
 await flush()
 await step(start+68405)
 a.match(go.textContent,/Review updated/)
 go.onclick()
 a.equal(await answer,ui.refresh)
})
for(const mixed of [false,true])test('bounded read budget, mixed='+mixed,async()=>{
 let calls=0,state
 const f=fixture({read:async()=>{
  calls++
  if(mixed&&calls%2)throw Object.assign(Error('QUOTE_NO_MARKET'),{category:'candles'})
  throw Object.assign(Error('QUOTE_THROTTLED'),{category:'rpc'})
 }})
 for(let t=12000;t<179000;t+=200)state=await f.at(t)
 a.match(state.end,/Recovery stopped/)
 a.equal(calls,mixed?7:5)
})
