'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {ZeroAddress}=require('../../vault/node_modules/ethers')
const {postRotation:p}=require('../config.cjs')
const O=require('../../vault/operations.cjs'),L=require('../../vault/operation-log.cjs')
const {assess}=require('../operational19.cjs')
const registry=require('../../multi/registry.js')
const {model}=require('../../vault/live-model.cjs')
const data=require('../evidence/live18.json').testnet
const blockHash='0x'+'ef'.repeat(32),hash='0x'+'ab'.repeat(32)
const from=p.treasury,c=registry.get('testnet')
const w={from,balance:1000n,allowance:0n}
function state(extra={}){
 return {a:{address:p.amm,iface:O.abi},b:{height:12,time:Date.now(),tag:'0xc',hash:blockHash},
  c,treasury:from,guardian:p.guardian,proposedTreasury:ZeroAddress,paused:false,
  revision:7n,target:400n,minInventory:10n,maxInventory:600n,maxGrossExposure:700n,maxSkew:10n,dailyVolumeLimit:2000n,maxSize:20n,
  base:{reserves:100n,available:100n,actual:100n,tracked:100n,token:p.base,symbol:'WHYPE',dp:18},
  quote:{reserves:1100n,available:800n,actual:1105n,tracked:1105n,token:p.usd,symbol:'USDC',dp:6},...extra}
}
const reserve=(s=state(),side='base',kind='deposit',n=50n,wallet=w)=>O.preview(s,side,kind,wallet,n)
test('decimal conversion preserves a wei of WHYPE and micro USDC',()=>{
 assert.equal(O.amount('0.000000000000000001',18),1n)
 assert.equal(O.amount('0,000001',6),1n)
})
test('reject unrepresentable or ambiguous treasury amounts',()=>{
 for(const n of ['1e2','0','-1','12.34.56','0.0000001',String(2n**128n)])assert.throws(()=>O.amount(n,6))
})
test('Add Liquidity WHYPE previews inventory and approval, without creating LP shares',()=>{
 const x=reserve()
 assert.deepEqual([x.after,x.walletAfter,x.inventory,x.approval,x.residual],[150n,950n,150n,true,null])
})
test('Add Liquidity USDC leaves base inventory unchanged',()=>{
 const x=reserve(state(),'quote','deposit',100n,{...w,allowance:100n})
 assert.equal(x.approval,false);assert.equal(x.inventory,100n);assert.equal(x.after,1200n)
})
test('MAX deposit is bounded by the wallet and the effective ceiling',()=>{
 assert.equal(O.maximum(state(),'base','deposit',900n),500n)
 assert.equal(O.maximum(state(),'base','deposit',33n),33n)
 assert.equal(O.maximum(state(),'quote','deposit',900n),900n)
})
test('withdrawal keeps the reserve floor and locked hedge funds',()=>{
 assert.equal(O.maximum(state(),'base','withdraw'),90n)
 assert.equal(O.maximum(state(),'quote','withdraw'),800n)
 assert.match(reserve(state(),'quote','withdraw',801n).reason,/Committed/)
})
test('partial and full unlocked withdrawals with floor zero and no fresh oracle',()=>{
 const s=state({minInventory:0n,marginFresh:false})
 for(const n of [40n,100n]){
  const x=reserve(s,'base','withdraw',n)
  assert.equal(x.reason,'');assert.equal(x.after,100n-n);assert.equal(x.approval,false)
 }
})
test('wallet deficit, reserve deficit and wrong Treasury are independent',()=>{
 assert.match(reserve(state(),'quote','deposit',1001n).reason,/balance/)
 const s=state();s.base.actual--
 assert.match(reserve(s).reason,/deficit/)
 assert.match(reserve(state(),'base','deposit',1n,{...w,from:p.guardian}).reason,/Treasury/)
})
test('paused V4 still permits Treasury resume with zero inventory and no margin',()=>{
 const s=state({paused:true,marginFresh:false})
 assert.match(reserve(s).reason,/Paused/)
 assert.match(reserve(s,'quote','withdraw').reason,/Paused/)
 const {tx}=O.manual(s,from,'resume')
 assert.deepEqual(tx,{from,to:p.amm,data:'0x046f7da2',value:'0x0'})
})
test('pending Treasury rotation blocks resume, Guardian can pause only',()=>{
 assert.throws(()=>O.manual(state({paused:true,proposedTreasury:p.guardian}),from,'resume'),/rotation/)
 assert.throws(()=>O.manual(state({paused:true}),p.guardian,'resume'),/Treasury/)
 assert.equal(O.manual(state(),p.guardian,'pause').kind,'pause')
 assert.throws(()=>O.manual(state(),p.witness,'pause'))
})
test('configuration is paused, typed, bounded by target and separately reviewed',()=>{
 const s=state({paused:true}),args=[0n,500n,500n,100n,2000n]
 assert.equal(O.abi.parseTransaction(O.manual(s,from,'setLimits',args).tx).name,'setLimits')
 assert.throws(()=>O.manual(s,from,'setLimits',args.with(1,200n)))
 assert.throws(()=>O.manual(state(),from,'setLimits',args))
 assert.throws(()=>O.manual(s,from,'withdraw'))
})
test('ERC-20 reset and exact approval have the right spender and no native value',()=>{
 for(const prior of [0n,10n]){
  const s=state(),tx=O.approval(s,from,s.quote,prior,100n).tx
  assert.equal(tx.to,p.usd);assert.equal(tx.value,'0x0')
  assert.deepEqual([...O.erc.decodeFunctionData('approve',tx.data)],[p.amm,prior?0n:100n])
 }
 assert.throws(()=>O.approval(state(),from,state().base,100n,50n))
})
test('projected net includes a valid hedge only within its original window',()=>{
 const s=state({position:-80n,marginFresh:true,nativeAligned:true,positionAt:BigInt(Math.floor(Date.now()/1000))})
 assert.equal(reserve(s).residual,70n)
 s.positionAt-=301n;assert.equal(reserve(s).residual,null)
})
function bag(){
 const db=new Map()
 return {getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)}
}
function harness(){
 const storage=bag(),s=state()
 const tx=O.manual(s,from,'pause').tx
 const plan={kind:'pause',tx,chain:c.chain,amm:p.amm,nonce:'0xb',simulation:'0x',revision:'7'}
 const log=L.journal(storage,c.chain,from)
 const provider={request:async({method})=>({eth_accounts:[from],eth_chainId:'0x185d9',eth_getTransactionCount:'0xb'})[method]}
 s.raw=async(m,params)=>({eth_getTransactionCount:'0xb',eth_getBlockByNumber:{hash:blockHash,number:'0xc'},
  eth_call:params?.[0]?.data===tx.data?'0x':'0x7',eth_getBalance:'0x100000',eth_gasPrice:'0x1',eth_estimateGas:'0x100'})[m]
 return {storage,s,p:plan,provider,log,valid:()=>true,handoff:async()=>hash}
}
test('wallet rejection releases the attempt',async()=>{
 const v=harness()
 await assert.rejects(L.dispatch({...v,handoff:async()=>{throw Object.assign(Error('rejected'),{code:4001})}}))
 assert.equal(v.log.pending(),undefined)
})
test('wallet timeout survives reload and prevents duplicate handoff',async()=>{
 const v=harness()
 await assert.rejects(L.dispatch({...v,handoff:async()=>{throw Error('timeout')}}))
 const log=L.journal(v.storage,c.chain,from)
 assert.equal(log.pending().hash,null)
 await assert.rejects(L.dispatch({...v,log}),/pending/)
})
test('nonce conflict, wallet change and review expiry fail before signing',async()=>{
 const v=harness()
 await assert.rejects(L.dispatch({...v,valid:()=>false}),/changed/)
 const read=v.provider.request
 v.provider.request=x=>x.method==='eth_getTransactionCount'?'0xc':read(x)
 await assert.rejects(L.dispatch(v),/nonce/)
 v.s.b.time-=15000;await assert.rejects(L.dispatch(v),/expired/)
 assert.equal(v.log.list().length,0)
})
test('insufficient native gas and missing simulation do not open a wallet',async()=>{
 const {s,p}=harness()
 const raw=s.raw
 await assert.rejects(O.simulate({...s,raw:(m,a)=>m==='eth_getBalance'?'0x1':raw(m,a)},p),/gas balance/)
 await assert.rejects(O.simulate({...s,raw:(m,a)=>m==='eth_call'?null:raw(m,a)},p),/simulation/)
 assert.equal((await O.simulate(s,p)).gas,'0x100')
})
test('account plus chain scoped persistence and repeated transfers after a new nonce',()=>{
 const v=harness(),row=v.log.reserve(v.p)
 assert.throws(()=>v.log.reserve(v.p))
 assert.equal(L.journal(v.storage,99901,from).list().length,0)
 assert.equal(L.journal(v.storage,c.chain,p.guardian).list().length,0)
 v.log.put({...row,included:true})
 assert.throws(()=>v.log.reserve(v.p),/Nonce/)
 v.log.reserve({...v.p,nonce:'0xc'});assert.equal(v.log.list().length,2)
})
function inclusion(){
 const v=harness(),row=v.log.reserve(v.p)
 const tx={...row.tx,hash,input:row.tx.data,nonce:'0xb',chainId:'0x185d9',blockNumber:'0xc',blockHash}
 const log=O.abi.encodeEventLog(O.abi.getEvent('Paused'),[from])
 const receipt={...tx,transactionHash:hash,status:'0x1',logs:[{...log,address:p.amm,transactionHash:hash,blockHash}]}
 const rpc={eth_chainId:'0x185d9',eth_getTransactionByHash:tx,eth_getTransactionReceipt:receipt,
  eth_getBlockByNumber:{number:'0xc',hash:blockHash,timestamp:'0x1234'}}
 return {row,tx,receipt,rpc,raw:async k=>rpc[k]}
}
test('recovery rejects wrong nonce, chain, amount, input and sender',()=>{
 const {row,tx}=inclusion()
 for(const x of [{nonce:'0xc'},{chainId:'0x1'},{value:'0x1'},{input:'0x00'},{from:p.witness},{to:p.mandate}])
  assert.throws(()=>L.match(row,{...tx,...x},hash))
})
test('verified canonical event and finality recover a lost hash',async()=>{
 const {row,raw}=inclusion(),v=await L.receipt(raw,row,hash)
 assert.equal(v.hash,hash);assert(v.finalized&&v.included&&!v.reverted)
})
test('no event, removed logs or reorg cannot confirm a receipt',async()=>{
 const {row,raw,receipt,rpc}=inclusion()
 receipt.logs[0].removed=true;await assert.rejects(L.receipt(raw,row,hash),/event/)
 rpc.eth_getBlockByNumber.hash=hash;await assert.rejects(L.receipt(raw,row,hash),/Block changed/)
})
test('revert and missing receipt do not become successes',async()=>{
 const {row,raw,receipt,rpc}=inclusion()
 receipt.status='0x0';assert((await L.receipt(raw,row,hash)).reverted)
 rpc.eth_getTransactionReceipt=null;assert(!(await L.receipt(raw,row,hash)).included)
})
test('local inclusion and finality are different statuses',async()=>{
 const {row,raw}=inclusion()
 const v=await L.receipt(async(m,a)=>a?.[0]==='finalized'?null:raw(m),row,hash)
 assert(v.included&&!v.finalized);assert.match(L.status(v),/finality pending/)
})
test('a manual deposit updates projected holdings and NAV but cannot leak into Mainnet',()=>{
 const x=model(data,c,data.tape.completed)
 const m={...x.market,chain:c.chain,height:x.market.height+1,base:{...x.market.base,reserves:10n**18n},stamp:data.tape.completed}
 const next=O.project(x,m,data.tape.completed)
 assert.equal(next.risk.held,10n**18n);assert.equal(next.nav,x.mark/10n**12n)
 assert.equal(O.project({...x,chain:99901},m).market,x.market)
 assert.equal(O.project(x,{...m,height:x.market.height-1}),x)
})
test('lag and divergent execution evidence leave manual reserve policy independent',()=>{
 const x=model(data,c,data.tape.completed)
 const report=assess({...x,finalityLag:500,quality:'Historical'},data.tape.completed)
 assert(report.renewal.includes('FINALITY_WINDOW'));assert(report.hedge.includes('PRICE_QUALITY'))
 assert.equal(report.maySign,false);assert.equal(O.permission(state(),from,'withdraw'),'')
})
test('an unknown contract or a different environment cannot yield automatic permission',()=>{
 for(const x of [null,{key:'mainnet',market:{state:{}},chain:99801}])assert(assess(x).hedge.includes('UNVERIFIED_DEPLOYMENT'))
})
test('wrap rejects wrong token, changed proxy bytecode, other accounts and empty inputs',async()=>{
 const s=state({raw:async m=>m==='eth_getCode'?'0x6000':'0x'+'00'.repeat(32)})
 await assert.rejects(O.wrap(s,p.guardian,1n),/Treasury/)
 await assert.rejects(O.wrap(s,from,0n),/amount/)
 await assert.rejects(O.wrap({...s,base:s.quote},from,1n),/Unverified wrapper/)
 await assert.rejects(O.wrap(s,from,1n),/WHYPE proxy/)
})
test('native value requires a separate wrap review and enough HYPE left for fees',async()=>{
 const {s,p}=harness()
 p.tx.value='0x100000'
 await assert.rejects(O.simulate(s,p),/native value/)
 await assert.rejects(O.simulate(s,{...p,kind:'wrap'}),/gas balance/)
})
test('wrap receipt must prove an exact mint to the reviewed wallet',async()=>{
 const {row,receipt,tx,raw}=inclusion()
 row.kind='wrap'
 Object.assign(row.tx,{to:c.wrapped,data:O.wrapper.encodeFunctionData('deposit'),value:'0x80'})
 Object.assign(tx,{to:c.wrapped,input:row.tx.data,value:row.tx.value})
 receipt.to=c.wrapped
 const setMint=(a,b,n)=>Object.assign(receipt.logs[0],{address:c.wrapped},O.wrapper.encodeEventLog('Transfer',[a,b,n]))
 for(const args of [[from,from,128n],[ZeroAddress,p.guardian,128n],[ZeroAddress,from,127n]]){
  setMint(...args);await assert.rejects(L.receipt(raw,row,hash),/event/)
 }
 setMint(ZeroAddress,from,128n)
 assert((await L.receipt(raw,row,hash)).included)
})
