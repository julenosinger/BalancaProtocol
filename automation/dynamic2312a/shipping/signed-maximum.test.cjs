'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {ceiling}=require('./signed-maximum.cjs')
const W=10n**18n
function review(buy,size,{balance=2n*W,approval=false,margin=100000000n,indemnity=margin,mode='STARTUP_MAXIMUM'}={}){
 const f={pricedSize:size,oracle:67000000n,bestAsk:67000000n,infoPosition:-W/10n,readPosition:-W/10n,
  marginBps:2000n,costBps:1n,volatilityBps:2n,hedgeDepth:W,bidDepth:W,askDepth:W,openOrders:0n,
  sourceChain:999,asset:159,freeInfo:margin,freeRead:margin}
 const q={input:buy?size*67000000n/W:size,output:buy?size:size*67000000n/W,riskBps:3n}
 const t={kind:'swap',s:{x:W/8n,y:8375000n,a:balance,b:balance},q,
  message:{size,buy,executorFee:1200n},total:q.input+1200n,approvals:approval?[{}]:[]}
 return ceiling(t,f,{mode},indemnity)
}
test('Pre-funded buy headroom can exceed the V5 ceiling, attested size still required',()=>{
 const first=review(true,W/1000n)
 a.equal(first.candidate,W/40n)
 a.equal(first.attained,false)
 a.equal(review(true,first.candidate).attained,true)
 a.equal(review(true,first.candidate,{approval:true}).attained,false)
 a.throws(()=>review(true,first.candidate+1n),/MAX_STATE/)
 const scarce=review(true,W/1000n,{balance:170000n})
 a.ok(scarce.candidate>W/1000n&&scarce.candidate<W/200n)
})
test('Sale is bounded by inventory margin, exact units and available balance, never hedge lot',()=>{
 const n=W/1000n,balance=n+1200n
 a.deepEqual(review(false,n,{balance}),{candidate:n,attained:true})
 a.deepEqual(review(false,n,{balance,mode:'Price2312A'}),{candidate:balance-1n,attained:false})
 const indemnity=1750710n
 a.deepEqual(review(false,n,{indemnity}),{candidate:n,attained:true})
 a.throws(()=>review(false,n,{indemnity:indemnity-1n}),/MAX_STATE/)
 a.throws(()=>review(true,n,{indemnity:1683374n}),/MAX_STATE/)
 const scarce=review(false,n,{margin:3600000n})
 a.ok(scarce.candidate>n&&scarce.candidate<review(false,n).candidate)
 a.equal(review(false,scarce.candidate,{margin:3600000n}).attained,true)
 a.throws(()=>review(false,scarce.candidate+1n,{margin:3600000n}),/MAX_STATE/)
})
