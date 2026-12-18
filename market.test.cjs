'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {session,request}=require('./market/session')
const {scenario,reconcile}=require('./market/analysis')
const {el1Read,parseContext,parseBook,SCALE:S}=require('./market/sources')
const asset='HYPE', env='testnet', time=100000
const order={side:'sell',size:2n*S}
const row=(px,sz='1')=>({px,sz})
function book() {
  return {coin:asset,time,levels:[[row('99'),row('98')],[row('101'),row('102')]]}
}
function context() {
  return [{universe:[{name:asset,szDecimals:2}]},[{oraclePx:'100',markPx:'100',funding:'0.0000125'}]]
}
function mock(body,chain=99801) {
  if (body.type==='metaAndAssetCtxs') return context()
  if (body.type==='l2Book') return book()
  const word=n=>'0x'+n.toString(16).padStart(64,'0')
  return body.map(({id,method,params})=>{
    let result
    if (method==='eth_chainId') result='0x'+chain.toString(16)
    else if (method==='eth_getBlockByNumber') result={number:'0x10',timestamp:'0x64',hash:word(1)}
    else {
      assert.equal(method,'eth_call')
      assert.equal(params[1],'0x10')
      result=word({'0xa3b1b31d':16,'0xd127f54a':chain,'0x051038f2':116}[params[0].data])
    }
    return {id,jsonrpc:'2.0',result}
  }).reverse()
}
const normal=async(_,body)=>mock(body)
async function snapshot(post=normal,options={}) {
  return session({post,now:()=>time,...options}).read(env,asset)
}

