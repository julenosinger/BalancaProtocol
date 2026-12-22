'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const id=require('../activation21/identities.cjs'),guard=require('../activation21/guards.cjs')
const events=require('../activation21/events.cjs'),C=require('../chain.cjs')
const {plan}=require('../activation21/build.cjs'),R=require('../readiness.cjs')
const {profiles}=require('../networks.cjs'),{postRotation:p}=require('../config.cjs')
const owner=E.getAddress(E.id('owner').slice(0,42)),head={hash:E.id('block'),number:'0x23',timestamp:'0x100'}
const roles=Object.fromEntries(id.roles.map(k=>[k,E.getAddress(E.id(k).slice(0,42))]))
const human=Object.fromEntries(id.limits.map(k=>[k,'1']))
const input={...roles,chain:99901,nonce:'2',...id.human(human)}
const intent=R.plan('mainnet',input)
const now=()=>256000
function rpc(overrides={}){
 return async(m,[a,tag])=>{
  if(Object.hasOwn(overrides,m))return overrides[m](a,tag)
  const table={eth_chainId:E.toQuantity(99901),eth_gasPrice:'0x2',eth_getTransactionCount:a===owner?'0x2':'0x0',
   eth_getBalance:'0x0',eth_getCode:'0x',eth_getBlockByNumber:head}
  assert(Object.hasOwn(table,m))
  return table[m]
 }
}
test('Mainnet wizard and eight-step planner agree on the two CREATE addresses',async()=>{
 const view=await id.treasuryView(owner,rpc(),now)
 const q=R.plan('mainnet',{...input,treasury:owner,nonce:view.nonce})
 assert.equal(view.amm,q.amm);assert.equal(view.mandate,q.mandate);assert.equal(q.actions.length,8)
 assert.equal(view.balance,'0');assert.equal(view.maySign,false)
 assert.equal(id.workers.length,4);assert.equal(id.roles.length,9)
})
test('reject Testnet roles, reserved assets, repeated accounts and 32-byte keys',()=>{
 for(const addr of [p.witness,p.guardian,p.account,p.base,p.mandate,p.operator,profiles.mainnet.network.rpcURL,E.id('secret'),roles.verifier])
  assert.throws(()=>id.identities('mainnet',{...input,witness:addr}))
 assert.throws(()=>id.identities('testnet',input),/WRONG_CHAIN/)
})
test('human draft is converted once with token precision and exact bounds',()=>{
 assert.equal(id.human({...human,minMargin:'10,000001'}).minMargin,'10000001')
 assert.equal(id.human({...human,maxSize:'0.000000000000000001'}).maxSize,'1')
 assert.throws(()=>id.human({...human,minMargin:'1.0000001'}),/PRECISION/)
 assert.throws(()=>id.amounts({...input,maxPosition:String(1n<<128n)}),/INVALID_LIMITS/)
 assert.throws(()=>id.amounts({...input,dailyVolumeLimit:'0'}),/INVALID_LIMITS/)
})
for(const [code,overrides] of [
 ['WRONG_CHAIN',{eth_chainId:()=>E.toQuantity(99801)}],
 ['NONCE_BUSY',{eth_getTransactionCount:(a,b)=>a===owner?(b==='pending'?'0x3':'0x2'):'0x0'}],
 ['REORG',{eth_getBlockByNumber:t=>t==='latest'?head:{...head,hash:E.id('other')}}],
 ['TREASURY_MUST_BE_EOA',{eth_getCode:()=>'0x12'}],
 ['ADDRESS_COLLISION',{eth_getCode:a=>a===owner?'0x':'0x1234'}],
 ['BAD_RPC',{eth_getBalance:()=>'-2'}],
 ['STALE_BLOCK',{}]
])test('Mainnet unsigned review stops on '+code,async()=>{
 await assert.rejects(id.treasuryView(owner,rpc(overrides),code==='STALE_BLOCK'?()=>now()+15000:now),new RegExp(code))
})
test('strict V4 event matching rejects a missing recovery role and a replaced event block',()=>{
 const r={transactionHash:E.id('tx'),blockHash:head.hash,blockNumber:head.number,status:'0x1'}
 const logs=events.expected(intent)[2].map(([n,a])=>({...r,...C.a.encodeEventLog(C.a.getEvent(n),a),address:intent.amm}))
 assert.equal(events.verifyEvents(intent,2,{...r,logs}).length,2)
 assert.throws(()=>events.verifyEvents(intent,2,{...r,logs:logs.slice(0,1)}),/EVENT_COUNT/)
 assert.throws(()=>events.verifyEvents(intent,2,{...r,logs:logs.reverse()}),/EVENT_MISMATCH/)
 assert.throws(()=>events.verifyEvents(intent,2,{...r,logs:logs.reverse().map(x=>({...x,blockHash:E.id('other')}))}),/EVENT_MISMATCH/)
})
test('activation builds keep all nine modules private and every binding in one network',()=>{
 const rows=[...plan('mainnet'),...plan('testnet')]
 assert.equal(new Set(rows.map(x=>x.name)).size,9)
 assert.equal(new Set(rows.map(x=>x.db)).size,2)
 assert.equal(rows.filter(r=>r.monitor&&r.cron).length,2)
 for(const r of rows){
  assert.equal(guard.locked(r.flags,r.key,r.role),r.chain)
  assert.equal(r.workers_dev||r.preview_urls||!!r.routes.length,false)
  assert(r.bindings.every(b=>rows.some(x=>x.name===b.service&&x.key===r.key)))
  for(const pair of [{DRY_RUN:'false'},{AUTOMATION_ENABLED:'true'},{MAX_DAILY_WRITES:'1'},{AUTO_HEDGE_ENABLED:'true'},{ENVIRONMENT:'x'},{GUARDIAN_PRIVATE_KEY:'fixture'}])
   assert.throws(()=>guard.locked({...r.flags,...pair},r.key,r.role))
 }
})
test('operational signer identity and on-chain authorization are independent',()=>{
 for(const role of id.workers){
  assert.equal(guard.checkIdentity(null,role,p,p[role]),'NOT_CONFIGURED')
  assert.equal(guard.checkIdentity(null,role,p,p.guardian),'ROLE_MISMATCH')
  assert.equal(guard.checkIdentity('bad',role,p,p[role]),'KEY_MISMATCH')
  const local=E.Wallet.createRandom()
  assert.equal(guard.checkIdentity(local.privateKey,role,{[role]:local.address},local.address,E.computeAddress),'MATCH')
  assert.equal(guard.checkIdentity(local.privateKey,role,p,p[role],E.computeAddress),'KEY_MISMATCH')
 }
})
test('gas limit includes ceiling rounding and native deficit, never silently over budget',()=>{
 const b=guard.budget(90945n,100000000n,1n)
 assert.equal(b.ceiling,'109134');assert.equal(b.deficitWei,'10913399999999')
 assert.equal(guard.budget(1,1,2).deficitWei,'0')
 assert.throws(()=>guard.budget(416667,1,1),/GAS_LIMIT/)
 assert.throws(()=>guard.budget(0,1,1),/INVALID_GAS/)
})
test('finality lag is assessed independently for both windows and cannot predict inclusion',()=>{
 for(const lag of [0,29,30,299,300,1507]){
  const v=guard.windowAt({...head,timestamp:E.toQuantity(256+lag),number:'0x24',hash:E.id('new')},head)
  assert.equal(v.withinPriceWindow,lag<30);assert.equal(v.withinPositionWindow,lag<300)
  assert.equal(v.provesNextInclusion,false)
 }
 assert.throws(()=>guard.windowAt({...head,hash:E.id('reorg')},head),/INCONSISTENT/)
})
const at=Date.now()
function tape(key){
 const s=profiles[key],row={index:s.index,oracle:110n*10n**18n,mark:73n*10n**18n}
 return {key,chain:s.network.chain,coin:'HYPE',index:s.index,started:at,
  context:{...row,szDecimals:2,received:at},external:{...row,chain:s.hyper.chain,hash:head.hash,time:at}}
}
for(const key of ['testnet','mainnet'])test(key+' independently agrees with external source but mark vs oracle is unsafe',()=>{
 const t=tape(key),s=profiles[key],r=guard.inspectTape(t,s,at)
 assert(r.agree&&!r.validSpread&&r.sameEconomicSource)
 assert.throws(()=>guard.inspectTape(t,s,at+15000),/STALE_SOURCE/)
 assert.throws(()=>guard.inspectTape(t,key==='testnet'?profiles.mainnet:profiles.testnet,at),/IDENTITY/)
 t.external.mark+=1n
 assert.throws(()=>guard.inspectTape(t,s,at),/BAD_UNITS/)
})
test('monitor only exposes read-only service data for the requested chain',async()=>{
 const {activation}=await import('../../worker/activation.mjs')
 const row={chain:99901,key:'mainnet',maySign:false,writes:0,version:'2.1',observed:null}
 const request=(suffix,doc=row,method='GET')=>activation(new Request('https://example.org/api/activation?network='+suffix,{method}),{MAINNET_STATUS:{status:async()=>doc}})
 assert.equal((await request('mainnet')).status,200)
 assert.equal((await request('mainnet',row,'POST')).status,400)
 assert.equal((await request('mainnet&network=testnet')).status,400)
 for(const evil of [{chain:99801},{writes:1},{maySign:true},{observed:{...row,key:'testnet'}},{SECRET:'sample'}]){
  const r=await request('mainnet',{...row,...evil})
  assert.equal(r.status,503)
  assert(!/sample/.test(await r.text()))
 }
})
test('rate-limited Worker retains an independently stamped checkpoint only for historical display',async()=>{
 const {checkpoint}=await import('../../worker/activation.mjs')
 const observed={chain:99901,provider:'Alchemy',block:{...head,number:'0x24',hash:E.id('new'),timestamp:'0x22c'},
  finalized:head,live:{arb:{height:'36',id:'99901'}}}
 const view={network:'mainnet',chain:99901,observed,maySign:false,writes:0}
 const binding={fetch:async url=>{assert.match(url,/network=mainnet&index=1$/);return Response.json(view)}}
 const ok=await checkpoint(binding,'mainnet',99901,640000)
 assert(ok.stale&&!ok.maySign&&ok.gapSeconds===300&&ok.scope==='HISTORICAL_ONLY')
 observed.live.arb.id='99801'
 assert.equal(await checkpoint(binding,'mainnet',99901),null)
})
test('a paused or uncertain previous session never supplies an open-market permit',async()=>{
 const S=require('../activation21/session.cjs')
 const fake={p,records:{witness:null},io:{},a:{}}
 await assert.rejects(S.prepare(fake),/RECOVERY_REQUIRED/)
 await assert.rejects(S.prepare({...fake,records:{reconciler:{}}}),/RECOVERY_REQUIRED/)
 await assert.rejects(S.prepare({...fake,records:{},control:async()=>({stopped:0,breaker:'OPEN'})}),/EMERGENCY_STOP/)
 assert.throws(()=>S.stage({purpose:'Balança.V4.ObservationOnly.Once.v1'},p,{},null,'witness',0),/INVALID_INTENT/)
})
test('sampling validates the chain and response ids before comparing safe and finalized',()=>{
 const {decode}=require('../audit/windows21.cjs')
 const rows=[E.toQuantity(99901),{...head,timestamp:'0x999',number:'0x80',hash:E.id('tip')},head,head,'0x1']
  .map((result,id)=>({id,jsonrpc:'2.0',result})).reverse()
 assert.equal(decode('mainnet',rows).gap,0x999-0x100)
 assert.throws(()=>decode('testnet',rows),/WRONG_CHAIN/)
 assert.throws(()=>decode('mainnet',rows.slice(1)),/INVALID_BATCH/)
 assert.throws(()=>decode('mainnet',[rows[1],...rows.slice(1)]),/INVALID_BATCH/)
})
const session=require('../activation21/session.cjs')
const g={...p,block:head,riskConfigured:true,MAX_AGE:300n,epoch:1n,roleEpoch:1n,vault:p.amm,hedgeMandate:p.mandate,
 marketId:p.market,sequence:2n,revision:10n,paused:false,positionAt:0n,active:E.ZeroHash,pending:0n,
 first:{evidence:E.ZeroHash,observedAt:0n},gas:{witness:1000000n,reconciler:1000000n}}
