'use strict'
const a=require('node:assert/strict'),{test}=require('node:test')
const E=require('../../vault/node_modules/ethers')
const {policyHash,coverage}=require('./mainnet.cjs')
const {identity}=require('./client.cjs')
const {reconcile,requirement,snapshot,audit}=require('./segregation.cjs')
const L=require('../live239/release.json')
const money=require('../live2311/cost-policy.cjs')
const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
const size=10n**15n
function fixture(){
 const c={chain:99901,mode:'SIGNED',base:L.tokens[0],usd:L.tokens[1],guardian:addr(90),pool:addr(91),owner:addr(92),
  hedge:addr(93),executor:addr(94),excluded:[addr(95)],observers:[96,97,98,99].map(addr),firstNonce:0n,
  market:E.id('fixture'),mandate:E.id('mandate'),startupPolicy:E.id('cold'),openingNative:4n*10n**15n}
 const s={x:40n*size,y:2680000n,supply:40n*size,now:1000n,at:{blockTag:100},block:E.id('fixture-100'),
  key:identity(c),paused:false,rev:1n}
 const f={sourceChain:999,asset:159,revision:1n,infoPosition:-20n*size,readPosition:-20n*size,
  oracle:67000001n,freeInfo:900000n,freeRead:1000000n,hedgeDepth:80n*size,bidDepth:100n*size,askDepth:100n*size,
  openOrders:0n,marginBps:2000,costBps:1,volatilityBps:2n,validUntil:1015n,pricedSize:size}
 const t={kind:'swap',s,q:{input:size,output:66800n},message:{size,buy:false,executorFee:2n},total:size+2n,deadline:1014n}
 const review={ticket:t,coverage:coverage(f,t),submissionEnabled:false,legacyVerified:true}
 const d={chain:c.chain,market:c.market,pool:c.pool,policyHash,startupPolicy:c.startupPolicy,executor:c.executor,
  reconciled:true,exclusive:true,pending:false,native:c.openingNative,usdc:0n,whype:0n,approval:0n,output:0n,nonce:0n,
  pendingNonce:0n,at:1000000,anchor:s.block,receipts:[],slots:[false,true].map(buy=>({buy,count:0,cost:0n,fees:0n}))}
 const row={hashes:L.tokensHash.slice(),amounts:[[s.x+2n,0n],[s.y+3n,0n]],lp:[0n,0n],nonce:[0n,0n,0n],native:d.native}
 const run=(peer=structuredClone(row),end=1001000)=>reconcile(c,review,f,d,[row,peer],1000000,end)
 return {c,t,s,f,d,row,review,run}
}

test('segregation uses exact integer collateral at the adverse mark for long and short positions',()=>{
 const {f,t,s}=fixture()
 for(const [pos,peak] of [[-40n,40n],[-20n,21n],[0n,41n],[20n,61n]]){
  f.infoPosition=f.readPosition=pos*size
  const r=requirement(f,t)
  a.equal(r.peak,peak*size)
  a.equal(r.capacity,coverage(f,t).capacity)
  const due=peak*size*67335002n*2003n
  a.ok(r.needed*10n**22n>=due&&(r.needed-1n)*10n**22n<due)
  for(const k of ['freeInfo','freeRead']){
   a.doesNotThrow(()=>requirement({...f,[k]:r.needed},t))
   a.throws(()=>requirement({...f,[k]:r.needed-1n},t),/SHORTFALL/)
  }
  for(const k of ['bidDepth','askDepth','hedgeDepth'])a.throws(()=>requirement({...f,[k]:r.peak-1n},t),/SHORTFALL/)
 }
 const buy={...t,message:{buy:true,size,executorFee:2n},q:{input:67100n,output:size},total:67102n}
 a.equal(requirement(f,buy).peak,60n*size)
 a.equal(requirement({...f,pricedSize:0n},{kind:'join',s,a:size,b:67000n}).peak,61n*size)
 a.throws(()=>requirement({...f,pricedSize:0n},{kind:'join',s:{...s,supply:0n},a:size,b:67000n}),/JOIN/)
})
test('unaccounted gifts, fees, legacy and external collateral remain separate',()=>{
 const {run,row,review,c,d}=fixture()
 const out=run()
 a.equal(out.uncreditedWHYPE,2n);a.equal(out.uncreditedUSDC,3n)
 a.equal(out.submissionEnabled,false);a.equal(out.certified,false)
 a.throws(()=>run(row),/UNCONFIRMED_BALANCES/)
 a.throws(()=>run({...structuredClone(row),native:0n}),/UNCONFIRMED_BALANCES/)
 a.throws(()=>run(undefined,1014000),/AUDIT_EXPIRED/)
 for(const [obj,k,v,code] of [[row,'lp',[1n,0n],/VAULT/],[row,'hashes',L.tokensHash.slice().reverse(),/TOKEN/],
   [c,'executor',L.executor,/ECONOMIC_SCOPE/],[c,'owner',c.hedge,/ECONOMIC_SCOPE/],[c,'hedge',c.excluded[0],/ECONOMIC_SCOPE/],
   [d,'anchor',c.market,/BINDING/],[review,'legacyVerified',false,/BINDING/],[review.coverage,'capacity',0n,/CALCULATION/],
   [row,'nonce',[0n,0n,1n],/EXECUTOR_BALANCES/],[c,'openingNative',d.native+1n,/NATIVE_RECONCILIATION/]]){
  const old=obj[k];obj[k]=v;a.throws(()=>run(),code);obj[k]=old
 }
 row.amounts[0][0]-=3n
 a.throws(()=>run(),/VAULT/)
})
test('an executor loss on either side prevents a positive economic review',()=>{
 for(const buy of [true,false]){
  const {d,run,row}=fixture()
  const gas=300000n,cost=gas*100000000n
  const fee=buy?(cost*money.batch+money.net-1n)/money.net:money.unwrap+cost
  d.receipts.push({chain:d.chain,pool:d.pool,market:d.market,executor:d.executor,kind:'settle',confirmed:true,
   reconciled:true,hash:E.id('signed-order'),blockHash:E.id('block-90'),nonce:0n,block:90,gas,limit:350000n,cost,policyHash,buy,fee})
  d.pendingNonce=d.nonce=1n;row.nonce.fill(1n)
  d.native-=cost;row.native=d.native
  const key=buy?'usdc':'whype',i=Number(buy)
  d.slots[i]={buy,count:1,cost,fees:fee}
  row.amounts[i][1]=d[key]=fee
  a.equal(run().scope,'SIGNED_SNAPSHOT_ONLY')
  d.receipts[0].fee--;d.slots[i].fees--;d[key]--;row.amounts[i][1]--
  a.throws(()=>run(),/Prior deficit/)
 }
})
test('pinned read is bounded to one block with an explicit pending nonce check and closing header',async()=>{
 const {c,s}=fixture()
 const methods=[]
 let moved=false
 const rpc={async send(method,args){
  methods.push(method)
  switch(method){
   case 'eth_chainId':return E.toQuantity(99901)
   case 'eth_getBlockByNumber':
    a.equal(args[0],'0x64')
    return {number:'0x64',hash:moved&&methods.length>2?c.market:s.block,timestamp:'0x3e8'}
   case 'eth_getTransactionCount':a.ok(['0x64','latest','pending'].includes(args[1]));return '0x0'
   case 'eth_getBalance':case 'eth_getCode':a.equal(args[1],'0x64');return '0x10'
   case 'eth_call':a.equal(args[1],'0x64');a.match(args[0].data,/^0x70a08231/);return E.ZeroHash
   default:throw Error('Unexpected method')
  }
 }}
 const r=await snapshot(rpc,c,s)
 a.equal(methods.length,15)
 a.deepEqual(r.nonce,[0n,0n,0n])
 methods.length=0;moved=true
 await a.rejects(snapshot(rpc,c,s),/FORK/)
 await a.rejects(audit({config:{...c,executor:L.executor}}),/ECONOMIC_SCOPE/)
})

