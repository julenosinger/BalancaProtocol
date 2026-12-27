'use strict'
const {strict:assert}=require('node:assert')
const gate=require('./acceptance-expiry.cjs')
const p=require('./acceptance.json'), E=require('../../vault/node_modules/ethers')
const id=E.id('offline mock'),owner=p.addresses[1]
const setupRecords=[{"owner":"0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","nonce":0,"block":32129791,"hash":"0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2","blockHash":"0x88019fd460c59e2ea83d28a966a6d29b510c2976c8ddf1efad3f9d51574f7a64","gasCost":"28881648000000","included":1},{"owner":"0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","nonce":1,"block":32129814,"hash":"0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1","blockHash":"0x1b64e2f8391ec6f25727ec75f30a35e2390162048e8f1d9e0eeec9d4b4e70d41","gasCost":"26760414000000","included":1},{"owner":"0x003337e5FC6E292518Fe382F549ea3233e5Cc98a","nonce":0,"block":32129802,"hash":"0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896","blockHash":"0xad914543a45dc3b3027c7485b9abc699e4af3049fe3712c8be84229236d2fd0d","gasCost":"28231851000000","included":1}]
const old={digest:id,intent:{owner,buy:false,size:p.trade,nonce:'0',marketNonce:'0',expires:'1000'}}
const row={id,owner,nonce:'0',stage:'REFUSED',reason:'PROOF_REFUSED',hash:null,tries:1,proofStart:1,
 proofEnd:null,sent:null,ack:null,included:null,final:null}
const base={approval:id,old,row,setupRecords,stop:{reason:'ACCEPTANCE_FAILED'},orderCount:1}
gate.eligible(base)
let denied=0
const reject=patch=>{assert.throws(()=>gate.eligible({...base,...patch}));denied++}
for(const patch of [{approval:null},{approval:E.ZeroHash},{approval:E.id('other')},{alreadyUsed:true},{orderCount:2},
 {prepared:true},{hasSecond:true},{setupRecords:setupRecords.slice(0,2)},{stop:{reason:'REVERTED'}},
 {old:{...old,intent:{...old.intent,buy:true}}}])reject(patch)
for(const field of ['proofEnd','sent','ack','included','final'])reject({row:{...row,[field]:5}})
for(const v of [{tries:2},{stage:'PREPARING'},{stage:'UNCERTAIN'},{reason:'SOURCE_UNAVAILABLE'},{hash:id},{nonce:'1'}])
 reject({row:{...row,...v}})
const wallets=[
 {gas:4000000000000000n,nonce:0,pending:0,auth:0n,amounts:[[0n,0n],[0n,0n]]},
 {gas:64357938000000n,nonce:2,pending:2,auth:0n,amounts:[[BigInt(p.wrap),BigInt(p.wrap)],[0n,0n]]},
 {gas:31768149000000n,nonce:1,pending:1,auth:0n,amounts:[[0n,0n],[240000n,240000n]]}
]
gate.wallets(wallets)
for(const [i,w] of wallets.entries()){
 for(const patch of [{gas:w.gas+1n},{nonce:w.nonce+1},{pending:w.pending+1},{auth:1n},{amounts:[[1n,1n],[0n,0n]]}]){
  assert.throws(()=>gate.wallets(wallets.map((x,n)=>i===n?{...w,...patch}:x)));denied++
 }
}
async function run(){
 const rpc=timestamp=>({getBlock:async()=>({timestamp,number:33000000})})
 for(const times of [[999,1001],[1001,1000],[1000,1000]]){
  assert.equal(await gate.proven(times.map(rpc),1000),null);denied++
 }
 console.log('PASS_EXPIRY',denied,'unsafe transitions denied')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
