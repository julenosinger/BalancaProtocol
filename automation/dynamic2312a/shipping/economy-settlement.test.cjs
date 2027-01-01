'use strict'
// Arithmetic fixtures only. They cannot satisfy the private entry point's
// signed market, provider identity, finalized chain or archive requirements.
const {test}=require('node:test'),a=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {matched,conversion,evidence}=require('./economy-settlement.cjs')
const {project}=require('./economy-ledger.cjs')
const {batch,floor,unwrap}=require('../../live2311/cost-policy.cjs')
const W=10n**18n,S=W/1000n,P=67000000n
const word=i=>'0x'+String(i).padStart(64,'0')
function fixture(){
 let s={x:40n*S,y:2680000n,supply:40n*S,shares:40n*S,a:W,b:10000000n,
  fee:0n,nonce:0n,rev:1n,capital:1n,paused:false}
 const orders=[],fills=[]
 for(const buy of [false,true]){
  const i=+buy,at=1000000+2000*i
  const f={sourceChain:999,asset:159,freeInfo:10n**8n,freeRead:10n**8n,
   bid:P,ask:P,bestBid:P,bestAsk:P,oracle:P,infoPosition:-s.x,readPosition:-s.x,openOrders:0n,
   hedgeDepth:W,bidDepth:W,askDepth:W,volatilityBps:2n,costBps:1,marginBps:2000,
   pricedSize:S,observed:BigInt(at/1000),validUntil:BigInt(at/1000)+15n}
  const order={owner:'0x'+'11'.repeat(20),buy,size:S,executorFee:2n,maxIn:buy?67110n:S+2n,minOut:buy?S:66892n,maxPoolFee:67n,nonce:s.nonce}
  const q={input:buy?67108n:S,output:order.minOut,capacity:s.x*36n/100n,impactBps:3n,
   riskBps:3n,skewBps:0n,poolFee:67n,bookBound:buy?67335n:66665n}
  const ticket={kind:'swap',s,q,message:order,total:order.maxIn,deadline:f.validUntil,digest:word(10+i)}
  const plan={kind:'swap',order,f},hash=word(i+1)
  orders.push({ticket,plan,hash,at})
  s={...project(ticket,plan).after,paused:false}
  fills.push({hash,digest:ticket.digest,at:at+200,anchor:word(20+i),
   fills:[{id:word(30+i),at:at+100,qty:String(buy?S:-S),price:String(P),fee:'1'}],
   positionInfo:String(-s.x),positionL1:String(-s.x),freeInfo:'10000000',freeL1:'10000000',
   minimumFree:'10000000',depth:String(W),pending:false,orders:0,
   beforeUSDC:String(200000000-2*i),afterUSDC:String(200000000-2*(i+1)),
   realizedUSDC:'0',fundingUSDC:'-1',operatingUSDC:'1',operatingWei:'1'})
 }
 return {orders,fills}
}
test('a verified existing lot can back a smaller closed inventory cycle without per-swap hedge fills',()=>{
 const {closedInventory}=require('./inventory-cycle.cjs')
 const {orders,fills}=fixture()
 const c={market:word(111),hedge:'test',mandate:word(120),hedgeStepWHYPE:String(10n*S),hedgeMinimumUSDC:'10000000'}
 const open={market:c.market,hedge:c.hedge,mandate:c.mandate,at:500000,fillId:word(988),anchor:word(989),
  baseWHYPE:String(40n*S),priceUSDC:'260000000',openFeeUSDC:'1',closeReserveUSDC:'1',carryAndSlippageUSDC:'0'}
 for(const [i,j] of fills.entries()){
  const f=orders[i].plan.f
  f.infoPosition=f.readPosition=-40n*S
  j.positionInfo=j.positionL1=String(-40n*S)
  j.fills=[]
  j.beforeUSDC=String(200000000-i);j.afterUSDC=String(199999999-i)
 }
 const run=()=>closedInventory(orders,fills,open,c)
 const x=run()
 a.equal(x.lpFeesUSDC,134n)
 a.equal(x.conservativeNetUSDC,76n)
 a.equal(x.peakResidualUSDC,67335n)
 a.equal(x.executable,false)
 a.throws(()=>matched(orders,fills),/FILL_COUNT/)
 for(const [obj,k,v] of [[open,'priceUSDC','67000000'],[open,'at',1000001],
  [fills[1],'positionL1','0'],[fills[0],'minimumFree','600000'],
  [fills[0],'pending',true],[fills[1],'realizedUSDC','1'],[fills[0],'fills',[{}]]]){
  const old=obj[k];obj[k]=v;a.throws(run);obj[k]=old
 }
 open.openFeeUSDC='200'
 a.equal(run().covered,false)
})
test('actual paired inventory accounting excludes the LP fee and all latent hedge credit',()=>{
 const {orders,fills}=fixture()
 const out=matched(orders,fills)
 a.equal(out.covered,true)
 a.equal(out.conservativeNetUSDC,76n)
 a.equal(out.lpFeesUSDC,134n)
 a.equal(out.hedgeCashChangeUSDC,-4n)
 const loss=structuredClone(fills)
 loss[1].realizedUSDC='-50';loss[1].afterUSDC=String(BigInt(loss[1].afterUSDC)-50n)
 const z=matched(orders,loss)
 a.equal(z.conservativeNetUSDC,26n)
 a.equal(z.covered,false)
 a.equal(z.legs[1].postCostUSDC,-12n)
 const bad=structuredClone(fills)
 bad[0].operatingUSDC='42'
 a.equal(matched(orders,bad).covered,false)
})
test('fill direction, uniqueness, margin, slippage, identity, cash, position and expiry fail closed',()=>{
 const {orders,fills}=fixture()
 for(const change of [j=>j.fills[0].qty=String(S),j=>j.fills[0].qty='-1',
  j=>j.fills[0].id=fills[1].fills[0].id,j=>j.positionL1='0',j=>j.pending=true,
  j=>j.minimumFree='1',j=>j.depth='1',j=>j.at+=16000,j=>j.hash=word(41),
  j=>j.beforeUSDC='999999999',j=>j.orders=1,j=>j.fundingUSDC='-0',j=>j.untracked='1']){
  const bad=structuredClone(fills)
  change(bad[0]);a.throws(()=>matched(orders,bad))
 }
 const adverse=structuredClone(fills)
 adverse[0].fills[0].price=String(P-100000n)
 a.equal(matched(orders,adverse).covered,false)
 a.throws(()=>matched(orders.slice(0,1),fills.slice(0,1)),/UNMATCHED/)
})
test('two external pins and source roots are required even for byte-identical normalized rows',()=>{
 const pin=x=>createHash('sha256').update(x).digest('hex')
 const item=(origin,key,v)=>JSON.stringify({origin,sourceRoot:word(key),statement:{sequence:v}})
 const docs=[item('journal-a',1,9),item('journal-b',2,9)]
 a.deepEqual(evidence(docs.map(pin),docs),{sequence:9})
 a.throws(()=>evidence(docs.map(pin),docs.slice().reverse()),/PIN/)
 for(const x of [item('journal-a',2,9),item('journal-b',1,9),item('journal-b',2,10)]){
  const bad=[docs[0],x]
  a.throws(()=>evidence(bad.map(pin),bad),/INDEPENDENCE/)
 }
})
test('converted native receipts fund each side independently including reverted gas and operations',()=>{
 const opening=10n**16n,gas=30000n,cost=gas*10n,fee=unwrap+cost
 let native=opening,whype=0n,usdc=0n
 const rows=[],orders=[],legs=[]
 function add(kind,dw,du,buy){
  const n=rows.length,dn=(kind==='unwrap'?-dw:0n)-cost
  native+=dn;whype+=dw;usdc+=du
  rows.push({kind,dw,du,dn,hash:word(n+1),native,whype,usdc,gas,cost,nonce:BigInt(n),
   height:n+1,buy,allowance:kind==='approve'?batch:0n})
  if(kind==='settle'){
   orders.push({ticket:{message:{buy}},executorWHYPE:dw,executorUSDC:du,hash:word(n+1),gas,cost})
   legs.push({buy,operatingWei:1n})
  }
 }
 add('settle',fee,0n,false)
 add('settle',0n,batch,true)
 add('reverted',0n,0n,false)
 add('unwrap',-fee,0n)
 add('approve',0n,0n)
 add('batch',floor,-batch)
 add('unwrap',-floor,0n)
 const calc=()=>conversion(rows,orders,legs,opening,0n)
 const x=calc()
 a.equal(x.netWei,fee+floor-7n*cost-2n)
 a.equal(x.sides[0].failedWei,cost)
 a.equal(x.sides[1].conversionGasWei,3n*cost)
 a.equal(x.covered,true)
 legs[0].operatingWei=fee
 a.equal(calc().covered,false)
 rows[3].native++
 a.throws(calc,/ASSET_MOVEMENT/)
 rows[3].native--
 rows.pop()
 a.throws(calc,/CONVERSION_INCOMPLETE/)
})

