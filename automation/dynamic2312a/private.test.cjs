'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {AbiCoder,id}=require('../../vault/node_modules/ethers')
const {scoped}=require('./private-matrix.cjs')
const {rpc,aggregate,compare,reconstruct}=require('./private-reference.cjs')
const {route,negative02}=require('./private-readers.cjs')
const p=require('../v5/runtime234.cjs').plans().mainnet
const abi=AbiCoder.defaultAbiCoder()
const multi='0xca11bde05977b3631167028862be2a173976ca11'
const selector=s=>id(s).slice(0,10)
const req=(id,method,params=[])=>({id,method,params,jsonrpc:'2.0'})
test('14 different network and role combinations retain the original entry identity',()=>{
 const cases=Array.from({length:14},(_,i)=>route(i))
 a.equal(new Set(cases.map(r=>r.chain+'-'+r.role)).size,14)
 a.deepEqual(cases.map(x=>x.chain),[99901,99901,99901,99801,99901,99801,99901,99801,99901,99801,99901,99801,99901,99801])
 a.deepEqual(cases.map(r=>r.method),['fetch','fetch','check','fetch','sample','check',...Array(8).fill('sample')])
 a.deepEqual(cases.map(r=>r.lane),['public','executor','coordinator','public','coordinator','coordinator',
   'reporter','reporter','witness','witness','reconciler','reconciler','verifier','verifier'])
 a.throws(()=>route(14))
})
test('02 no wallet, two independent finalized reads refused, no egress or offer',async()=>{
 const seen=[]
 await negative02(x=>{seen.push(x);return {why:'OPEN',wait:4000}})
 a.deepEqual(seen.map(x=>x.source).sort(),['DRPC','PUBLICNODE'])
 a.equal(new Set(seen.map(x=>x.id)).size,2)
 a.ok(seen.every(x=>x.op==='start'&&x.rank===0&&x.weight===1))
})
test('Elysium bridge denies mixed targets, wrong methods, duplicates and arbitrary call value',()=>{
 const c=req(1,'eth_chainId'),b=req(2,'eth_getBlockByNumber',['latest',false])
 a.equal(scoped([c,b],p),2)
 for(const x of [req(2,'eth_call',[{to:p.amm,data:'0x01'},'0x1']),
  req(2,'eth_call',[{to:multi,data:'0x01',value:'0x0'},'0x1']),req(2,'eth_getBlockByNumber',['latest',true]),
  req(2,'eth_getLogs'),c])a.throws(()=>scoped([c,x],p))
})
test('independent response join accepts reverse order but rejects missing, duplicate and erroneous members',()=>{
 const q=[req(1,'eth_chainId'),req(2,'eth_getBlockByNumber',['latest',false])]
 const r=[{id:2,jsonrpc:'2.0',result:{}},{id:1,jsonrpc:'2.0',result:'0x1863d'}]
 a.deepEqual(rpc(q,r).map(x=>x.result),['0x1863d',{}])
 for(const z of [[r[0]],[r[0],r[0]],[r[0],{...r[1],error:{}}],[r[0],{...r[1],id:'1'}]])a.throws(()=>rpc(q,z))
})
test('independent ABI mapping preserves signed exposure and rejects a different chain, field duplication or trailing data',()=>{
 const calls=[[p.mandate,selector('position()')],[p.amm,selector('revision()')],
  [multi,selector('getCurrentBlockTimestamp()')],[multi,selector('getChainId()')]]
 const data=selector('aggregate((address,bytes)[])')+abi.encode(['tuple(address,bytes)[]'],[calls]).slice(2)
 const arg={to:multi,data}
 const encode=chain=>abi.encode(['uint256','bytes[]'],[1,[-1,17,100,chain].map((v,i)=>abi.encode([i?'uint256':'int256'],[v]))])
 const read=(output,bag={})=>{aggregate(p,{timestamp:100},arg,output,bag);return bag}
 const valid=encode(99901)
 a.deepEqual(read(valid),{position:'-1',revision:'17'})
 a.throws(()=>read(encode(99801)),/MULTI_HEADER/)
 a.throws(()=>read(valid,{position:'0'}),/DUPLICATE/)
 a.throws(()=>read(valid+'00'),/ABI/)
})
test('03 rejects a single Mainnet origin and an old RPC block even with valid IDs',()=>{
 const origins=new Map([['PUBLICNODE',[{method:'eth_getBlockByNumber',params:['latest',false],
  result:{number:'0x10',timestamp:'0x64',hash:id('h'),parentHash:id('p')}}]]])
 a.throws(()=>reconstruct(p,{height:2},origins,100000),/ORIGINS/)
 origins.set('DRPC',[{}])
 a.throws(()=>reconstruct(p,{height:2},origins,115000),/FRESHNESS/)
})
test('03 and 06 may compare an independently reconstructed paused state without claiming signer health',()=>{
 const x={paused:true,signerHealth:'UNTESTED',position:'-1',inventory:'3'}
 a.deepEqual(compare(x,{...x}),{projection:true,certified:0,executable:false})
 for(const z of [{paused:false},{signerHealth:'READY'},{position:'1'},{inventory:3}])a.throws(()=>compare(x,{...x,...z}),/PROJECTION/)
})

test('01/04/05 distinguish missing depth, reference divergence and malformed books',()=>{
 const {checkBook}=require('./private-observer.cjs')
 const test=(levels,mark=100n,tape)=>checkBook({coin:'HYPE',levels},tape,mark,100n,100n,100n)
 const b=[{px:'30',sz:'1'}],a1=[{px:'31',sz:'2'}]
 test([b,a1])
 a.throws(()=>test([b,[]]),/EMPTY_ASK/)
 a.throws(()=>test([[],a1]),/EMPTY_BID/)
 a.throws(()=>test([[],[]]),/EMPTY_BOOK/)
 a.throws(()=>test([b,[]],102n),/EMPTY_ASK_BASIS/)
 a.throws(()=>test([b,a1],102n),/BASIS/)
 a.throws(()=>test([a1,b]),/BOOK/)
 a.throws(()=>test([b,a1],100n,{book:{bids:[{price:'0',size:'1'}],asks:a1}}),/PROJECTION/)
})