const ledger={market:p.market,paused:false,rows:[p.base,p.usd].map((token,i)=>{
 const reserves=i?5000000n:4000000000000000n
 return {token,reserves,committed:0n,hedge:0n,available:reserves}
})}
const draft=()=>session.review(p,g,ledger,256,556,2n,{witness:500000n,reconciler:500000n})
test('positive inventory review binds the existing reserves and rejects a new deposit or revision',()=>{
 const a=draft()
 assert.deepEqual([a.next,a.revision,a.maySign,a.writes,a.maxTotalWei],['3','10',false,0,'2000000'])
 session.stage(a,p,g,ledger,'witness',260)
 const next=structuredClone(ledger)
 next.rows[0].available++;next.rows[0].reserves++
 assert.throws(()=>session.stage(a,p,g,next,'witness',260),/STATE_CHANGED/)
 for(const patch of [{revision:11n},{sequence:3n},{paused:true},{pending:1n},{operator:p.guardian},{roleEpoch:2n}])
  assert.throws(()=>session.stage(a,p,{...g,...patch},ledger,'witness',260))
})
test('no stale review, cap increase, unfunded or outstanding witness can authorize an open-market pair',()=>{
 const a=draft()
 assert.throws(()=>session.stage(a,p,g,ledger,'witness',556),/EXPIRED/)
 assert.throws(()=>session.stage({...a,price:'3'},p,g,ledger,'witness',260),/INVALID_INTENT/)
 assert.throws(()=>session.review(p,g,ledger,256,557,1n,a.gas),/SESSION_WINDOW/)
 assert.throws(()=>session.review(p,g,ledger,256,550,3n,{witness:500000n,reconciler:500000n}),/SESSION_BUDGET/)
 assert.throws(()=>session.review(p,{...g,first:{evidence:E.id('first')}},ledger,256,550,1n,a.gas),/RECOVER_FIRST/)
})
test('pending receipt never produces credit or another request',async()=>{
 const a=draft(),row={role:'witness',id:a.id,tx:E.id('local'),calldataHash:E.id('data'),evidence:E.id('one'),nonce:'0'}
 const seen=[]
 const call=async m=>{seen.push(m);return m==='eth_chainId'?E.toQuantity(p.chain):null}
 const r=await session.confirm(call,p,a,row,'witness')
 assert.equal(r.finality,'UNCERTAIN')
 assert(!seen.some(m=>/send|sign/i.test(m)))
 await assert.rejects(session.confirm(call,p,a,{...row,id:E.id('other')},'witness'),/RECOVERY_REQUIRED/)
})