test('historical closure refuses an unpinned ledger and never contacts an RPC before scope checks',async()=>{
 const {reconcileCycle}=require('./economy.cjs')
 const E=require('../../../vault/node_modules/ethers')
 const L=require('../../live239/release.json')
 const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
 const config={chain:99901,mode:'SIGNED',pool:addr(100),owner:addr(101),executor:addr(102),hedge:addr(103),
   market:word(200),base:L.tokens[0],usd:L.tokens[1],observers:[104,105,106,107].map(addr),
   guardian:addr(108),excluded:[addr(109)],conversionTarget:addr(110),conversionCodeHash:word(111)}
 let calls=0
 const sources=['a','b'].map(origin=>({origin,rpc:{send(){calls++;throw Error('offline')}}}))
 await a.rejects(reconcileCycle({config,sources,archives:[]}),/PINS/)
 for(const mode of ['PREFUNDED_CLOSED_INVENTORY','invalid']){
  await a.rejects(reconcileCycle({config:{...config,inventoryMode:mode},sources,archives:[]}),/INVENTORY_MODE/)
 }
 await a.rejects(reconcileCycle({config,sources,archives:[],inventoryArchives:[]}),/INVENTORY_MODE/)
 config.conversionTarget=L.amm
 await a.rejects(reconcileCycle({config,sources,archives:[]}),/SEGREGATION/)
 a.equal(calls,0)
})

