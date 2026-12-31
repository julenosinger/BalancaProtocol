'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {source,frameReader,atHeight}=require('./review-pair.cjs')
test('no account, permit, challenge, fee issuer or other network in a paired projection',async()=>{
 const s=source(AbortSignal.timeout(200),{}),host='https://prommx-237-preview.julenosinger.workers.dev'
 for(const path of ['/api/v5/quorum/check?network=mainnet','/api/v5/live?network=testnet','/intent/fees','/intent','/api/v5/permit']){
  await a.rejects(s.fetch(new Request(host+path)),/PUBLIC_SCOPE/)
 }
 for(const headers of [{cookie:'closed'},{authorization:'closed'}])
  await a.rejects(s.fetch(new Request(host+'/api/v5/live?network=mainnet',{headers})),/PUBLIC_SCOPE/)
 a.equal(typeof frameReader(()=>{throw Error('NO_EGRESS')}),'function')
})
test('same-height reorg invalidates a paired public calculation, without another request',async()=>{
 const h={hash:'0x'+'11'.repeat(32),number:'0x2',timestamp:'0x10',baseFeePerGas:'0x1',parentHash:'0x'+'22'.repeat(32)}
 const rows=[{method:'eth_getBlockByNumber',params:[h.number,false],result:h}]
 let count=0
 const {runner,complete}=atHeight(rows,{blockNumber:2},'DRPC',AbortSignal.timeout(2000),async (u,o)=>{
  const q=JSON.parse(o.body)
  a.deepEqual(q.params,['0x2',false])
  a.equal(q.method,'eth_getBlockByNumber')
  count++
  return Response.json({jsonrpc:'2.0',id:q.id,result:{...h,hash:h.parentHash}})
 })
 a.equal((await runner.getBlock(2)).hash,h.hash)
 await a.rejects(runner.getBlock(2),/REORG/)
 await a.rejects(runner.getBlock(2),/HEIGHT/)
 await a.rejects(runner.send('eth_gasPrice',[]),/METHOD/)
 a.equal(complete(),false)
 a.equal(count,1)
})
