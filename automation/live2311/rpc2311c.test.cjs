'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers'),c=require('../live239/release.json')
const {snapshot,matches,request,anchor,classify,message,archive,Reader}=require('../../vault/rpc2311c.cjs')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const data='0x7ecebe0000000000000000000000000001de545e8fea5ecaab78ec2c09e6d98117f7687d'
const q={jsonrpc:'2.0',id:1,method:'eth_call',params:[{to:c.router,data},'0x1f34a8b']}
const url=c.rpc[0],hash='0x'+'ab'.repeat(32),tip={number:123,timestamp:Math.floor(Date.now()/1000),hash}
const mock=(source,head=tip)=>({source,send:async()=>99901,getBlock:async()=>head})
const ctx={c,owner,providers:[mock('https://elysium.drpc.org'),mock(url)]}
const state=()=>({nonce:4n,marketNonce:7n,block:123,anchor:hash,balance:6n,allowance:5n,gas:1n,trader:owner,paused:false})
function response(t,run){
 const previous=global.fetch
 t.after(()=>{global.fetch=previous})
 let calls=0
 global.fetch=async(u,o)=>{calls++;a.equal(u,url);a.deepEqual(JSON.parse(o.body),q);return run(calls)}
 return ()=>calls
}
test('owner calldata is exactly release ABI nonces(address)',()=>{
 a.equal(require('../../vault/intent239.cjs').iface.encodeFunctionData('nonces',[owner]),data)
 a.equal(c.router,q.params[0].to)
})
test('explicit 32-byte zero is valid',async t=>{
 response(t,()=>Response.json({id:1,jsonrpc:'2.0',result:E.ZeroHash}))
 a.equal((await request(url,q)).result,E.ZeroHash)
})
test('missing nonce cannot be coerced into a usable zero',async t=>{
 const n=response(t,()=>Response.json({id:1,jsonrpc:'2.0',result:'0x'}))
 await a.rejects(request(url,q),/RPC_NONCE/);a.equal(n(),1)
})
test('mismatching id cannot be accepted',async t=>{
 response(t,()=>Response.json({id:2,jsonrpc:'2.0',result:E.ZeroHash}))
 await a.rejects(request(url,q),/RPC_RESPONSE/)
})
test('exact historical RPC error classified before Ethers wrapping',async t=>{
 const previous=global.fetch
 t.after(()=>{global.fetch=previous})
 let calls=0
 global.fetch=async()=>{calls++;return Response.json({id:1,jsonrpc:'2.0',error:{code:-32000,message:'historical state abc is not available'}})}
 const n=()=>calls
 const p=new Reader(url,c)
 try{await a.rejects(p.call({...q.params[0],blockTag:q.params[1]}),e=>e.message==='RPC_ARCHIVE'&&e.source==='PublicNode')}finally{p.destroy()}
 a.equal(n(),1)
})
test('no transaction or signature method enters retry queue',async t=>{
 const n=response(t,()=>{throw Error('unexpected')})
 for(const method of ['eth_sendRawTransaction','eth_sendTransaction','eth_signTypedData_v4','personal_sign'])
  await a.rejects(request(url,{...q,method}),/RPC_SCOPE/)
 a.equal(n(),0)
})
test('provider lag gets one retry and same block',async t=>{
 const n=response(t,k=>Response.json({id:1,jsonrpc:'2.0',...(k===1?{error:{code:-32000,message:'header not found'}}:{result:E.toBeHex(4n,32)})}))
 a.equal(BigInt((await request(url,q)).result),4n);a.equal(n(),2)
})
test('real revert never retried or treated as infrastructure failure',async t=>{
 const n=response(t,()=>Response.json({id:1,jsonrpc:'2.0',error:{code:3,message:'execution reverted',data:'0x1234'}}))
 await a.rejects(request(url,q),/RPC_REVERT/);a.equal(n(),1)
})
test('different canonical hashes block review',async()=>{
 await a.rejects(anchor([ctx.providers[0],mock(url,{...tip,hash:'0x'+'cd'.repeat(32)})],c),/RPC_DIVERGENCE/)
})
test('duplicate upstream cannot vote twice',async()=>{
 await a.rejects(anchor([mock(url),mock(url)],c),/RPC_INDEPENDENCE/)
})
test('same-block state agreement is mandatory on all financial fields',async()=>{
 a.deepEqual(await snapshot(ctx,false,state),state())
 for(const k of ['nonce','marketNonce','allowance','gas','balance']){
  await a.rejects(snapshot(ctx,false,p=>({...state(),...(p.source===url?{[k]:22n}:{})})),/RPC_DIVERGENCE/)
 }
})
test('both nonces and funding checked after wallet returns',()=>{
 const i={maxIn:'5',nonce:'4',marketNonce:'7'}
 matches(state(),i)
 for(const k of ['nonce','marketNonce','balance','allowance'])a.throws(()=>matches({...state(),[k]:0n},i))
})
test('archive discovery uses two independent historical sources',async()=>{
 const r=await archive(ctx,{stage:'DELIVERY_UNCERTAIN'},async({providers},row)=>{
  a.deepEqual(providers.map(p=>p.source),['https://elysium.drpc.org',c.rpc[1]])
  return row
 })
 a.equal(r.stage,'DELIVERY_UNCERTAIN')
})
test('localized review errors do not leak wallet or calldata',()=>{
 a.match(message({message:'RPC_ARCHIVE',source:'PublicNode',data},true),/PublicNode/)
 a.doesNotMatch(message({message:'RPC_ARCHIVE',source:'PublicNode',data},true),/0x/)
 a.equal(classify(403,{message:'Archive requests require a personal token.'}),'ARCHIVE')
})
test('429 establishes cooldown without immediate retry',async t=>{
 const n=response(t,()=>Response.json({error:{code:-32017}},{status:429,headers:{'Retry-After':'3'}}))
 for(let i=0;i<2;i++)await a.rejects(request(url,q),/RPC_THROTTLED/)
 a.equal(n(),1)
})

