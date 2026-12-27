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
