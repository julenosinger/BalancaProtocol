'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {schedule,compiler}=require('./readers-state.cjs')
const C=require('../../chain.cjs'),{create}=require('../../../multi/reads.js')
// Unit fixtures only. Exercise the actual batching primitives. No Worker
// attestation, time-based availability or price is derived from this test.
async function round(testnet,defect){
 const chain=testnet?99801:99901
 const p={network:testnet?'testnet':'mainnet',chain},signal=new AbortController().signal
 const b={number:'0x50',hash:'head',parentHash:'parent',timestamp:'0x12',baseFeePerGas:'0x2'}
 const cp={height:71,hash:'known'},frames={primary:[],secondary:[],alternate:[]}
 const check=(x,k)=>{if(!x)throw Error(k)}
 const direct=(_,primary,s,drpc)=>{
  const name=primary?'primary':drpc?'secondary':'alternate'
  const send=async(url,body)=>{
   const batch=[].concat(body)
   frames[name].push(batch.map(x=>x.method))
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
  const pool=create(send,{spacing:0,capacity:1})({rpcURL:'https://unit.invalid',chain,family:'Elysium'},s,'verify')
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