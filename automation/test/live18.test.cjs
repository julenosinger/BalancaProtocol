'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {Interface}=require('../../vault/node_modules/ethers')
const data=require('../evidence/live18.json')
const {model,indicative,realized}=require('../../vault/live-model.cjs')
const {connect,rowsFor}=require('../../vault/live-view.cjs')
const {series}=require('../../vault/dashboard.cjs')
const {quote}=require('../../vault/reserve-preview.cjs')
const {assess,gap}=require('../audit/windows18.cjs')
const {cached,fills}=require('../live.cjs')
const {postRotation:p}=require('../config.cjs')
const R=require('../../multi/registry.js')
const tn=R.get('testnet'),mn=R.get('mainnet'),base=data.testnet,at=base.tape.completed
const project=(s=base,t=at)=>model(s,tn,t)
const mutate=f=>{const raw=structuredClone(base);f(raw);return raw}
const E=10n**18n
test('empty WHYPE, USDC and margin are measured zero, not unknown or a short',()=>{
 const x=project()
 assert.deepEqual([x.nav,x.market.base.available,x.free,x.position,x.risk.net,x.risk.gross],[0n,0n,0n,0n,0n,0n])
 assert.equal(x.risk.coverageInventoryBps,null)
 assert.equal(x.risk.deviation,-E)
 assert.deepEqual(x.risk.reasons,['MARKET_PAUSED','MARGIN_DEFICIT'])
 assert.equal(x.matched,true)
 assert.equal(rowsFor(x).limits['Risk increase'],'Blocked')
})
test('testnet HYPE index 135 and oracle remain visible alongside an execution divergence',()=>{
 const x=project()
 assert.equal(x.mark,64943000000000000000n)
 assert.equal(x.oracle,109996000000000000000n)
 assert.equal(x.gap,4095n)
 assert.equal(rowsFor(x).market['Oracle price'],'$109.996')
 assert.equal(x.sourceGap,false)
 assert.equal(x.quality,'Mark / oracle > 1%')
 assert.equal(x.maySign,false)
})
test('missing proof leaves inventory unpriced without inventing a deployment',()=>{
 const x=project(mutate(d=>{d.observed=null;d.history=[];d.controls=null}))
 assert.deepEqual([x.nav,x.market,x.risk,x.controls],[null,null,null,null])
 assert(x.book.bid>0n)
})
test('mainnet prices and book survive without a V4 or dedicated user',()=>{
 const m=data.mainnet,x=model(m,mn,m.tape.completed)
 assert.equal(x.hyper,999)
 assert.equal(x.index,159)
 assert(x.mark>0n&&x.oracle>0n&&x.book.ask>x.book.bid)
 assert.deepEqual([x.market,x.nav,x.risk,x.position,x.archive,x.free],[null,null,null,null,null,null])
 assert.equal(indicative(x,E/100n,false,m.tape.completed).fee,null)
})
test('environment, instrument, decimal, role, account and write-surface mismatches fail closed',()=>{
 for(const f of [d=>d.chain=99901,d=>d.tape.external.chain=999,d=>d.tape.index=159,d=>d.tape.context.szDecimals=4,
  d=>d.observed.live.state.witness=p.guardian,d=>d.observed.live.state.amm=p.mandate,d=>d.tape.fills.user=p.treasury,
  d=>d.registered=p.guardian,d=>d.writes=1,d=>d.maySign=true,d=>d.observed.live.arb.id='99901'])
  assert.throws(()=>project(mutate(f)),/Invalid observation/)
 assert.throws(()=>model({...data.mainnet,history:base.history},mn))
 assert.throws(()=>model(base,mn))
})
test('expired tape keeps an explicit historical price but removes depth and account exposure',()=>{
 const x=project(base,at+16000)
 assert.equal(x.quality,'Historical')
 assert.equal(x.mark,project().mark)
 assert.deepEqual([x.free,x.book,x.orders,x.position,x.risk.net,x.matched],[null,null,null,null,null,null])
 assert.equal(realized(x,24,at+16000),null)
 assert.equal(indicative(project(),E/100n,false,at+16000),null)
})
test('single-source outage does not erase balances from an independent finalized ledger',()=>{
 const x=project(mutate(d=>{d.observed=null;d.tape.errors={book:'TIMEOUT',account:'RPC_THROTTLED',external:'RPC_REJECTED'}}))
 assert.equal(x.nav,0n)
 assert.equal(x.market.state,null)
 assert.equal(x.position,null)
 assert.equal(x.market.provider,'D1 · finalized')
 assert.equal(x.quality,'Mark / oracle > 1%')
})
test('negative available reserves, invalid quantity and a crossed book cannot be projected',()=>{
 for(const f of [d=>d.observed.protocol.rows[0].committed='1',d=>d.observed.protocol.rows[1].reserves='-1',
  d=>d.tape.book.asks[0].price=d.tape.book.bids[0].price])assert.throws(()=>project(mutate(f)))
})
test('paused sell is indicative, charges rounded-up reference fee and cannot be sent',()=>{
 const x=project(),q=indicative(x,E/100n,false,at)
 assert.deepEqual([q.gross,q.fee,q.value],[579570n,580n,578990n])
 assert.equal(q.executable,false);assert.equal(q.gas,null)
 assert.equal(indicative(x,10n**26n,false,at),null)
 const buy=indicative(x,E/100n,true,at)
 assert.equal(buy.gross+buy.fee,buy.value)
})
test('only complete fill intervals yield a realized result, never NAV changes',()=>{
 assert.equal(realized(project(),24,at),0n)
 assert.equal(realized(project(mutate(d=>d.tape.fills.complete=false)),24,at),null)
 const v=project()
 v.fills.rows=[{coin:'HYPE',tid:1,time:at-7200000,closedPnl:'-0.1234'}]
 assert.equal(realized(v,1,at),0n);assert.equal(realized(v,6,at),-123400000000000000n)
 v.fills.rows.push(v.fills.rows[0])
 assert.throws(()=>realized(v,24,at))
 assert.throws(()=>fills(v.fills.rows,at-86400000,at))
})
test('1h, 6h and 24h select actual block timestamps and reject foreign NAV points',()=>{
 const s=project(),ledger={unit:E,summary:s.market}
 for(const hours of [1,6,24])assert.equal(series(ledger,s.archive,hours,at).pool.length,6)
 assert.equal(series(ledger,s.archive,1,at+3600000).pool.length,0)
 const row=base.history[0],body=JSON.stringify({...JSON.parse(row.body),nav:'1'})
 assert.equal(series(ledger,{history:[{...row,body}]},1,at).pool.length,0)
})
test('refresh deduplication and rapid network switches suppress obsolete responses',async()=>{
 let end,signal
 const effects=[],s=connect({clock:()=>at,changed:d=>effects.push(d?.key),delay:()=>0,cancel:()=>{},
  read:(c,a)=>c===tn?new Promise(r=>{end=r;signal=a}):data.mainnet})
 const old=s.select(tn)
 assert.equal(s.refresh(),old)
 await Promise.resolve()
 await s.select(mn)
 assert(signal.aborted)
 end(base);await old
 assert.deepEqual(effects,['mainnet'])
 s.stop()
})
test('poll backoff, recovery and expiry use original timestamps',async()=>{
 const jobs=new Map(),events=[]
 let n=0,t=at
 const s=connect({clock:()=>t,changed:x=>events.push(x?.position),delay:(f,ms)=>{jobs.set(ms,f);return ms},cancel:k=>jobs.delete(k),
  read:async()=>{if(!n++)throw Error('network');return base}})
 await s.select(tn)
 await jobs.get(16000)()
 assert(jobs.has(8000));t+=17000
 ;[...jobs].find(([ms])=>ms!==8000)[1]()
 assert.deepEqual(events,[undefined,0n,null])
 s.stop()
})
test('Durable cache isolates networks and preserves older timestamps on provider throttling',async()=>{
 const store=new Map(),kv={get:k=>store.get(k),put:(k,v)=>store.set(k,v)}
 let n=0,now=at
 const read=async key=>{n++;return structuredClone(data[key].tape)}
 await cached(kv,'testnet',read,()=>now);await cached(kv,'testnet',read,()=>now)
 assert.equal(n,1)
 assert.equal((await cached(kv,'mainnet',read,()=>now)).index,159)
 now+=18000
 const stale=await cached(kv,'testnet',async key=>({key,chain:99801,errors:{context:'RPC_THROTTLED'}}),()=>now)
 assert.equal(stale.context.received,base.tape.context.received)
 assert.equal(stale.errors.context,'RPC_THROTTLED')
 assert.equal((await cached(kv,'testnet',read,()=>now+29000)).context.received,stale.context.received)
 assert.equal(n,2)
 await assert.rejects(cached(kv,'invalid',read))
})
test('fixed market route accepts neither arbitrary contract arguments nor writes',async()=>{
 const {live}=await import('../../worker/live.mjs')
 const read=(q,method='GET')=>live(new Request('https://preview/api/live?'+q,{method}),{})
 for(const q of ['network=testnet&key=x','network=testnet&network=mainnet','network=unknown','to='+p.amm])
  assert.equal((await read(q)).status,400)
 assert.equal((await read('network=testnet','POST')).status,405)
 const failed=await read('network=mainnet')
 const d=await failed.json()
 assert.equal(d.lastError,'OBSERVER_UNAVAILABLE');assert.equal(d.maySign,false)
})
test('wallet service rejects cross-origin, zero account and any method, calldata or URL override',async()=>{
 const {wallet}=await import('../../worker/wallet.mjs')
 const probe=(extra,origin='https://preview')=>{
  const body=JSON.stringify({source:'core',network:'testnet',address:p.account,...extra})
  return wallet(new Request('https://preview/api/wallet',{method:'POST',body,headers:{origin,'content-type':'application/json','content-length':body.length}}))
 }
 assert.equal((await probe({},'https://other')).status,403)
 for(const spec of [{address:p.operator},{method:'eth_call'},{url:'https://other'},{source:'rpc'},{data:'0x'}])
  assert.equal((await probe(spec)).status,400)
})
test('read projection has no secret values, raw signatures or private binding names',()=>{
 const j=JSON.stringify(data)
 assert.doesNotMatch(j,/PRIVATE_KEY|ALCHEMY_|\.alchemy\.com|signTransaction|sendRawTransaction|rawTransaction|Bearer |\/v2\//i)
})
test('D1 checkpoint requires the finalized hash, original time and a registered market',async()=>{
 const {checkpointIndex}=await import('../../worker/protocol.mjs')
 let writes=[]
 const row=base.history[0],d=mutate(d=>{
  d.observed.finalized={number:'0x'+row.height.toString(16),timestamp:'0x'+(row.stamp/1000).toString(16),hash:row.hash}
  d.observed.checkpoint=row
 })
 const env={LIVE:{fetch:async()=>Response.json(d)},DB:{prepare:()=>({bind:(...p)=>({first:()=>writes.length?{hash:row.hash}:null,run:()=>writes.push(p)})})}}
 const key={id:p.chain+'-'+p.amm.toLowerCase(),network:'testnet'}
 assert.equal(await checkpointIndex(env,{...key,network:'mainnet'}),false)
 assert.equal(await checkpointIndex(env,key),true)
 await checkpointIndex(env,key)
 assert.equal(writes.length,1);assert.equal(writes[0][3],row.stamp)
 d.observed.finalized.hash=p.market
 await assert.rejects(checkpointIndex(env,key),/Wrong finalized/)
})
test('preflight confines capital to the Treasury, unlocked assets, fresh block and unsigned simulations',async()=>{
 const b={tag:'0x1',time:at,hash:p.market,chain:p.chain}
 const h={number:b.tag,hash:b.hash,timestamp:'0x'+Math.floor(at/1000).toString(16)}
 b.time=Math.floor(at/1000)*1000
 const map={paused:[true],treasury:[p.treasury],reconcile:[5n,5n],available:[3n]}
 const a={address:p.amm,values:p,read:k=>map[k],iface:new Interface(require('../../vault/BalancaAMM.abi.json'))}
 const methods=[],rpc=async k=>{methods.push(k);return ({eth_call:'0x',eth_estimateGas:'0x123',eth_getBlockByNumber:h})[k]}
 const read=extra=>quote(a,b,rpc,{action:'withdraw',token:p.base,amount:2n,from:p.treasury,...extra},()=>at)
 await assert.rejects(read({}),/Paused/)
 map.paused=[false]
 for(const param of [{action:'approve'},{from:p.guardian},{token:p.mandate},{amount:4n}])await assert.rejects(read(param))
 for(const action of ['withdraw','deposit']){
  const result=await read({action})
  assert.equal(a.iface.parseTransaction(result.request).name,action)
  assert.equal(result.maySign,false);assert.equal(result.reviewRequired,true)
 }
 assert.deepEqual(methods,Array(2).fill(['eth_call','eth_estimateGas','eth_getBlockByNumber']).flat())
})
test('near-300s finality and good prices never confer a grant',()=>{
 const h={height:1000,stamp:5000,hash:p.market}
 const samples=[209,210,300,919].map(lag=>({result:[{key:'testnet',chain:99801,...base.tape}],latest:h,finalized:{...h,height:998,stamp:5000-lag}}))
 const result=assess(samples)
 assert.deepEqual(result.map(x=>x.blocks.includes('FINALITY_WINDOW')),[false,true,true,true])
 assert(result.every(x=>!x.maySign&&x.blocks.includes('DIVERGENT_PRICE')))
 assert.equal(gap('101','100').diverges,false)
 assert.equal(gap('10101','10000').diverges,true)
})
test('candidate atomic envelope cannot renew validity while waiting for finality',()=>{
 const {compareWindows}=require('../audit/windows18.cjs')
 const p={observed:100,second:102,included:115,finalized:727,canonical:true,epochMatches:true}
 assert.deepEqual(compareWindows(p),{expiry:400,admissible:true,auditOnly:true,remainingAtFinality:0,maySign:false,mayIncreaseRisk:false})
 assert.equal(compareWindows({...p,finalized:180}).remainingAtFinality,220)
 assert.equal(compareWindows({...p,finalized:400}).remainingAtFinality,0)
})
test('candidate envelope rejects late inclusion, noncanonicality and changed epoch',()=>{
 const {compareWindows}=require('../audit/windows18.cjs')
 const p={observed:100,second:102,included:115,finalized:727,canonical:true,epochMatches:true}
 for(const change of [{included:401},{canonical:false},{epochMatches:false}])assert.equal(compareWindows({...p,...change}).admissible,false)
 for(const change of [{second:100},{second:120},{finalized:110}])assert.throws(()=>compareWindows({...p,...change}),/chronology/)
})
