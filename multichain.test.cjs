const test=require('node:test')
const assert=require('node:assert/strict')
const C=require('./multi/registry')
const G=require('./multi/gateway')
const L=require('./multi/protocol')
const {session}=require('./market/session')
const owner='0x'+'a'.repeat(40)
const Q=10n**18n
const word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0')
const chains=['testnet','hyperevm-testnet','arc-testnet','mainnet','hyperevm-mainnet','arc-mainnet']
function wallet(c,{chain=c.chain,units=6,amount=2000000n}={}){
 return async(method,params)=>{
  if(method==='eth_chainId')return '0x'+chain.toString(16)
  if(method==='eth_getBlockByNumber')return {number:'0x4',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash:word(1)}
  if(method==='eth_getBalance')return word(2n*Q+99n)
  if(method==='eth_getCode')return '0x6001'
  if(method==='eth_call'){
   const {data,to}=params[0]
   assert.equal(params[1],'0x4')
   const wrap=to===c.wrapped
   if(data==='0x313ce567')return word(wrap?18:units)
   if(data==='0x95d89b41')return word(32)+word(wrap?5:4).slice(2)+(wrap?'5748595045':'55534443').padEnd(64,'0')
   return word(wrap?Q:amount)
  }
  throw Error('Unexpected '+method)
 }
}
for(const [i,key] of chains.entries())test('registry and pinned wallet '+key,async()=>{
 const c=C.get(key)
 assert.equal(c.chain,[99801,998,5042002,99901,999,5042][i])
 assert.equal(c.domain,[null,19,26][i%3])
 assert(Object.isFrozen(c))
 const result=await C.balances(c,owner,wallet(c))
 assert.equal(result.usdc,2000000n)
 assert.equal(result.native,2n*Q+99n)
 if(!c.domain)assert.equal(result.wrapped,Q)
 await assert.rejects(C.balances(c,owner,wallet(c,{units:18})),/decimals/)
 await assert.rejects(C.balances(c,owner,wallet(c,{chain:1})),/network/)
 if(c.domain===26)await assert.rejects(C.balances(c,owner,wallet(c,{amount:0n})),/Inconsistent/)
})
test('incompatible wallet and declined requests do not trigger addition',async()=>{
 const c=C.get('mainnet'),calls=[]
 await assert.rejects(C.switchChain(c,{}))
 await assert.rejects(C.switchChain(c,{request:async x=>{calls.push(x.method);throw Error('denied')}}))
 assert.deepEqual(calls,['wallet_switchEthereumChain'])
})
test('add network only on 4902 and verify post-switch chain',async()=>{
 let n=0
 const c=C.get('arc-mainnet')
 await C.switchChain(c,{request:async({method,params})=>{
  if(!n++)throw Object.assign(Error(),{code:4902})
  if(method==='wallet_addEthereumChain')assert.equal(params[0].nativeCurrency.symbol,'USDC')
  if(method==='eth_chainId')return '0x13b2'
 }})
 assert.equal(n,4)
})
for(const key of chains.filter(k=>k.includes('-')))test('Gateway estimate binds recipient, chain pair and exact amount '+key,async()=>{
 const c=C.get(key),dest=G.pair(c)
 assert.equal(dest.env,c.env)
 assert.notEqual(c.domain,dest.domain)
 assert.throws(()=>G.specFor(c,owner,'0x'+'0'.repeat(40),1n))
 const spec=G.specFor(c,owner,owner,1000000n)
 const reply={fees:{token:'USDC'},body:[{burnIntent:{maxFee:'17',maxBlockHeight:'999',spec:{...spec,destinationCaller:'0x'+'0'.repeat(40)}}}]}
 const t=await G.quote(c,spec,null,async()=>reply)
 assert.equal(t.message.maxFee,'17')
 assert.equal(t.message.spec.destinationContract,'0x'+dest.minter.slice(2).toLowerCase().padStart(64,'0'))
 reply.body[0].burnIntent.spec.destinationRecipient=word(5)
 await assert.rejects(G.quote(c,spec,null,async()=>reply),/recipient/i)
})
test('no direct Gateway to Elysium, no L1Read on Arc, no unsigned network aliases',async()=>{
 assert.throws(()=>G.pair(C.get('testnet')))
 assert.throws(()=>C.get('__proto__'))
 await assert.rejects(C.l1(C.get('arc-mainnet'),'ETH'))
})
test('L1Read resolves different indexes and units on each network',async()=>{
 for(const key of ['hyperevm-testnet','hyperevm-mainnet']){
  const c=C.get(key),index=c.env==='mainnet'?1:0
  const result=await C.l1(c,'ETH',null,async(url,x)=>{
   if(x.type==='meta')return {universe:[...Array(index).fill({name:'BTC'}),{name:'ETH',szDecimals:4}]}
   if(x.method==='eth_call'){
    assert.equal(x.params[0].data,word(index))
    assert.match(x.params[0].to,/080[67]$/)
   }
   return {id:x.id,jsonrpc:'2.0',result:await wallet(c,{amount:125n})(x.method,x.params)}
  })
  assert.equal(result.oracle,125n*10n**16n)
 }
})
test('invalid HYPE book cannot trip BTC, ETH or SOL circuits',async()=>{
 const counts={}
 const s=session({post:async(_,x)=>{
  if(x.type==='l2Book'){
   counts[x.coin]=(counts[x.coin]||0)+1
   if(x.coin==='HYPE')return {}
   return {time:Date.now(),coin:x.coin,levels:[[{px:'1',sz:'1'}],[{px:'2',sz:'1'}]]}
  }
  throw Error('Offline')
 }})
 for(const name of ['HYPE','HYPE','HYPE','HYPE','ETH','SOL','BTC']){
  const r=(await s.read('testnet',name))({size:Q,side:'sell'})
  if(name!=='HYPE')assert.equal(r.derived.bid,Q)
 }
 assert.equal(counts.HYPE,3)
 await s.read('mainnet','HYPE')
 assert.equal(counts.HYPE,4)
})
test('rate limits apply across markets to only the affected query',async()=>{
 let calls=0
 const s=session({post:async(_,x)=>{
  if(x.type==='l2Book')throw Object.assign(Error('429'),{cooldown:30000})
  if(x.type==='metaAndAssetCtxs')calls++
  throw Error('offline')
 }})
 await s.read('mainnet','HYPE')
 const r=(await s.read('mainnet','ETH'))({side:'buy',size:Q})
 assert.equal(r.observed.book.error,'circuit open')
 assert.equal(calls,2)
})
const lot={mode:'simulation',owner:'protocol',id:'a',asset:'WHYPE',amount:10n*Q,locked:Q,chain:'Elysium'}
const account=(p=0n,free=2000n)=>L.inventory([lot],'HYPE',0n,p*Q,0n,free*Q)
const opts={price:65n*Q,depth:20n*Q,ratio:10000n,maxSize:20n*Q,maxBps:30n,impactBps:5n,funding:0n,orders:[],lot:Q/100n}
test('inventory excludes personal balances and duplicate lots, committed inventory still bears delta',()=>{
 assert.throws(()=>L.inventory([lot,lot],'HYPE',0n,0n,0n,0n))
 assert.throws(()=>L.inventory([{...lot,owner:'wallet'}],'HYPE',0n,0n,0n,0n))
 assert.equal(account().available,9n*Q)
 assert.equal(account().residual,10n*Q)
})
test('full and partial hedges respect depth, target and overhedge',()=>{
 assert.equal(L.decide(account(),opts).order,-10n*Q)
 assert.equal(L.decide(account(),{...opts,ratio:5000n}).order,-5n*Q)
 assert.equal(L.decide(account(),{...opts,depth:Q}).residual,9n*Q)
 assert.equal(L.decide(account(-12n),opts).order,2n*Q)
 assert.equal(L.decide(account(-10n),opts).order,0n)
})
test('no directional reversal until confirmed close and no new risk on margin failure',()=>{
 assert.equal(L.decide(account(3n),opts).order,-3n*Q)
 assert.equal(L.decide(account(0n,0n),opts).order,0n)
 assert.equal(L.decide(account(),{...opts,impactBps:500n}).order,0n)
 assert(L.decide(account(),{...opts,dynamic:true,funding:-10n}).order>-10n*Q)
})
test('pending fills never duplicate orders',()=>{
 const order={id:'1',quantity:-4n*Q,filled:Q}
 assert.throws(()=>L.reconcile(-Q,[order,order]))
 const d=L.decide(account(-1n),{...opts,orders:[order]})
 assert.equal(d.projected,-4n*Q)
 assert.equal(d.order,0n)
 assert.equal(d.canExecute,false)
})
test('Gateway deposit and transfer reconcile once across interruption',()=>{
 for(const [from,to] of [['Arc','Gateway'],['Gateway','HyperEVM'],['Gateway','Arc']]){
  let s={from,to,index:0,initial:100n,balances:{[from]:100n,[to]:0n},pending:0n,fee:2n,amount:20n}
  for(let i=1;i<=5;i++){
   s=L.advance(structuredClone(s))
   assert.equal(s.balances[from]+s.balances[to]+s.pending,98n)
   assert.equal(s.pending,i<4?20n:0n)
  }
  assert.throws(()=>L.advance(s))
 }
})
test('router accounts for gas, disabled paths and liquidity',()=>{
 const rows=L.routes({Arc:999999n,Gateway:999999n,HyperEVM:999999n,Elysium:999999n,HyperCore:0n},200000n,
  {Arc:{enabled:false},Gateway:{liquidity:0n},HyperEVM:{gasBudget:0n}})
 assert.equal(rows[0].source,'Elysium')
 assert.equal(rows.filter(r=>r.eligible).length,1)
})
for(const key of chains.filter(k=>k.includes('-')))test('mock only · approval, deposit, forwarded signature, recovery and destination '+key,async t=>{
 const c=C.get(key),signal=new AbortController().signal
 const callLog=[],journal=[]
 let allowance=0n,account=owner
 const provider={async request({method,params}){
  if(method==='eth_chainId')return '0x'+c.chain.toString(16)
  if(method==='eth_accounts')return [account]
  callLog.push(method)
  if(method==='eth_signTypedData_v4'){
   const msg=JSON.parse(params[1]).message
   assert.equal(msg.spec.sourceDomain,c.domain)
   assert.equal(msg.maxFee,'123')
   return '0x'+'99'.repeat(65)
  }
  assert.equal(method,'eth_sendTransaction')
  const tx=params[0]
  if(tx.to===c.usdc){
   assert(tx.data.startsWith('0x095ea7b3'))
   allowance=BigInt('0x'+tx.data.slice(-64))
  }else{
   assert.equal(tx.to,c.wallet)
   assert(tx.data.startsWith('0x47e7ef24'))
  }
  return word(99)
 }}
 const original=globalThis.window
 globalThis.window={ethereum:provider}
 t.after(()=>{globalThis.window=original})
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const x=opts.body?JSON.parse(opts.body):null
  if(url.endsWith('/balances'))return Response.json({token:'USDC',balances:[{domain:c.domain,depositor:owner,balance:'10'}]})
  if(url.includes('/estimate?'))return Response.json({body:[{burnIntent:{...x[0],maxFee:'123',maxBlockHeight:'1000'}}],fees:{token:'USDC'}})
  if(url.includes('/transfer?')){
   assert.equal(x[0].signature.length,132)
   return Response.json({transferId:'test-transfer',attestation:'mock',signature:'mock'})
  }
  if(url.endsWith('/transfer/test-transfer'))return Response.json({transferId:'test-transfer',status:'finalized',transactionHash:word(98)})
  const network=[c,G.pair(c)].find(a=>a.rpcURL===url)
  assert(network)
  const data=x.method==='eth_call'?x.params[0]?.data||'':''
  let result
  if(x.method==='eth_getTransactionReceipt')result={transactionHash:x.params[0],blockNumber:'0x4',blockHash:word(1),status:'0x1'}
  else if(data.startsWith('0xdd62ed3e'))result=word(allowance)
  else if(data.startsWith('0x095ea7b3'))result=word(1)
  else if(data.startsWith('0x47e7ef24'))result='0x'
  else if(x.method==='eth_estimateGas')result='0x5208'
  else if(x.method==='eth_gasPrice')result='0x10'
  else result=await wallet(network)(x.method,x.params)
  return Response.json({id:x.id,jsonrpc:'2.0',result})
 })
 const save=r=>{journal.push(r);return r}
 const preview=kind=>G.preview(c,owner,owner,1000000n,kind,signal)
 const approve=await preview('deposit')
 assert.equal(approve.stage,'approve')
 assert.equal(callLog.length,0)
 account='0x'+'b'.repeat(40)
 await assert.rejects(G.authorize(approve,provider,signal,save),/Wallet changed/)
 assert.equal(callLog.length,0)
 account=owner
 await G.authorize(approve,provider,signal,save)
 assert.equal(allowance,1000000n)
 const deposit=await preview('deposit')
 assert.equal(deposit.stage,'deposit')
 await G.authorize(deposit,provider,signal,save)
 const plan=await preview('transfer')
 const transfer=await G.authorize(plan,provider,signal,save)
 assert.equal(transfer.attested,true)
 assert.equal(journal.at(-2).salt,transfer.salt)
 assert(!JSON.stringify(journal).includes('99'.repeat(65)))
 assert.match((await G.track(c,transfer.transferId,signal)).status,/Included/)
 assert.deepEqual(callLog,['eth_sendTransaction','eth_sendTransaction','eth_signTypedData_v4'])
})
test('simulated EL1Read depth, flash crash and unavailable inputs remain outside live markets',()=>{
 const thin=L.simulatedMarket(65n*Q,20n*Q,5n,'Thin')
 assert.equal(thin.depth,2n*Q)
 assert.equal(L.decide(account(),{...opts,...thin}).order,-2n*Q)
 const crash=L.simulatedMarket(65n*Q,20n*Q,5n,'Crash')
 assert.equal(crash.mark,39n*Q)
 assert.equal(L.decide(account(),{...opts,...crash}).order,0n)
 assert.equal(L.simulatedMarket(Q,Q,1n,'Unavailable').depth,null)
})
test('market anchors follow the selected Arc and HyperEVM network without Elysium reads',async()=>{
 for(const key of chains.filter(k=>k.includes('-'))){
  const c=C.get(key),urls=new Set()
  const s=session({post:async(url,x)=>{
   urls.add(url)
   if(x.type)throw Error('offline')
   return {id:x.id,jsonrpc:'2.0',result:await wallet(c)(x.method,x.params)}
  }})
  const report=(await s.read(c.env,'ETH',c))({side:'buy',size:Q})
  assert.deepEqual(urls,new Set([c.infoURL,c.rpcURL]))
  assert.equal(report.observed.rpc.value.chain,c.chain)
  await assert.rejects(s.read(c.env,'HYPE',{...c,rpcURL:'other'}))
 }
})
