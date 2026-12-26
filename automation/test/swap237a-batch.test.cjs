'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {Interface}=require('../../vault/node_modules/ethers')
const {reader}=require('../v5/runtime234.cjs')
const {record}=require('../v5/releases234.cjs')
const {address}=require('../group.cjs')
const {open}=require('../../vault/verified-v5.cjs')
const {art,plans}=reader()
const multi=new Interface(['function aggregate((address target,bytes callData)[]) returns (uint256,bytes[])'])
const amm=new Interface(art.AtomicAMM.abi)
for(const key of ['mainnet','testnet'])test('237a · connected '+key+' fits the real V5 release in one bounded aggregate plus one pinned nonce',async()=>{
 const plan=plans[key],c={key,chain:plan.chain,wrapped:plan.tokens[0],usdc:plan.tokens[1]}
 const trader='0x0000000000000000000000000000000000000099'
 const calls=[],tag='0x100'
 const registry={trader,block:async()=>({tag}),rpc:()=>async(method,params)=>{
  if(method==='eth_call')calls.push(params)
  // Inspect the real encoded calls without manufacturing any response.
  throw Error('stop at transport')
 }}
 await assert.rejects(open(registry,c,new AbortController().signal,{plan,art,hashes:record(plan.chain).hashes}))
 await new Promise(resolve=>setImmediate(resolve))
 const batches=calls.filter(([q])=>q.to===address)
 assert.equal(batches.length,1)
 assert.equal(batches[0][1],tag)
 const [entries]=multi.decodeFunctionData('aggregate',batches[0][0].data)
 assert.equal(entries.length,64+2) // 64 getters plus timestamp and chain checks
 const nonce=amm.encodeFunctionData('nonces',[trader])
 assert(!entries.some(x=>x.callData===nonce))
 assert.deepEqual(calls.filter(([q])=>q.data===nonce),[[{to:plan.amm,data:nonce},tag]])
})
