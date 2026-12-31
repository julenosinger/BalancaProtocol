'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {schedule,compiler,testnetCadence}=require('./readers-state.cjs')
const C=require('../../chain.cjs'),{create}=require('../../../multi/reads.js')
// Unit fixtures only. Exercise the actual batching primitives. No Worker
// attestation, time-based availability or price is derived from this test.
const net={rpcURL:'https://testnet-rpc.elysium.kinetiq.xyz',chain:99801,family:'Elysium'}
async function round(testnet,defect){
 const chain=testnet?99801:99901
 const p={network:testnet?'testnet':'mainnet',chain},signal=new AbortController().signal
 const b={number:'0x50',hash:'head',parentHash:'parent',timestamp:'0x12',baseFeePerGas:'0x2'}
 const cp={height:71,hash:'known'},frames={primary:[],secondary:[],alternate:[]}
 const check=(x,k)=>{if(!x)throw Error(k)}
 let time=0
 const now=()=>time,sleep=async ms=>{time+=ms}
 frames.starts=[]
 const direct=(_,primary,s,drpc)=>{
  const name=primary?'primary':drpc?'secondary':'alternate'
  const send=async(url,body)=>{
   const batch=[].concat(body)
   frames[name].push(batch.map(x=>x.method))
   frames.starts.push(time)
   const data=batch.map(({method,params,id})=>{
    let result='0x01'
    if(method==='eth_chainId')result=chain
    if(method==='eth_getBlockByNumber'){
     if(params[0]==='0x47')result={number:'0x47',hash:defect==='pin'?'invalid':cp.hash}
     else if(params[0]==='finalized')result={number:defect==='final'?'0x31':'0x49',hash:'final'}
     else if(params[0]==='0x4f')result={number:'0x4f',hash:defect==='parent'?'bad':'parent'}
     else{
      result={...b}
      if(params[0]===b.number&&((drpc&&defect==='fork')||primary&&defect==='reorg'))result.hash='fork'
     }
    }
    return {id,result,jsonrpc:'2.0'}
   })
   return Array.isArray(body)?data:data[0]
  }
  const transport=testnet?testnetCadence(send,s,net,now,sleep):send
  const pool=create(transport,{now,sleep,spacing:testnet?550:0,capacity:1})(
   testnet?net:{rpcURL:'https://unit.invalid',chain,family:'Elysium'},s,'verify')
  const read=primary&&!testnet?pool:C.bounded(pool,s)
  return async(m,args=[])=>{
   if(drpc&&defect==='secondary'&&args[0]===b.number)throw Error('SECONDARY_TRANSPORT')
   return read(m,args)
  }
 }
 const canonical=async(read,h)=>check((await read('eth_getBlockByNumber',[h.number,false])).hash===h.hash,'REORG')
 const anchor=async(read,network,h)=>{
  const out=await Promise.all([...[1,2,3,4].map(i=>read('eth_call',[{to:'arb',data:String(i)},h.number])),
    read('eth_getBlockByNumber',['0x4f',false])])
  check(out.at(-1).hash===h.parentHash,'ARBSYS_FORK')
 }
 const S={async state(p,{direct:read}){
  const [h]=await Promise.all([read('eth_getBlockByNumber',['latest',false]),read('eth_chainId')])
  await Promise.all(['a','b','c'].map(x=>read('eth_getCode',[x,h.number])))
  await canonical(read,h)
  await Promise.all([read('eth_getBlockByNumber',[h.number,false]),read('eth_getCode',['multi',h.number]),
   read('eth_call',[{to:'multi',data:'group'},h.number])])
  await canonical(read,h)
  return {block:h,verified:true,paused:false}
 }}
 const snapshot=schedule({direct,S,C:{bounded:C.bounded,canonical},anchor,check,hash:Boolean,fresh:()=>{}})
 await snapshot(p,cp,'trader',signal,false)
 return frames
}
test('retain 21 logical Testnet reads and both finality pins within seven paced groups',async()=>{
 a.equal(typeof compiler(),'function')
 const x=await round(true)
 a.deepEqual(x.primary.map(r=>r.length),[3,3,3,3,3,3,3])
 a.equal(x.primary.flat().filter(v=>v==='eth_getBlockByNumber').length,10)
 a.equal(x.secondary.length+x.alternate.length,0)
 a.equal(x.starts[0],0)
 for(const [i,t] of x.starts.entries()){
  if(i)a.ok(t-x.starts[i-1]>=505)
  a.ok(x.starts.filter(k=>k<=t&&k>t-1000).length<=2)
 }
 a.ok(x.starts.at(-1)<=3300)
})
test('the extra aggregate header uses the pinned independent mainnet origin',async()=>{
 const x=await round(false)
 a.equal(x.primary.flat().length,16)
 a.equal(x.secondary.flat().length,5)
 a.equal(x.alternate.length,0)
 const fallback=await round(false,'secondary')
 a.equal(fallback.primary.flat().length,17)
 a.equal(fallback.alternate.flat().length,4)
})
test('a wrong pin, fork, insufficient finality or wrong ArbSys parent remains terminal',async()=>{
 for(const chain of [false,true]){
  await a.rejects(round(chain,'pin'),/GENESIS_REORG/)
  await a.rejects(round(chain,'final'),/GENESIS_REORG/)
  await a.rejects(round(chain,'parent'),/ARBSYS_FORK/)
  await a.rejects(round(chain,'reorg'),/REORG/)
 }
 await a.rejects(round(false,'fork'),/REORG/)
})
test('06 preserves one in-flight slot, slows on provider errors and rejects a foreign endpoint',async()=>{
 let t=0,active=0
 const starts=[],c=new AbortController(),signal=c.signal
 const send=async()=>{
  a.equal(++active,1)
  starts.push(t)
  await Promise.resolve()
  active--
  return starts.length===2?{error:{code:-32017}}:{result:'OK'}
 }
 const fn=testnetCadence(send,signal,net,()=>t,async ms=>{t+=ms})
 const call=()=>fn(net.rpcURL,{},signal)
 await Promise.all([call(),call(),call(),call()])
 a.deepEqual(starts,[0,505,1555,2605])
 a.throws(()=>testnetCadence(send,signal,{...net,chain:99901}),/RPC_DENIED/)
 await a.rejects(fn('https://unit.invalid',{},signal),/RPC_DENIED/)
 await a.rejects(fn(net.rpcURL,[{},{},{},{}],signal),/RPC_DENIED/)
 t=1
 await a.rejects(call(),/CLOCK/)
 c.abort()
 await a.rejects(call(),/TIMEOUT/)
 a.equal(starts.length,4)
})
test('06 propagates Retry-After through the unchanged read queue and checks cancellation after sleeping',async()=>{
 let t=0,calls=0
 const c=new AbortController(),signal=c.signal
 const send=async()=>{
  calls++
  throw Object.assign(Error('RPC_UNAVAILABLE'),{status:429,retryAfter:'17'})
 }
 const transport=testnetCadence(send,signal,net,()=>t,async ms=>{t+=ms;c.abort()})
 const pool=create(transport,{now:()=>t,sleep:async ms=>{t+=ms},random:()=>0,capacity:1})(net,signal,'verify')
 await a.rejects(pool('eth_chainId'),/retry in 17s/)
 await a.rejects(transport(net.rpcURL,{},signal),/TIMEOUT/)
 a.equal(calls,1)
})
