'use strict'
// Deterministic, mocked RPC boundary tests only. Placeholder proof bytes below
// are never signed, never sent to an external endpoint and have no authority.
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {ceremony,fixture}=require('./ceremony2311a.cjs')
const {verify2311a:verify}=require('./direct-preflight.cjs')
const abi=new E.Interface(require('../v5/out/AtomicAMM.sol/AtomicAMM.json').abi)
const input=fixture()
for(const k of Object.keys(input))if(E.isAddress(input[k]))input[k]=E.getAddress(E.dataSlice(E.id('test:'+k),12))
const p=ceremony(input),c=p.profile
const names=['controller','market','mandate','proofs','inert','review']
const codes=Object.fromEntries(names.map((n,i)=>[c[n],E.toBeHex(i+1)]))
const runtimes=Object.fromEntries(names.map(n=>[n,E.keccak256(codes[c[n]])]))
const deployment={input,manifestHash:p.manifestHash,runtimes}
const trader=E.getAddress(E.dataSlice(E.id('test-trader'),12))
const word=a=>E.zeroPadValue(a,32).toLowerCase()
function caseData(side,opts={}){
 const prime=side==='prime',trade=side!=='check'&&!prime,buy=side==='buy',now=1000n
 const method=prime?'prime':trade?'swapAtomic':'reconcileAtomic'
 const o={trader:prime?c.controller:trader,buy,size:trade?2000000000000000n:0n,maxIn:trade?buy?160000n:2000000000000000n:0n,
   minOut:trade?buy?2000000000000000n:120000n:0n,deadline:now+20n,version:5n,sequence:3n,nonce:1n,
   height:40n,anchor:E.id('anchor')}
 const obs={user:c.account,market:c.marketId,next:3n,size:0n,freeMargin:20000000n}
 const pair={info:{...obs,observedAt:998,evidence:E.id('w')},read:{...obs,observedAt:999,evidence:E.id('r')},
   firstHeight:55,nextHeight:56,firstBlock:E.id('h1'),nextBlock:E.id('h2'),sourceChain:999,asset:159}
 const m={feed:[70000000,70000000,1000000000000000000n,1000,1,1,1,0],
   price:70000000,time:999,book:E.id('book'),sourceBlock:pair.nextBlock}
 const sigs=['aa','bb','cc','dd'].map(x=>'0x'+x.repeat(65))
 if(opts.badProof)sigs[3]=sigs[1]
 if(opts.badAccount)pair.info.user=trader
 if(opts.badFeed)m.sourceBlock=E.id('stale')
 const iface=prime?new E.Interface(require('../v5/out/PublicLiquidity2311A.sol/PublicLiquidity2311A.json').abi):abi
 const data=iface.encodeFunctionData(method,trade||prime?[o,pair,m,sigs]:[o,pair,...sigs.slice(0,2)])
 const order={...Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='bigint'?String(v):v])),
   chain:99901,payer:trader,price:'70000000',operation:method,market:c.market,controller:c.controller,proofs:c.proofs,
   payloadHash:E.keccak256(data),capWei:'3000000',capPrice:'2',capUnits:'1500000',...opts.review}
 const id=E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['uint256','address','address','uint256'],[99901,c.market,trader,1]))
 function source(bad){
  return async(method,[a,b])=>{
   switch(method){
    case 'eth_chainId':return '0x1863d'
    case 'eth_getBlockByNumber':return {number:'0x42',hash:E.id('head'),timestamp:E.toQuantity(opts.time??1000)}
    case 'eth_gasPrice':return '0x2'
    case 'eth_feeHistory':case 'eth_maxPriorityFeePerGas':return null
    case 'eth_estimateGas':assert.equal(a.to,prime?c.controller:c.market);return '0xf4240'
    case 'eth_getBalance':return bad&&opts.poor?'0x0':'0x900000'
    case 'eth_getCode':return bad&&opts.code?'0x1234':codes[a]
    case 'eth_call':
     assert.equal(b,'0x42')
     if(a.to===c.controller&&a.data.length===10){
      if(a.data===E.id('review()').slice(0,10))return word(opts.badReview?c.market:c.review)
      return word(a.data===E.id('pool()').slice(0,10)?c.market:c.mandate)
     }
     assert.equal(a.to,prime?c.controller:c.market);assert.equal(a.from,trader);assert.equal(a.value,'0x0')
     assert.equal(a.data,data)
     return bad&&opts.returned?'0xdead':trade?id:'0x'
    default:assert.fail(method)
   }
  }
 }
 return {deployment,order,data,rpc:[source(false),source(true)]}
}
test('2311A new manifest, review helper and inert admin are disjoint and versioned',()=>{
 assert.equal(p.actions[0].name,'PublicLiquidity2311A')
 assert.equal(p.profile.review,E.getCreateAddress({from:c.controller,nonce:1}))
 assert.equal(p.profile.inert,E.getCreateAddress({from:c.controller,nonce:2}))
 assert.equal(p.profile.hedgeExecution,false)
 assert.equal(p.profile.maxResidual,p.profile.maxInventory)
 assert.equal(p.profile.roleDomain.verifyingContract,c.proofs)
 assert.equal(Object.keys(p.hashes).length,6)
 assert.throws(()=>ceremony({...input,priceCeiling:'200000001'}))
 assert.throws(()=>ceremony({...input,bootstrapPrice:'65000000'}))
 assert.throws(()=>ceremony({...input,independentAccount:input.witness}))
 const q=ceremony({...input,chain:99801})
 assert.notEqual(q.profile.marketId,c.marketId)
 assert.notEqual(q.manifestHash,p.manifestHash)
})
test('2311A mock transports separate four-proof opening, two-proof reconciliation and two wallet-paid swap directions',async()=>{
 for(const side of ['prime','check','buy','sell']){
  const request=caseData(side)
  const x=await verify(request)
  assert.equal(x.status,'PREFLIGHT_ONLY')
  assert.equal(x.proofCount,side==='check'?2:4)
  assert.equal(x.gas.limit,'1150000')
  assert(!JSON.stringify(x).includes(request.data))
 }
})
test('2311A rejects unreviewed payer, price, expired observation, review-helper mismatch and wrong V5',async()=>{
 await assert.rejects(verify(caseData('prime',{review:{payer:c.market}})),/TRADER/)
 await assert.rejects(verify(caseData('prime',{review:{price:'1'}})),/PRICE_ANCHOR/)
 await assert.rejects(verify(caseData('prime',{badProof:true})),/PROOFS/)
 await assert.rejects(verify(caseData('prime',{badReview:true})),/LINKS/)
 await assert.rejects(verify(caseData('prime',{time:1009})),/WINDOW/)
 await assert.rejects(verify(caseData('buy',{code:true})),/RUNTIME/)
 await assert.rejects(verify(caseData('sell',{review:{market:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6'}})),/DOMAIN/)
})

const D=require('../../vault/direct-model2311a.cjs')
const U=require('../../vault/direct2311a.cjs')
const {V}=require('../../vault/lp2311-model.cjs')
const wire=require('../../vault/direct-abi2311a.cjs').abi
const cfg={...c,pool:c.market,manifestHash:p.manifestHash,independentAccount:c.account,chain:99901}
const state={currentRoles:true,version:5n,b:10n**16n,q:700000n,fees:0n,supply:10n**16n,account:trader,time:1000n,
 wallet:[10n**18n,10000000n],free:[10n**16n,700000n]}
function direct(side,opts={}){
 const trade=side==='buy'||side==='sell'
 const s=side==='prime'?{...state,supply:0n,bootstrapPrice:0n}:state
 const {data,order}=caseData(side,opts)
 const w=D.terms(cfg,s,order.operation,side==='buy',BigInt(order.size),trade?BigInt(side==='buy'?order.maxIn:order.minOut):0n)
 return {w,s,v:D.inspect(cfg,s,w,data),data}
}
test('2311A browser ABI is interoperable with compiled signatures and binds price, context and terms',()=>{
 assert.equal(D.active(),false)
 assert.equal(direct('prime').v.price,70000000n)
 assert.equal(direct('check').v.sequence,3n)
 assert.equal(direct('buy').v.input,141654n)
 assert.equal(direct('sell').v.output,139748n)
 assert.throws(()=>direct('prime',{badProof:true}),/PROOFS/)
 assert.throws(()=>direct('sell',{badAccount:true}),/MARGIN/)
 const {s,w,data}=direct('buy')
 assert.throws(()=>D.inspect(cfg,s,{...w,version:'77'},data),/TERMS/)
 assert.throws(()=>D.inspect(cfg,{...s,time:1009n},w,data),/EXPIRED/)
 assert.throws(()=>D.inspect(cfg,s,w,data+'00'),/CANONICAL/)
 assert.throws(()=>D.terms(cfg,s,'prime',false,0n,0n),/POOL_STATE/)
 assert.throws(()=>D.terms(cfg,{...s,currentRoles:false},'swapAtomic',true,1n,1n),/MARKET/)
})
test('2311A browser receipts prove both token movements, fee increment, checkpoint, trade and ledger revisions',()=>{
 for(const side of ['buy','sell']){
  const {v}=direct(side)
  const hash=E.id(side),blockHash=E.id('block'),scope=E.id('scope')
  const row={tx:{from:trader,to:c.market},kind:'swapAtomic',v,hash}
  const logs=[]
  const push=(address,name,args)=>logs.push({address,transactionHash:hash,blockHash,
   ...wire.encodeEventLog(wire.getEvent(name),args)})
  push(c.market,'Checkpoint',[scope,v.sequence,v.info,v.read])
  push(c.market,'AtomicTrade',[scope,v.id,v.prices])
  push(c.market,'Swap',[v.id,trader,v.buy,v.size,[v.input,v.output,v.fee,v.price,0,9]])
  const base=v.before0+(v.buy?-v.output:v.input)
  const usd=v.before1+(v.buy?v.input:-v.output)-v.fee
  push(c.market,'Capital',[V.tokens[0],10,[base,0,0,0]])
  push(c.market,'Capital',[V.tokens[1],11,[usd,0,0,v.fee]])
  push(V.tokens[Number(v.buy)],'Transfer',[trader,c.market,v.input])
  push(V.tokens[Number(!v.buy)],'Transfer',[c.market,trader,v.output])
  assert.deepEqual(D.event(row,{logs,blockHash},cfg).reserves,[String(base),String(usd)])
  assert.throws(()=>D.event(row,{logs:logs.slice(0,-1),blockHash},cfg),/DELTA/)
  assert.throws(()=>D.event({...row,v:{...v,before1:1n}},{logs,blockHash},cfg),/LEDGER/)
 }
})
test('2311A wallet adapter rejects stale requests and increased gas, reserves ambiguous nonces without storing signatures',async()=>{
 const {data,v}=direct('sell')
 let memory,calls=0
 const store=U.journal(trader,{getItem:()=>memory,setItem:(k,x)=>{memory=x}},cfg)
 const quote={block:'12',hash:E.id('a'),chain:99901,legacy:true,limit:'1150000',maxFee:'2',priority:'0',ceiling:'2300000',price:'2'}
 const review={name:'swapAtomic',tx:{from:trader,to:c.market,data,value:'0x0'},nonce:'0x8',fees:{quote},v}
 const attempt=next=>U.handoff({review,next,store,valid:()=>true,send:async()=>{calls++;throw Error('connection dropped')}})
 await assert.rejects(attempt(review),/EXPIRED/)
 review.v={...v,until:BigInt(Math.floor(Date.now()/1000))+10n}
 await assert.rejects(attempt({...review,fees:{quote:{...quote,maxFee:'3'}}}),/GAS_REVIEW/)
 assert.equal(calls,0)
 await assert.rejects(attempt(review),/UNKNOWN/)
 assert.equal(calls,1)
 assert.equal(store.pending().payloadHash,E.keccak256(data))
 assert(!memory.includes('aa'.repeat(65)))
 await assert.rejects(attempt(review),/PENDING/)
 assert.equal(calls,1)
})

test('2311A first bilateral allowances are exact and separate from proof timing and AMM authorization',()=>{
 const s={...state,controller:cfg.controller,supply:0n,bootstrapPrice:0n,allowance:[0n,0n]}
 const b=1000000000000000n,q=80000n
 const x=D.openingAllowance(cfg,s,b,q)
 assert.equal(x.tx.to,V.tokens[0])
 assert.equal(x.tx.data,wire.encodeFunctionData('approve',[cfg.controller,b]))
 const y=D.openingAllowance(cfg,{...s,allowance:[b,0n]},b,q)
 assert.equal(y.tx.to,V.tokens[1])
 assert.equal(y.tx.data,wire.encodeFunctionData('approve',[cfg.controller,q]))
 assert.equal(D.openingAllowance(cfg,{...s,allowance:[b,q]},b,q),null)
 assert.equal(D.openingAllowance(cfg,{...s,allowance:[b+1n,q]},b,q).a.amount,0n)
 assert.throws(()=>D.openingAllowance(cfg,s,b,100001n),/LIMIT/)
 assert.throws(()=>D.openingAllowance(cfg,{...s,supply:b},b,q),/POOL_STATE/)
})
