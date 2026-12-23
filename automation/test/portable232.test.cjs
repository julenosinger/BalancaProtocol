'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {compiler,generate}=require('../v5/portable232.cjs'),{getCreateAddress,Wallet,keccak256}=require('../../vault/node_modules/ethers')
const raw=fs.readFileSync(__dirname+'/../v5/compiler232.json','utf8'),art=compiler(raw)
const release=require('../v5/manifest23.json'),input=require('../v5/testnet23.json')
const main={...input,chain:99901,nonce:'4',...Object.fromEntries(Object.keys(release.roles).map(k=>[k,Wallet.createRandom().address]))}
const plan=(x=main,price='600000000')=>generate('mainnet',x,art,price)
test('232 portable generator matches the independently rehearsed fixture byte for byte except gas estimates',()=>{
 const {estimates,...fixed}=release
 assert.deepEqual(generate('testnet',input,art,fixed.priceCapWei),fixed)
 assert.throws(()=>compiler(raw+' '),/COMPILER_CHANGED/)
})
test('232 only public fields and independent identities accepted',()=>{
 for(const k in release.roles)assert.throws(()=>plan({...main,[k]:input[k]}),/ISOLATION/)
 assert.throws(()=>plan({...main,guard:1}),/PUBLIC/)
 assert.throws(()=>plan({...main,nonce:'-1'}))
 assert.throws(()=>plan(main,'0'))
 assert.throws(()=>plan({...main,chain:99801}),/WRONG_CHAIN/)
})
test('232 Mainnet has a fresh CREATE pair, local token pins, limits, chain and domain',()=>{
 const p=plan()
 assert.equal(p.actions.length,8)
 assert.equal(p.amm,getCreateAddress({from:main.treasury,nonce:4}))
 assert.equal(p.proofs,getCreateAddress({from:p.amm,nonce:1}))
 assert.equal(p.source.chain,999)
 assert.equal(p.source.asset,159)
 for(const [i,a] of p.actions.entries()){
  assert.equal(a.chainId,99901);assert.equal(+a.nonce,4+i)
  assert.equal(a.dataHash,keccak256(a.data))
  assert.equal(a.value,'0x0')
  assert.equal(a.from,main.treasury)
 }
 for(const x of p.tokens)assert(!release.tokens.includes(x))
 for(const key of ['mandate','proofs','amm'])assert.notEqual(p.expectedRuntime[key],release.expectedRuntime[key])
 assert.notEqual(p.planHash,plan({...main,nonce:'5'}).planHash)
 assert.notEqual(p.expectedRuntime.amm,plan({...main,target:'0'}).expectedRuntime.amm)
 assert.equal(p.operator,release.operator)
 assert.equal(p.paused,true)
})
test('232 proxy implementation addresses and token storage are independently scoped',()=>{
 const {resolve}=require('../v5/tokens23.cjs')
 for(const k of ['usdc','beacon','wrapper']){
  assert.notEqual(resolve(99801)[k],resolve(99901)[k])
  assert.match(resolve(99901).code[resolve(99901)[k]],/^0x[a-f0-9]{64}$/)
 }
 assert.throws(()=>resolve(1))
})
