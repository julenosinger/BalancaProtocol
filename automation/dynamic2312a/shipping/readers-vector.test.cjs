'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const {archive,prices,hyper,preflight,reviewPlan}=require('./readers-vector.cjs')
const {AbiCoder}=require('../../../vault/node_modules/ethers')
const money=require('./readers-price.cjs')
const sample=require('../../../reports/prommx-2312/FINALIZED-SAMPLE.json')
test('the reviewed derivative keeps both unarmed approval commitments and the exact topology',()=>{
 const v=reviewPlan()
 a.equal(v.TOPOLOGY,require('../audit/plan.cjs').TOPOLOGY)
 const hooks=require('../private-vector.cjs').source().exercise
 a.ok(hooks.includes('const referencePin=null')&&hooks.includes('const reviewedPin=null'))
 const pin='1'.repeat(64)
 a.throws(()=>preflight(__dirname,__dirname,pin,pin),/INPUT_PINS/)
 a.throws(()=>preflight('.',__dirname,pin,'2'.repeat(64)),/PATH/)
 a.throws(()=>preflight(__dirname,__dirname,'0'.repeat(64),pin),/INPUT_PINS/)
})
test('independent projection checks historical finalized balances, fees, costs and tampering',()=>{
 const bytes=Buffer.from(money.archive(money.seed()))
 const rows=archive(bytes)
 a.deepEqual(prices(rows,500000000n,sample.balance),{
  feeSell:'365802500000000',feeBuy:'40596',gasSell:'341853500000000',gasBuy:'375504000000000'})
 a.throws(()=>prices(rows,507000001n,sample.balance),/FEE_STATE/)
 for(const field of ['nonce','native','whype','usdc']){
  const forged={...sample.balance,[field]:String(BigInt(sample.balance[field])+1n)}
  a.throws(()=>prices(rows,500000000n,forged),/FEE_(BALANCE|STATE)/)
 }
 rows[0].cost='1'
 a.throws(()=>archive(Buffer.from(JSON.stringify(rows))),/ARCHIVE/)
})
// Unit-only ABI inputs exercise decoding and rejection. No captures, pins,
// reference files or integration fixtures are generated here.
test('direct HyperEVM decoding binds arguments, canonical ABI and header without a projection',()=>{
 const abi=AbiCoder.defaultAbiCoder()
 const who='0x'+'a'.repeat(40),hash='0x'+'1'.repeat(64)
 const block={number:'0x20',hash,timestamp:'0x64',parentHash:'0x'+'3'.repeat(64),baseFeePerGas:'0x30'}
 const read=(address,types,args,outputs,values)=>({method:'eth_call',params:[{
  to:'0x'+address.padStart(40,'0'),data:abi.encode(types,args)},block.number],result:abi.encode(outputs,values)})
 const inputs=[{method:'eth_chainId',params:[],result:'0x3e6'},
  ...['latest',block.number].map(t=>({method:'eth_getBlockByNumber',params:[t,false],result:{...block}})),
  read('80a',['uint32'],[135],['tuple(string,uint32,uint8,uint8,bool)'],[['HYPE',0,2,0,false]]),
  read('800',['address','uint16'],[who,135],['int64','uint64','int64','uint32','bool'],[-2,1,0,0,false]),
  read('80f',['uint32','address'],[0,who],['int64','uint64','uint64','int64'],[92,15,0,0]),
  read('806',['uint32'],[135],['uint64'],[6]),read('807',['uint32'],[135],['uint64'],[7])]
 a.deepEqual(hyper(inputs,who,135,100000),{hash,mark:'600000000000000',oracle:'700000000000000',position:'-20000000000000000',margin:'77'})
 a.throws(()=>hyper(inputs,who,135,115000),/HYPER_TIME/)
 a.throws(()=>hyper(inputs,'0x'+'b'.repeat(40),135,100000),/CONFLICT/)
 a.throws(()=>hyper(inputs.slice(0,-1),who,135,100000),/CONFLICT/)
 const bad=structuredClone(inputs)
 bad.at(-1).result+='00'
 a.throws(()=>hyper(bad,who,135,100000),/ABI/)
 for(const key of ['baseFeePerGas','parentHash','number','timestamp']){
  const fork=structuredClone(inputs)
  delete fork[2].result[key]
  a.throws(()=>hyper(fork,who,135,100000),/HYPER_FORK/)
 }
 const missing=structuredClone(inputs)
 for(const k of [1,2])delete missing[k].result.parentHash
 a.throws(()=>hyper(missing,who,135,100000),/HYPER_HEADER/)
 a.throws(()=>hyper(inputs.filter((_,i)=>i!==2),who,135,100000),/CONFLICT/)
 inputs[2].result.hash='0x'+'2'.repeat(64)
 a.throws(()=>hyper(inputs,who,135,100000),/HYPER_FORK/)
})
test('02 independently binds chain, parent, post-code and post-price anchors',()=>{
 const {feeAnchors}=require('./readers-vector.cjs')
 const tag='0x10',word=n=>'0x'+String(n).repeat(64)
 const row=(m,result,params=[])=>({method:'eth_'+m,result,params})
 const h=()=>row('getBlockByNumber',{number:tag,hash:word(1),parentHash:word(2),baseFeePerGas:'0x1',timestamp:'0x10'},[tag,false])
 const s=[h(),row('blockNumber',tag),row('chainId','0x'+(99901).toString(16)),h(),row('getCode','0x01'),
  h(),row('getTransactionCount','0x2'),row('gasPrice','0x1'),h()]
 a.equal(feeAnchors(s,tag).hash,word(1))
 for(const i of [2,3,5,7,8])a.throws(()=>feeAnchors(s.filter((_,j)=>j!==i),tag))
 s[5].result.parentHash=word(3);a.throws(()=>feeAnchors(s,tag))
 s[5]=h();s[2].result='0x1';a.throws(()=>feeAnchors(s,tag),/FEE_CHAIN/)
})
