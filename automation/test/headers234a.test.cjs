'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const M=require('../v5/manual234a.cjs'),S=require('../v5/state23.cjs')
const p=require('../v5/runtime234.cjs').plans().mainnet
const h=n=>'0x'+n.repeat(64)
const cp={height:5,hash:h('a')}
const secondary='elysium.drpc.org',primary='elysium-rpc.publicnode.com',fallback='rpc.elysium.kinetiq.xyz'
for(const scenario of ['clean','transport','wrong genesis','lagging finality','reorg','wrong chain','invalid envelope']){
 test('234A independent Mainnet verification · '+scenario,async t=>{
  const fresh={number:'0x8',hash:h('b'),parentHash:h('c'),timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)}
  const log=[]
  // This suite isolates the header policy. Contract ABI and state use the separate Anvil suite.
  t.mock.method(S,'state',async()=>({verified:true,block:fresh}))
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
   const host=new URL(url).hostname
   assert([primary,secondary,fallback].includes(host))
   const batch=JSON.parse(opts.body),jobs=[].concat(batch)
   assert(jobs.length<=3)
   assert.equal(opts.redirect,'manual')
   log.push({host,jobs})
   const peer=host===secondary
   if(peer&&scenario==='transport')return new Response('',{status:500})
   if(peer&&scenario==='invalid envelope')return Response.json([])
   const out=jobs.map(({method,params,id})=>{
    const tag=params[0]
    let result
    if(method==='eth_chainId')result=peer&&scenario==='wrong chain'?'0x185d9':'0x1863d'
    else if(method==='eth_call'){
     assert.equal(host,primary)
     assert.equal(tag.to,'0x0000000000000000000000000000000000000064')
     const E=require('../../vault/node_modules/ethers')
     const data=tag.data.slice(0,10)
     result=data===E.id('arbBlockHash(uint256)').slice(0,10)?fresh.parentHash:E.toBeHex(
      data===E.id('arbBlockNumber()').slice(0,10)?8:data===E.id('arbChainID()').slice(0,10)?99901:116,32)
    }else{
     assert.equal(method,'eth_getBlockByNumber')
     result=tag==='0x5'?{number:tag,hash:peer&&scenario==='wrong genesis'?h('0'):cp.hash}
      :tag==='finalized'?{number:peer&&scenario==='lagging finality'?'0x4':'0x6',hash:h('f')}
      :tag==='0x7'?{number:tag,hash:fresh.parentHash}
      :{...fresh,hash:peer&&scenario==='reorg'?h('d'):fresh.hash}
    }
    return {id,result,jsonrpc:'2.0'}
   })
   return Response.json(Array.isArray(batch)?out:out[0])
  })
  const run=M.state(p,cp,p.roles.treasury)
  if(['clean','transport'].includes(scenario))assert.equal((await run).block.hash,fresh.hash)
  else await assert.rejects(run,scenario==='invalid envelope'?/Invalid RPC envelope/:scenario==='reorg'?/^Error: REORG$/:/GENESIS_REORG/)
  assert.equal(log.some(x=>x.host===fallback),scenario==='transport')
  if(scenario==='transport'){
   const queries=log.filter(x=>x.host===fallback).flatMap(x=>x.jobs)
   assert.deepEqual(queries.map(x=>x.params[0]),[undefined,'0x5','finalized','0x8'])
  }
 })
}
test('234A one PublicNode envelope in flight, five reads per batch, duplicate coalescing',async t=>{
 const batches=[]
 let running=0,max=0
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(new URL(url).hostname,primary)
  const rows=[].concat(JSON.parse(opts.body))
  batches.push(rows.length)
  running++
  max=Math.max(max,running)
  await new Promise(r=>setTimeout(r,5))
  running--
  const out=rows.map(q=>({jsonrpc:'2.0',id:q.id,result:q.params[0].data})).reverse()
  return Response.json(rows.length===1?out[0]:out)
 })
 const read=M.direct(p,true,AbortSignal.timeout(5000))
 const args=['01','02','03','04','05','06','07','07','08','09','10','11']
 const values=await Promise.all(args.map(x=>read('eth_call',[{to:p.amm,data:'0x'+x},'0x8'])))
 assert.deepEqual(values,args.map(x=>'0x'+x))
 assert.deepEqual(batches,[5,5,1])
 assert.equal(max,1)
})