test('responses detached from the selected block cannot authorize',async()=>{
 await a.rejects(snapshot(ctx,true,async()=>{
  const s=state();s.anchor='0x'+'ff'.repeat(32)
  return s
 }),/RPC_DIVERGENCE/)
})
test('no arbitration on a conflicting nonce, code or EVM exception',async()=>{
 for(const err of ['RPC_NONCE','RPC_REVERT','RELEASE','RPC_DIVERGENCE']){
  let reads=0
  await a.rejects(snapshot(ctx,false,async p=>{
   reads++
   if(p.source===url)throw Object.assign(Error(err),{source:'PublicNode'})
   return state()
  }),new RegExp(err))
  a.equal(reads,2)
 }
})

test('range endpoints are inclusive, with no skipped or duplicated log',async()=>{
 const {eventWindow}=require('../../vault/rpc2311c.cjs')
 const query={source:'https://elysium.drpc.org',getLogs:async({fromBlock,toBlock})=>{
  a.equal(toBlock-fromBlock+1,100)
  return [{blockNumber:fromBlock,removed:false},{blockNumber:toBlock,removed:false}]
 }}
 const out=await eventWindow(query,c,tip,24,[{}])
 a.deepEqual(out[0].map(l=>l.blockNumber),[24,123])
 await a.rejects(eventWindow(query,c,{...tip,number:1001},1,[{}]),/RPC_RANGE/)
})
test('removed or out of window logs block cursor advancement',async()=>{
 const {eventWindow}=require('../../vault/rpc2311c.cjs')
 for(const l of [{blockNumber:124},{blockNumber:22},{blockNumber:60,removed:true}]){
  const query={source:c.rpc[1],getLogs:async()=>[l]}
  await a.rejects(eventWindow(query,c,tip,24,[{}]),/RPC_LOG/)
 }
})
