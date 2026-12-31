'use strict'
// Pure fixtures for the public pool egress boundary. No network or chain I/O.
const {test}=require('node:test')
const a=require('node:assert/strict')
const {poolSpec,poolReply}=require('./capacity-live.cjs')
const {Interface,id}=require('../../../vault/node_modules/ethers')
const {address}=require('../../group.cjs')
const inputs=require('../../v5/runtime234.cjs').reader()
const request=(id,method,params=[])=>({jsonrpc:'2.0',method,params,id})
const reply=(id,result)=>({id,jsonrpc:'2.0',result})
const abi=new Interface(['function aggregate((address,bytes)[])','function tryAggregate(bool,(address,bytes)[])'])
const selector=s=>id(s).slice(0,10)
const header={number:'0x2600000',hash:'0x'+'1'.repeat(64),timestamp:'0x65000000'}
function prepare(network){
 const r=poolSpec(network,inputs)
 const req=new Request(r.origin,{method:'POST'})
 const send=q=>r.authorize(req,JSON.stringify(q))
 const tag=send([request(2,'eth_getBlockByNumber',['latest',false]),request(1,'eth_chainId')])
 a.equal(tag.units,2)
 const responses=[reply(1,'0x'+r.p.chain.toString(16)),reply(2,header)]
 poolReply(r,tag,Buffer.from(JSON.stringify(responses)))
 a.equal(r.head.hash,header.hash)
 return {r,req,send,tag,responses}
}
for(const network of ['mainnet','testnet']){
 test(network+' pool accepts reordered replies but only one pinned receipt and network',()=>{
  const {r,send,tag,responses}=prepare(network)
  a.equal(tag.source,network==='mainnet'?'PUBLICNODE':'KINETIQ_TEST')
  a.equal(r.origin,network==='mainnet'?'https://elysium-rpc.publicnode.com/':'https://testnet-rpc.elysium.kinetiq.xyz/')
  const wrong=poolSpec(network==='mainnet'?'testnet':'mainnet',inputs)
  a.throws(()=>r.authorize(new Request(wrong.origin,{method:'POST'}),JSON.stringify(request(13,'eth_chainId'))),/POOL_EGRESS/)
  a.throws(()=>send(request(1,'eth_chainId')),/POOL_REQUEST/)
  for(const bad of [[responses[0],responses[0]],responses.slice(0,1),[responses[0],reply(33,header)],
    [responses[0],{...responses[1],error:{code:1}}]])
   a.throws(()=>poolReply(r,tag,JSON.stringify(bad)),/POOL_RESPONSE|POOL_ENVELOPE/)
  const pair=['eth_getTransactionReceipt','eth_getTransactionByHash']
  const receipt=send(pair.map((m,i)=>request(i+4,m,[r.tx])))
  const common={blockHash:r.entry.hash,blockNumber:'0x'+r.entry.height.toString(16)}
  const good=[reply(4,{...common,transactionHash:r.tx}),reply(5,{...common,hash:r.tx})]
  poolReply(r,receipt,JSON.stringify(good))
  a.throws(()=>poolReply(r,receipt,JSON.stringify([good[0],reply(5,{...common,hash:header.hash})])),/POOL_TRANSACTION/)
  for(const [i,m] of pair.entries())a.throws(()=>send(request(6+i,m,[header.hash])),/POOL_DEPLOYMENT/)
  a.throws(()=>send([9,10,11,12].map(i=>request(i,'eth_chainId'))),/POOL_BATCH/)
  a.throws(()=>send(request(14,'eth_getTransactionCount',[r.p.roles.account,header.number])),/POOL_METHOD/)
  a.throws(()=>send(request(15,'eth_getCode',[r.p.amm,'latest'])),/POOL_CHECKPOINT/)
 })
 test(network+' pool restricts multicalls to verified getters and public accounts',()=>{
  const {send,r}=prepare(network)
  const chain=[address,selector('getChainId()')],stamp=[address,selector('getCurrentBlockTimestamp()')]
  const agg=(i,name,item)=>{
   const small=name==='tryAggregate'
   const items=small?[item,chain,stamp]:[item,stamp,chain]
   const data=abi.encodeFunctionData(name,small?[false,items]:[items])
   return send(request(i,'eth_call',[{to:address,data},header.number]))
  }
  const ledger=t=>[r.p.amm,selector('ledger(address)')+t.slice(2).toLowerCase().padStart(64,'0')]
  a.equal(agg(3,'aggregate',[r.p.amm,selector('paused()')]).units,1)
  a.equal(agg(4,'tryAggregate',ledger(r.p.tokens[0])).units,1)
  a.throws(()=>agg(5,'aggregate',[r.p.amm,'0xffffffff']),/POOL_GETTERS/)
  a.throws(()=>agg(6,'tryAggregate',ledger(r.p.proofs)),/POOL_GETTERS/)
  a.throws(()=>send(request(7,'eth_getBalance',[r.p.roles.guardian,header.number])),/POOL_BALANCE/)
  a.throws(()=>send(request(8,'eth_getStorageAt',[r.p.tokens[0],header.hash,header.number])),/POOL_STORAGE/)
 })
}
