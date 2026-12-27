'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {quote,within,apply}=require('../../vault/gas2311.cjs')
const tx={from:'0x'+'7'.repeat(40),to:'0x'+'2'.repeat(40),data:'0xdeadbeef',value:'0x0'}
const hex=n=>'0x'+BigInt(n).toString(16)
const chain=99901
function fixture({base=500,tip=2,head=522,h='a',units=50000,network=chain,history=true}={}){
 return async(m,p)=>{
  switch(m){
   case 'eth_chainId':return hex(network)
   case 'eth_getBlockByNumber':return {number:p[0]==='latest'?hex(head):p[0],hash:'0x'+h.repeat(64),baseFeePerGas:base==null?null:hex(base)}
   case 'eth_estimateGas':a.deepEqual(p,[tx,'latest']);return hex(units)
   case 'eth_gasPrice':return hex((base??490)+tip)
   case 'eth_feeHistory':
    if(!history)throw Error('UNSUPPORTED')
    return {oldestBlock:hex(head-4),baseFeePerGas:Array(6).fill(hex(base??0)),reward:Array.from({length:5},()=>[hex(tip)])}
   case 'eth_maxPriorityFeePerGas':
    if(!history)throw Error('UNSUPPORTED')
    return hex(1000)
   default:throw Error('UNEXPECTED CALL')
  }
 }
}
const measure=(v={},extra={})=>quote({chain,tx,rpc:[fixture(v),fixture(v)],...extra})
test('2311 prices follow block base and p50 tip, one margin on units only',async()=>{
 const p=await measure(),low=await measure({base:330,tip:0}),high=await measure({base:560,tip:1})
 a.deepEqual([p.price,p.priority,p.maxFee,p.limit,p.projected,p.ceiling],['502','2','502','57500','25100000','28865000'])
 a.equal(within(p,low).price,'330')
 a.throws(()=>within(p,high),/GAS_REVIEW/)
 a.equal(apply(tx,low).maxFeePerGas,hex(330))
 a.equal(apply(tx,low).maxPriorityFeePerGas,'0x0')
})
test('2311 gas budgets and head divergence fail closed',async()=>{
 for(const x of [{capPrice:501n},{capUnits:57499n},{capWei:28864999n}])await a.rejects(measure({},x),/GAS_CAP/)
 for(const v of [{network:99801},{head:531},{h:'b'},{units:0}])await a.rejects(measure({},{rpc:[fixture(),fixture(v)]}),/GAS_/)
 const r=fixture();await a.rejects(measure({},{rpc:[r,r]}),/GAS_RPC/)
})
test('2311 unsupported history, higher estimate, testnet and legacy fees',async()=>{
 const q=await measure({},{rpc:[fixture({history:false}),fixture({history:false,units:60000})]})
 a.equal(q.estimate,'60000');a.equal(q.price,'502')
 const v={base:null,history:false,network:99801}
 const g=await measure(v,{chain:99801,rpc:[fixture(v),fixture(v)]})
 a.equal(g.legacy,true)
 const legacy=apply({...tx,maxFeePerGas:hex(99999)},g)
 a.equal(legacy.gasPrice,hex(492));a(!legacy.maxFeePerGas)
})