test('USDC proceeds must be converted separately even when combined balances can be reconciled',()=>{
 const {d,row,run}=fixture()
 const fee=money.unwrap+30000000n
 function add(kind,detail){
  const nonce=d.nonce++
  d.pendingNonce=d.nonce
  d.receipts.push({chain:d.chain,market:d.market,pool:d.pool,executor:d.executor,nonce,policyHash,
   kind,block:37,blockHash:E.id('height-37'),hash:E.id('receipt-'+nonce),confirmed:true,reconciled:true,
   cost:30000000n,gas:30000n,...detail})
  d.native-=30000000n
 }
 add('settle',{buy:false,fee,limit:34500n})
 for(let i=0;i<4;i++)add('settle',{buy:true,fee:money.batch/4n,limit:34500n})
 add('approve',{amount:money.batch})
 add('batch',{buy:true,fee:0n,spent:money.batch,received:money.floor})
 add('unwrap',{converted:money.floor})
 row.native=d.native+=money.floor
 row.nonce.fill(d.nonce)
 row.amounts[0][1]=d.whype=fee
 d.slots[0]={buy:false,count:1,cost:30000000n,fees:fee}
 d.slots[1].count=4
 a.equal(run().scope,'SIGNED_SNAPSHOT_ONLY')
 d.receipts.at(-1).converted++
 row.native++;d.native++
 row.amounts[0][1]--;d.whype--
 a.throws(()=>run(),/MIXED_CONVERSION/)
})

test('local gas evidence distinguishes a cold maximum and an intentionally reverted order',()=>{
 const {check}=require('./segregated-cost.cjs')
 // Shape-only fixture. Never presented as a receipt.
 const rows=['local creation','approval','approval','join','sell','buy','reverted','exit','exit']
  .map((kind,i)=>({kind,block:i+1,gas:'30000'}))
 for(const i of [4,5]){
  const buy=i===5,need=buy?1n:money.unwrap+34500000n
  rows[i].cost={buy,units:rows[i].gas,actualCost:'30000000',projected:'30000000',ceiling:'34500000',
   localOnly:true,submissionEnabled:false,conversionReserve:String(buy?0n:money.unwrap),fullCoverage:String(need),
   reviewedFee:String(need+(buy?0n:1n)),status:buy?'ECONOMIC_AUTHORIZATION_REQUIRED':'GAS_REVIEW'}
 }
 rows[6].cost='60000000'
 const verify=()=>check({chain:99901,localOnly:true,rows})
 const report=verify()
 a.equal(report.liveCredit,0);a.equal(report.revert.fee,0n)
 a.equal(report.sell.difference,1n);a.equal(report.buy.difference,0n)
 rows[5].cost.fullCoverage='2';a.throws(verify)
 rows[5].cost.fullCoverage='1';rows[4].cost.actualCost='36000000';a.throws(verify)
})
