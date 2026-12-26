'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {pending,quantity,message}=require('../../vault/wallet-nonce.cjs')
const {localize}=require('../../vault/language236.cjs')
const from='0x'+'1'.repeat(40),chain=99901
const yes=()=>true,noWait=async()=>{}
function adapter(values,address=from,network='0x1863d'){
 const methods=[]
 const read=async(method,params)=>{
  methods.push(method)
  if(method==='eth_accounts')return [address]
  if(method==='eth_chainId')return network
  assert.equal(method,'eth_getTransactionCount')
  assert.deepEqual(params,[from,'pending'])
  const next=values.shift()
  if(next instanceof Error)throw next
  return next
 }
 return {read,methods}
}
test('238 · exactly one pending nonce fetch on success',async()=>{
 const {read,methods}=adapter(['0x0'])
 assert.equal(await pending(read,from,chain,yes,noWait),'0x0')
 assert.deepEqual(methods,['eth_getTransactionCount'])
 for(const invalid of [undefined,null,0,{},'',false,'0x','20','0x-1'])assert.equal(quantity(invalid),false)
})
for(const failure of [undefined,null,429,-32017,-32005]){
 test('238 · retry only the missing or throttled wallet nonce '+String(failure),async()=>{
  const {read,methods}=adapter([failure==null?failure:Object.assign(Error(),{code:failure}),'0x14'])
  assert.equal(await pending(read,from,chain,yes,noWait),'0x14')
  assert.deepEqual(methods,['eth_getTransactionCount','eth_accounts','eth_chainId','eth_getTransactionCount'])
 })
}
test('238 · reject persistent failure and invalid formats, never synthesize a nonce',async()=>{
 for(const values of [[null,null],['0xz'],[false],[0]]){
  const {read,methods}=adapter(values)
  await assert.rejects(pending(read,from,chain,yes,noWait),/Pending nonce unavailable/)
  assert(methods.length<=4)
 }
})
test('238 · no retry of user rejection or requests with explicit retry-after',async()=>{
 for(const err of [Object.assign(Error(),{code:4001}),Object.assign(Error(),{code:429,retryAfter:8})]){
  const {read,methods}=adapter([err,'0x14'])
  await assert.rejects(pending(read,from,chain,yes,noWait),e=>e===err)
  assert.equal(methods.length,1)
 }
})
test('238 · never retry across account, chain or evidence expiry',async()=>{
 for(const [account,id] of [['0x'+'2'.repeat(40),'0x1863d'],[from,'0x1']]){
  const {read,methods}=adapter([undefined,'0x14'],account,id)
  await assert.rejects(pending(read,from,chain,yes,noWait),/Wallet or network changed/)
  assert.equal(methods.length,3)
 }
 const {read,methods}=adapter([null,'0x14'])
 let current=true
 await assert.rejects(pending(read,from,chain,()=>current,async()=>{current=false}),/nonce unavailable/)
 assert.equal(methods.length,1)
})
test('238 · complete Portuguese messages on paused markets and provider failure',()=>{
 assert.equal(localize('Indicative mark only · insufficient depth · Paused'),'Apenas indicação de marcação · profundidade insuficiente · Pausado')
 assert.equal(localize('V5 · Mark / oracle gap above 1%.'),'V5 · Diferença entre marcação e oráculo acima de 1%.')
 assert.match(localize(message),/^Nonce pendente indisponível/)
})
