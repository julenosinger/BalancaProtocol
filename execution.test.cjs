const test=require('node:test'),assert=require('node:assert/strict')
const A=require('./execution/strategy'),E=require('./execution/orders'),S=require('./execution/reconciliation')
const C=require('./multi/registry'),G=require('./multi/gateway'),R=require('./execution/replay'),J=require('./execution/journal')
const I=require('./execution/inventory'),T=require('./market/transport'),L=require('./multi/protocol')
const Q=10n**18n
const account={held:10n*Q,target:0n,position:0n,margin:0n,freeMargin:5000n*Q,equity:5000n*Q}
const m={price:100n*Q,oracle:100n*Q,lot:Q/100n,vol:5n,spread:2n,impactBps:2n,funding:0n,depth:30n*Q,until:11000,index:159}
const o={ratio:5000n,style:'Full',frequency:0n,elapsed:1n,maxBps:30n,marginLimit:8500n,volLimit:100n,maxBasis:50n,budget:15n,maxSize:100n*Q,orders:[]}
const plan=(a={},b={},c={})=>A.plan({...account,...a},{...m,...b},{...o,...c})
for(const [name,a,b,c,result] of [
 ['full',{}, {},{},-10n],['partial',{}, {},{style:'Partial'},-5n],['deficit',{target:20n*Q},{},{},10n],
 ['reverse close first',{target:20n*Q,position:-4n*Q},{},{},4n],['overhedged',{position:-15n*Q},{},{},5n],
 ['manual',{}, {},{style:'Manual',manual:-3n*Q},-3n],['zero',{held:0n},{},{},0n],
 ['cost limit',{}, {},{style:'Cost-Optimized',budget:1n},0n],
 ['thin',{}, {depth:2n*Q},{},-2n],['pending',{}, {},{orders:[{id:'p',quantity:-Q,filled:Q/2n}]},0n],
 ['excess impact',{}, {impactBps:31n},{},0n],['no free collateral',{freeMargin:0n},{},{},0n]
])test('strategy '+name,()=>assert.equal(plan(a,b,c).order,result*Q))
for(const [name,a,b,c] of [
 ['crash',{}, {price:60n*Q}],['basis',{}, {oracle:99n*Q}],['volatility',{}, {vol:200n}],
 ['liquidation risk',{margin:4800n*Q}],['negative equity',{equity:-Q}],['interval',{}, {},{frequency:5n}],
 ['wrong way',{}, {},{style:'Manual',manual:Q}],['L1 conflict',{}, {l1:{oracle:m.oracle,mark:3n*Q}}]
])test('hold on '+name,()=>assert.throws(()=>plan(a,b,c)))
test('funding direction changes cost, dynamic size and pricing',()=>{
 const dynamic={style:'Dynamic'}
 const paid=plan({},{funding:-10n},dynamic),received=plan({},{funding:10n},dynamic)
 assert(paid.carry>0n&&received.carry<0n&&paid.order>received.order&&paid.bid<paid.ask)
 assert(plan({},{vol:80n}).ask>plan().ask)
})
const event={id:'a',qty:Q,price:m.price,fee:1n}
const make=()=>{const e=E.local(()=>10),r=e.prepare({...plan(),position:0n},'testnet');return {e,r}}
test('submission never changes residual, fills are exact and idempotent',()=>{
 const {e,r}=make(),id=r.id
 assert.throws(()=>e.submit(id,'testnet',m.price,false))
 assert.throws(()=>e.submit(id,'mainnet',m.price,true))
 assert.throws(()=>e.submit(id,'testnet',90n*Q,true))
 assert.equal(e.submit(id,'testnet',m.price,true).actualResidual,10n*Q)
 assert.throws(()=>e.submit(id,'testnet',m.price,true))
 const partial=e.update(id,'testnet',event)
 assert.equal(partial.status,'Partial')
 assert.deepEqual(e.update(id,'testnet',event),partial)
 assert.throws(()=>e.update(id,'testnet',{...event,qty:2n*Q}))
 assert.throws(()=>e.update(id,'testnet',{...event,id:'b',qty:10n*Q}))
 const final=e.update(id,'testnet',{...event,id:'b',qty:9n*Q,price:101n*Q})
 assert.equal(final.average,1009n*Q/10n)
 assert.equal(final.fees,2n)
 assert.equal(final.actualResidual,0n)
})
for(const status of ['Rejected','Cancelled'])test(status+' does not credit fills',()=>{
 const {e,r}=make()
 e.submit(r.id,'testnet',m.price,true)
 assert.equal(e.update(r.id,'testnet',{status}).filled,0n)
 assert.throws(()=>e.update(r.id,'testnet',event))
})
test('unsigned adapters use the perp index, IOC, asset scale and cloid',()=>{
 const {r}=make()
 assert.equal(E.preview('Exchange API',r,r.id).orders[0].a,159)
 assert.equal(E.preview('HyperEVM',r,r.id).sendRawAction.length,458)
 assert.equal(E.preview('ElysiumCoreWriter',r,r.id).mode,'simulation')
})
const owner='0x000000000000000000000000000000000000dead'
for(const c of Object.values(C.chains)){
 test('inventory registry excludes unverified assets '+c.key,()=>{
  assert.equal(I.registry[c.key].treasury,null)
  assert.equal(!!I.registry[c.key].escrow,c.key==='testnet')
 })
 if(!c.domain)continue
 test('historical Circle quote hash '+c.key,()=>{
  const data=JSON.parse(require('node:fs').readFileSync(__dirname+'/execution/evidence/'+c.key+'.quote'))
  const intent=data.body[0].burnIntent
  intent.spec={...G.specFor(c,owner,owner,1000000n),salt:intent.spec.salt}
  const r={key:c.key,env:c.env,owner,recipient:owner,amount:'1000000',intent,transferId:'test-12345'}
  r.specHash=S.specHash(c,r)
  assert.equal(data.fees.perIntent[0].transferSpecHash,r.specHash)
  const result={fees:data.fees,burnIntents:[{...intent,transferSpecHash:r.specHash}],destinationDomain:intent.spec.destinationDomain}
  assert(S.circle(c,r,result,r.transferId)>0n)
  assert.throws(()=>S.circle(c,r,result,'wrong-1234'))
  assert.throws(()=>S.circle(c,{...r,env:'simulation'},result,r.transferId))
  assert.throws(()=>S.circle(c,{...r,recipient:c.usdc},result,r.transferId))
  assert.throws(()=>S.circle(c,r,{...result,fees:{...data.fees,total:'100'}},r.transferId))
 })
}
for(const variant of ['Valid','Wrong recipient','Wrong domain','Short mint','Expired','Reorg','Rejected','Timeout']){
 test('gateway evidence '+variant,()=>{
  for(const key of Object.keys(C.chains))assert.equal(R.run(key,variant).states.at(-1)==='Simulated finalization',variant==='Valid')
 })
}
test('canonical finality rejects pending receipts, reorgs and missing finality',async()=>{
 const id=S.word(9),blockHash=S.word(10)
 const call=async(method,[tag])=>({
  eth_getTransactionReceipt:{transactionHash:id,blockHash,blockNumber:'0x1',status:'0x1',logs:[]},
  eth_getBlockByNumber:{hash:blockHash,number:tag==='finalized'?'0x2':tag},eth_getTransactionByHash:{hash:id,blockHash,blockNumber:'0x1'}
 })[method]
 await S.proof(call,id,()=>{})
 await assert.rejects(S.proof(async()=>null,id,()=>{}))
 for(const bad of [{number:'0x0',hash:blockHash},{number:'0x1',hash:id},null])
  await assert.rejects(S.proof((m,p)=>m==='eth_getBlockByNumber'?bad:call(m,p),id,()=>{}))
})
function journal(){
 const db=new Map(),active=new Set()
 const storage={get length(){return db.size},key:i=>[...db.keys()][i],getItem:k=>db.get(k)||null,setItem:(k,v)=>db.set(k,v)}
 const locks={async request(k,_,f){if(active.has(k))return f(null);active.add(k);try{return await f(true)}finally{active.delete(k)}}}
 return ()=>J.create(storage,locks)
}
const draft=()=>({key:'arc-mainnet',stage:'deposit',owner,recipient:owner,amount:1000000n,time:Date.now()})
test('timeout persists across tabs, independent operations continue, reorg demotes prior success',async()=>{
 const open=journal(),j=open(),row=j.prepare(draft())
 let release
 const pending=j.submit(row,()=>new Promise((_,reject)=>release=reject))
 await assert.rejects(open().submit(row,()=>{}),/another tab/)
 release(Error('timeout'))
 await assert.rejects(pending)
 assert.equal(open().list(row.key,owner)[0].state,'Recovery required')
 assert.equal(open().list('arc-testnet',owner).length,0)
 const retry=j.prepare(draft())
 await assert.rejects(open().submit(retry,()=>{}),/unresolved/)
 const separate=j.prepare({...draft(),amount:5n})
 await j.submit(separate,save=>save({hash:S.word(2)}))
 const signal=new AbortController().signal
 await j.recover(row,signal,'','',async()=>({state:'Finalized',hash:S.word(1)}))
 await assert.rejects(j.recover(row,signal,'','',async()=>{throw Error('reorg')}))
 await assert.rejects(j.submit(retry,()=>{}),/unresolved/)
})
test('coalesces same query, expires cache and honors shared endpoint cooldown',async()=>{
 let count=0,now=1000,limited=false
 const read=T.create(async()=>{count++;if(limited)throw Object.assign(Error('429'),{cooldown:60000});return {universe:[]}},()=>now)
 const a=C.get('arc-mainnet').infoURL,h=C.get('hyperevm-mainnet').infoURL,body={type:'meta'}
 await Promise.all([read(a,body),read(h,body)])
 await read(a,body)
 assert.equal(count,1)
 now+=10001;limited=true
 await assert.rejects(read(a,body))
 limited=false
 await assert.rejects(read(h,{type:'l2Book'}),/cooling/)
 await read(C.get('testnet').infoURL,body)
 now+=60000;await read(h,body)
 assert.equal(count,4)
})
test('a cancelled observer cannot cancel another tab-equivalent observer',async()=>{
 const a=new AbortController()
 let done
 const read=T.create(()=>new Promise(resolve=>done=resolve))
 const first=read('info',{type:'meta'},a.signal),second=read('info',{type:'meta'})
 a.abort()
 done({universe:[]})
 await assert.rejects(first)
 assert.deepEqual(await second,{universe:[]})
})
test('read-only market input rejects another network, symbol, stale data or a broken lot',()=>{
 const b={bids:[{price:99n*Q,size:5n*Q}],asks:[{price:101n*Q,size:8n*Q}]}
 const meta={asset:'ETH',env:'mainnet',chain:999,expires:100}
 const sample={...meta,key:'hyperevm-mainnet',at:20,until:100,vol:4n,report:{
  observed:{book:{...meta,value:b},context:{...meta,value:{szDecimals:4,index:1,oracle:m.price,mark:m.price,funding:-1n}}},
  derived:{spreadBps:200n}}}
 const input=A.market(sample,sample.key,'ETH',30)
 assert.equal(input.funding,-1n)
 assert.equal(plan({},input).order,-5n*Q)
 assert.throws(()=>A.market(sample,'hyperevm-testnet','ETH',30))
 assert.throws(()=>A.market(sample,sample.key,'BTC',30))
 assert.throws(()=>A.market(sample,sample.key,'ETH',100))
 b.bids[0].size+=1n
 assert.throws(()=>A.market(sample,sample.key,'ETH',30))
})
test('source deposit requires exact calldata, token and sender events',()=>{
 const c=C.get('arc-mainnet'),w=S.word
 const r={owner,stage:'deposit',amount:'1000000'}
 const tx={from:owner,to:c.wallet,input:'0x47e7ef24'+w(c.usdc).slice(2)+w(r.amount).slice(2),value:'0x0'}
 const logs=[{address:c.wallet,topics:[S.events.deposit,w(c.usdc),w(owner),w(owner)],data:w(r.amount)},
  {address:c.usdc,topics:[S.events.token,w(owner),w(c.wallet)],data:w(r.amount)}]
 S.direct(c,r,tx,logs)
 assert.throws(()=>S.direct(c,r,tx,[...logs,logs[0]]))
 assert.throws(()=>S.direct(c,r,{...tx,from:c.minter},logs))
 assert.throws(()=>S.direct(c,r,tx,[logs[0]]))
 assert.throws(()=>S.direct(c,r,tx,[logs[0],{...logs[1],removed:true}]))
})
test('a network switch during receipt recovery cannot publish late success',async()=>{
 const j=journal()(),row=j.prepare(draft())
 await j.submit(row,save=>save({hash:S.word(1)}))
 const a=new AbortController()
 await assert.rejects(j.recover(row,a.signal,'','',async()=>{a.abort();return {state:'Finalized'}}))
 assert.equal(j.list(row.key,owner)[0].state,'Confirmation pending')
})
test('financial replay does not resurrect an expired quote',async()=>{
 const j=journal()(),row=j.prepare({...draft(),time:Date.now()-60000})
 await assert.rejects(j.submit(row,()=>assert.fail()),/Expired/)
 assert.equal(j.list(row.key,owner)[0].state,'Expired quote')
})
test('bounded scheduling avoids concurrent reads over the pool limit',async()=>{
 let active=0,peak=0
 const read=T.create(async()=>{peak=Math.max(++active,peak);await new Promise(resolve=>setTimeout(resolve,5));active--;return {}},Date.now,2)
 await Promise.all(Array.from({length:8},(_,id)=>read('url',{id})))
 assert.equal(peak,2)
})
