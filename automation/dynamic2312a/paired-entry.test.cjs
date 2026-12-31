'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {independent,archiveReaders}=require('./paired-entry.cjs')
const {executor,tokens}=require('../live239/release.json')
const raw=()=>{
 const v=[],add=(method,params,result)=>v.push({method,params,result})
 add('eth_chainId',[],'0x1863d')
 for(let i=0;i<3;i++)add('eth_getBlockByNumber',['0x64',false],{number:'0x64',hash:'0x'+'1'.repeat(64),timestamp:'0x42',baseFeePerGas:'0x30'})
 for(const n of ['latest','pending','0x64'])add('eth_getTransactionCount',[executor,n],'0xf')
 add('eth_getBalance',[executor,'0x64'],'0x7b')
 for(const t of tokens)add('eth_call',[{to:t,data:'0x70a08231'+executor.toLowerCase().slice(2).padStart(64,'0')},'0x64'],'0x'+'2'.padStart(64,'0'))
 add('eth_gasPrice',[],'0x2f')
 add('eth_blockNumber',[],'0x64')
 return {PUBLICNODE:v,DRPC:structuredClone(v)}
}
test('public fee entry reads the pinned archive through the supplied scoped wire only',async()=>{
 let n=0
 const group=archiveReaders(async()=>{n++;throw Error('DENY')})
 a.equal(group.length,2)
 for(const g of group)await a.rejects(g.evidence(),/DENY/)
 a.equal(n,2)
})
test('independent ledger inputs require two consistent sources and three anchors per source',()=>{
 const data=raw()
 a.equal(independent(data).balance.native,'123')
 for(const f of [v=>v.pop(),v=>v[1].result.hash='0x11',v=>v[5].result='0x11',v=>v[7].result='0x2',v=>v.push(v[8]),v=>v.splice(3,1),v=>v[2].result.number='0x65',v=>v[6].result='0x10',v=>v.at(-1).result='0x63']){
  const x=raw()
  f(x.DRPC)
  a.throws(()=>independent(x))
 }
})

test('independent selector accepts an ahead provider only at the lower common height',()=>{
 const x=raw()
 x.PUBLICNODE.at(-1).result='0x65'
 a.equal(independent(x).block.number,100)
 x.DRPC.at(-1).result='0x65'
 a.throws(()=>independent(x))
 const y=raw()
 for(const v of Object.values(y))v[6].result='0x10'
 a.throws(()=>independent(y))
})