test('normal market separates the two API observations, pinned anchor and unverified adapter',async()=>{
  const get=await snapshot()
  const r=get(order)
  assert.equal(r.quality,'API only')
  assert.equal(r.observed.rpc.value.height,16n)
  assert.equal(r.observed.context.value.funding,12500000000000n)
  assert.equal(r.derived.spreadBps,200n)
  assert.deepEqual(r.derived.liquidity,{bid:2n*S,ask:2n*S})
  assert.equal(r.estimates.execution.quote,197n*S)
  assert.equal(r.estimates.execution.slippageBps,51n)
  assert.equal(get({...order,side:'buy'}).estimates.execution.quote,203n*S)
  assert.equal(r.hedge.canExecute,false)
  assert.equal(r.hedge.inventory,null)
  assert.equal(r.comparisons.mark.status,'uncomparable')
  r.observed.book.value.bids.length=0
  assert.equal(get(order).derived.bid,99n*S)
})
test('no calls to unverified deployments and no simulation network',async()=>{
  for (const name of ['testnet','mainnet']) assert.equal(el1Read(name,asset).address,null)
  let calls=0
  await assert.rejects(session({post:()=>calls++}).read('simulation',asset))
  assert.equal(calls,0)
})
test('thin depth never prices the unfilled part',async()=>{
  const r=(await snapshot())({...order,size:7n*S})
  assert.equal(r.estimates.execution.remaining,5n*S)
  assert.equal(r.estimates.execution.quote,197n*S)
  assert(r.issues.includes('insufficient visible depth'))
})
test('empty side reports zero visible depth and unknown price',async()=>{
  const get=await snapshot(async(_,body)=>{
    const d=mock(body)
    if (d.levels) d.levels[0]=[]
    return d
  })
  const r=get(order)
  assert.equal(r.derived.mid,null)
  assert.equal(r.derived.liquidity.bid,0n)
  assert.equal(r.estimates.execution.vwap,null)
})
test('missing oracle, negative funding and partial provider availability',async()=>{
  const get=await snapshot(async(_,body)=>{
    const d=mock(body)
    if (body.type==='metaAndAssetCtxs') Object.assign(d[1][0],{oraclePx:null,funding:'-0.01'})
    return d
  })
  const r=get(order)
  assert.equal(r.derived.basisBps,null)
  assert.equal(r.observed.context.value.funding,-S/100n)
  assert.equal(r.observed.context.value.mark,100n*S)
  assert.equal(r.quality,'degraded')
})
test('oracle/mark basis and policy are distinct from cross-provider conflicts',async()=>{
  const get=await snapshot(async(_,body)=>{
    const d=mock(body)
    if (body.type==='metaAndAssetCtxs') d[1][0].markPx='50'
    return d
  })
  const r=get(order,{basisBps:100n})
  assert.equal(r.derived.basisBps,-5000n)
  assert(r.issues.includes('basisBps exceeds limit'))
  assert.equal(r.comparisons.oracle.status,'uncomparable')
})
test('flash crash and extreme realized movement require regular scoped observations',async()=>{
  const get=await snapshot()
  const history=[300n,500n,100n].map((n,i)=>({time:time-2000+i*1000,mid:n*S,env,asset,source:'Hyperliquid.l2Book'}))
  const r=get(order,{latestBps:500n,rmsBps:2000n},history)
  assert.equal(r.derived.movement.latestBps,-8000n)
  assert(r.issues.includes('rmsBps exceeds limit'))
  assert(r.issues.includes('latestBps exceeds limit'))
  history[1].env='mainnet'
  assert.equal(get(order,{},history).derived.movement,null)
})
test('exact precision, invalid lots and extreme values',async()=>{
  const d=context()
  d[1][0].oraclePx='9007199254740993.000000000000000001'
  assert.equal(parseContext(d,asset).oracle,9007199254740993n*S+1n)
  d[1][0].markPx='1.0000000000000000001'
  assert.equal(parseContext(d,asset).mark,null)
  const get=await snapshot()
  assert.equal(get({...order,size:1n}).estimates.execution,null)
  assert.throws(()=>get({...order,size:1}))
})
test('duplicate metadata, levels and stale/future timestamps are rejected',()=>{
  const c=context(), b=book()
  c[0].universe.push(c[0].universe[0])
  c[1].push(c[1][0])
  assert.throws(()=>parseContext(c,asset))
  b.levels[0].push(row('98'))
  assert.throws(()=>parseBook(b,asset,time))
  for(const now of [time-1,time+15000]) assert.throws(()=>parseBook(book(),asset,now))
})
for(const defect of ['wrong chain','duplicate id','reorg','offline']) test('RPC '+defect+' preserves API diagnostics',async()=>{
  const get=await snapshot(async(_,body)=>{
    if (body.type) return mock(body)
    const rows=mock(body,defect==='wrong chain'?99901:99801)
    if (defect==='duplicate id') rows[1].id=rows[0].id
    if (defect==='reorg' && body.length===4) rows[0].result.hash='0x0'
    if (defect==='offline') throw Error('offline')
    return rows
  })
  const r=get(order)
  assert.equal(r.observed.rpc.value,null)
  assert.equal(r.derived.bid,99n*S)
  assert.equal(r.hedge.canExecute,false)
})
test('unresponsive provider times out even if it ignores AbortSignal',async()=>{
  const get=await snapshot(async()=>new Promise(()=>{}),{timeout:10})
  assert.equal(get(order).quality,'unavailable')
  assert.equal(get(order).derived.liquidity,null)
})
test('429 respects Retry-After and isolates provider circuits',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:429,headers:{'retry-after':'60'}}))
  const s=session({post:(url,body,signal)=>body.type==='l2Book'?request(url,body,signal):normal(url,body),now:()=>time})
  assert.equal((await s.read(env,asset))(order).observed.book.error,'HTTP 429')
  const r=(await s.read(env,asset))(order)
  assert.equal(r.observed.book.retryAt,time+60000)
  assert.equal(r.observed.context.value.oracle,100n*S)
})
test('three invalid reads open a circuit, then a fresh probe recovers',async()=>{
  let now=time
  const s=session({now:()=>now,post:async(_,body)=>body.type==='l2Book'?(now===time?{}:{...book(),time:now}):mock(body)})
  for(let i=0;i<3;i++) await s.read(env,asset)
  assert.equal((await s.read(env,asset))(order).observed.book.error,'circuit open')
  now+=30000
  assert.equal((await s.read(env,asset))(order).derived.bid,99n*S)
})
test('network change rejects a delayed response and invalidates old readers',async()=>{
  let release
  const s=session({now:()=>time,post:async(url,body)=>{
    const testnet=url.includes('testnet')
    if (testnet && body.type==='l2Book') await new Promise(resolve=>release=resolve)
    return mock(body,testnet?99801:99901)
  }})
  const late=assert.rejects(s.read(env,asset),/superseded/)
  const get=await s.read('mainnet',asset)
  release()
  await late
  assert.equal(get(order).observed.rpc.chain,99901)
  s.cancel()
  assert.throws(()=>get(order),/superseded/)
})
test('expiry clears derived values',async()=>{
  let now=time
  const get=await snapshot(normal,{now:()=>now})
  now+=15000
  assert.equal(get(order).derived.spreadBps,null)
  assert.equal(get(order).estimates.execution,null)
})
test('comparison preserves both records and rejects unmatched semantics',()=>{
  const a={source:'fixture A',env,asset,field:'bid',venue:'default perp',time,unit:'USD/base Q18',value:S}
  const b={...a,source:'fixture B'}
  assert.equal(reconcile(a,b,time).status,'match')
  assert.equal(reconcile(a,b,time+15000).status,'uncomparable')
  assert.equal(reconcile(a,{...b,value:S+1n},time).delta,-1n)
  for (const key of ['time','env','asset','field','venue','unit']) assert.equal(reconcile(a,{...b,[key]:null},time).status,'uncomparable')
})
test('simulated long, short, zero inventory and insufficient margin never enter live reports',()=>{
  const d={env:'simulation',inventory:0n,target:S,position:2n*S,margin:0n,required:S}
  assert.equal(scenario(d).residual,S)
  assert.equal(scenario({...d,position:-S}).net,-S)
  assert(scenario(d).insufficientMargin)
  assert.throws(()=>scenario({...d,env:'testnet'}))
  assert.throws(()=>scenario({...d,inventory:null}))
})
test('clock rollback permanently invalidates the reader',async()=>{
  let now=time
  const get=await snapshot(normal,{now:()=>now})
  now+=16000
  assert.equal(get(order).quality,'unavailable')
  now=time
  assert.throws(()=>get(order),/rollback/)
  assert.throws(()=>get(order),/superseded/)
})
test('unknown or imprecise limits never silently bypass risk checks',async()=>{
  const get=await snapshot()
  assert.throws(()=>get(order,{spread:1n}))
  assert.throws(()=>get(order,{spreadBps:1}))
  assert(get(order,{rmsBps:100n}).issues.includes('rmsBps unavailable'))
})

for (const name of ['testnet','mainnet']) test('replay normalized '+name+' evidence without live authority',()=>{
  const sample=require('./market/evidence/'+name+'.json')
  const observed=structuredClone(sample.observed)
  const ctx=observed.context.value
  for(const key of ['oracle','mark','funding']) ctx[key]=BigInt(ctx[key])
  for(const levels of [observed.book.value.bids,observed.book.value.asks]){
    for(const level of levels) {
      level.price=BigInt(level.price)
      level.size=BigInt(level.size)
    }
  }
  const report=require('./market/analysis').analyze(observed,{side:'sell',size:S})
  const serialized=JSON.parse(JSON.stringify(report,(_,value)=>typeof value==='bigint'?value.toString():value))
  assert.deepEqual(serialized,sample)
  assert.equal(report.hedge.canExecute,false)
  assert.equal(observed.el1.value,null)
})