test('two owner streams may start at the same nonce without breaking pool or hedge continuity',()=>{
 const {closedInventory}=require('./inventory-cycle.cjs')
 const {orders,fills}=fixture()
 const accounts=['0x'+'11'.repeat(20),'0x'+'22'.repeat(20)]
 for(const [i,v] of orders.entries()){
  v.ticket.s.nonce=v.ticket.message.nonce=v.plan.order.nonce=7n
  v.ticket.message.owner=v.plan.order.owner=accounts[i]
 }
 a.equal(matched(orders,fills).covered,true)
 const bad=structuredClone(orders)
 bad[1].ticket.s.rev++
 a.throws(()=>matched(bad,fills),/GAP/)
 const c={market:word(111),hedge:'test',mandate:word(120),hedgeStepWHYPE:String(10n*S),hedgeMinimumUSDC:'10000000'}
 const open={market:c.market,hedge:c.hedge,mandate:c.mandate,at:500000,fillId:word(988),anchor:word(989),
  baseWHYPE:String(40n*S),priceUSDC:'260000000',openFeeUSDC:'1',closeReserveUSDC:'1',carryAndSlippageUSDC:'0'}
 for(const [i,j] of fills.entries()){
  const f=orders[i].plan.f
  f.infoPosition=f.readPosition=-40n*S
  j.positionInfo=j.positionL1=String(-40n*S)
  j.fills=[]
  j.beforeUSDC=String(200000000-i);j.afterUSDC=String(199999999-i)
 }
 const run=()=>closedInventory(orders,fills,open,c)
 a.equal(run().covered,true)
 orders[1].ticket.s.capital++
 a.throws(run,/GAP/)
 orders[1].ticket.s.capital--
 orders[1].ticket.message.owner=accounts[0]
 a.throws(run,/NONCE_GAP/)
})
test('cycle account binding requires the pinned identity, original session, digest and per-owner ordering',async()=>{
 const E=require('../../../vault/node_modules/ethers')
 const {identity}=require('../client.cjs')
 const {bindOwners}=require('./economy-receipts.cjs')
 const {journal}=require('./economy-settlement.cjs')
 const {reconcileCycle}=require('./economy.cjs')
 const L=require('../../live239/release.json')
 const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
 const A=addr(120),B=addr(121)
 const c={chain:99901,mode:'SIGNED',pool:addr(100),owner:A,executor:addr(102),hedge:addr(103),
  market:word(200),base:L.tokens[0],usd:L.tokens[1],observers:[104,105,106,107].map(addr),
  guardian:addr(108),excluded:[addr(109)],conversionTarget:addr(110),conversionCodeHash:word(111),
  operationsAccount:addr(112),coverageBeneficiary:addr(113),mandate:word(90),firstNonce:0n,openingNative:1n}
 function cycle(owners=[A,B,A,B],nonces=[5n,0n,6n,1n]){
  const s={chain:99901,pool:c.pool,executor:c.executor,market:c.market,mandate:c.mandate,hedge:c.hedge,
   hedgeChain:999,asset:159,policy:require('../mainnet.cjs').policyHash,firstNonce:'0',openingNative:'1',
   closingAnchor:word(12),receipts:[],fills:[]}
  const orders=owners.map((owner,i)=>{
   const nonce=nonces[i],hash=word(i+1),digest=word(i+50),kind='swap'
   const order={owner,nonce,executor:c.executor}
   s.receipts.push({kind:'settle',hash,owner,nonce:String(nonce)})
   s.fills.push({hash,digest})
   return {hash,record:{kind,hash,digest},ticket:{kind,digest,message:{...order},
    s:{nonce,key:identity({...c,owner})}},plan:{kind,order,f:{},sig:[]}}
  })
  return {s,orders}
 }
 const bind=({s,orders})=>{journal(s,c);return bindOwners(c,s,orders)}
 const raw=(s,i)=>JSON.stringify({origin:'source-'+i,sourceRoot:word(201+i),statement:s})
 const pin=x=>createHash('sha256').update(x).digest('hex')
 const {s,orders}=cycle()
 const archives=[raw(s,0),raw(s,1)]
 a.deepEqual(bind({s:evidence(archives.map(pin),archives),orders}),[A,B,A,B])
 for(const n of [5n,7n])a.throws(()=>bind(cycle([A,B,A,B],[5n,0n,n,1n])),/NONCE_GAP/)
 a.throws(()=>bind(cycle([B,B,B,B],[0n,1n,2n,3n])),/ACCOUNT_SCOPE/)
 for(const x of [c.executor,c.hedge,c.guardian,c.operationsAccount,c.coverageBeneficiary,c.conversionTarget,
  c.observers[0],c.excluded[0],L.executor,E.ZeroAddress])a.throws(()=>bind(cycle([A,x,A,x])),/SEGREGATION/)
 for(const change of [
  v=>delete v.s.receipts[1].nonce,v=>v.s.receipts[1].nonce='00',v=>v.s.receipts[1].nonce='1',
  v=>v.s.receipts[1].owner=A,v=>v.orders[1].ticket.s.key=v.orders[0].ticket.s.key,
  v=>v.orders[1].plan.order.owner=A,v=>v.orders[1].record.digest=word(88),v=>v.orders[1].ticket.message.owner=A,
  v=>v.orders[1].ticket.message.nonce=9n,v=>v.orders[1].plan.order.nonce=3n,
  v=>v.orders[1].plan.order.executor=c.guardian,v=>v.s.fills[1].digest=word(17),
  v=>v.s.receipts.reverse(),v=>v.s.receipts[1].hash=word(49)]){
  const v=cycle()
  change(v)
  a.throws(()=>bind(v))
 }
 const old=cycle([A,A,A,A],[0n,1n,2n,3n])
 const compact=v=>{v.s.receipts=v.s.receipts.map(({kind,hash})=>({kind,hash}))}
 compact(old)
 a.deepEqual(bind(old),[A,A,A,A])
 const mixed=cycle()
 compact(mixed)
 a.throws(()=>bind(mixed),/ORDER_SCOPE/)
 let calls=0
 const sources=['origin-a','origin-b'].map(origin=>({origin,rpc:{send(){calls++;throw Error('offline')}}}))
 const config={...c,cyclePins:archives.map(pin)}
 orders[1].ticket.s.key=orders[0].ticket.s.key
 await a.rejects(reconcileCycle({config,orders,archives,sources}),/ORDER_SCOPE/)
 a.equal(calls,0)
})
