'use strict'
// Controlled EIP-1193 and RPC adapters. No key, signature or network traffic.
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {predict,erc,iface,terms,encode}=require('../../vault/intent239.cjs')
const gas=require('../../vault/gas2311.cjs')
const release=require('../live239/release.json')
const file=require.resolve('../../vault/intent239-ui.cjs')
const sandbox={module:{exports:{}},require:require('node:module').createRequire(file),PROMMX_PARALLEL2311:true,
 performance,crypto:require('node:crypto').webcrypto,setTimeout}
require('node:vm').runInNewContext(require('node:fs').readFileSync(file,'utf8'),sandbox)
const client=sandbox.module.exports
const hex=E.toQuantity,owner=E.getAddress('0x'+'1'.repeat(40))
const quote={buy:false,budget:1000000000000000n,size:315391717000000n,minOut:1n,maxPoolFee:100n,slippageBps:50n}
const base=500000000n
function scenario(opts={}){
 const asks=[],sent=[],saved=[],resets=[]
 const c={...release,origin:'https://prommx-2311b-preview.julenosinger.workers.dev',executorFees:['684608283000000','53900'],
  canonicalInclusion:true,feeExpiry:Date.now()+300000,codeHash:E.keccak256('0x12'),implementationHash:E.keccak256('0x12')}
 const trader=predict(c.router,c.implementation,owner)
 const rpc=second=>({
  getBlock:async()=>({number:222,hash:E.id('canonical'),timestamp:Math.floor(Date.now()/1000)}),
  getBalance:async()=>10n**18n,getCode:async()=>'0x12',
  async call({data}){
   const fn=data.slice(0,10)
   for(const [api,name,value] of [[iface,'pool',c.amm],[iface,'traderFor',trader],[iface,'nonces',0n],
    [erc,'allowance',opts.funded&&asks.length?quote.budget:0n],[erc,'balanceOf',2n*quote.budget],
    [erc,'decimals',18],[erc,'approve',!(opts.simulation&&asks.length)]])
    if(fn===api.getFunction(name).selector)return api.encodeFunctionResult(name,[value])
   a.equal(fn,E.id('paused()').slice(0,10))
   return E.AbiCoder.defaultAbiCoder().encode(['bool'],[false])
  },
  async send(method,args){
   const n=asks.length,tip=BigInt(opts.tips?.[n]??(n?1000000:0))
   switch(method){
    case 'eth_chainId':return hex(c.chain)
    case 'eth_getBlockByNumber':{
     const number=args[0]==='latest'?hex(222+n):args[0]
     const reorg=opts.reorg&&n&&number===hex(222)&&second
     return {number,hash:E.id(reorg?'fork':'canonical'),baseFeePerGas:opts.legacy?null:hex(base)}
    }
    case 'eth_maxPriorityFeePerGas':return hex(tip)
    case 'eth_feeHistory':throw Error('method unavailable')
    case 'eth_gasPrice':return hex(base+tip)
    case 'eth_estimateGas':
     if(opts.offline&&n&&second)throw Error('provider unavailable')
     return hex(opts.units?.[n]??54220)
    default:throw Error(method)
   }
  }
 })
 const provider={request:async({method})=>method==='eth_accounts'?[opts.wallet&&asks.length?c.amm:owner]:
  hex(opts.chain&&asks.length?99801:99901)}
 const ctx={c,provider,owner,providers:[rpc(false),rpc(true)],valid:()=>true,k:Symbol(),phase(){},
  recheck:async()=>Date.now()+(opts.expired?-1:8000),save:r=>saved.push({...r}),records:()=>[],refresh:async()=>{}}
 const ui={start(title,reuse){a.equal(reuse,true);resets.push(title)},
  ask(args){asks.push(args);return opts.reject!==asks.length},close(){},
  async handoff(w,payload){
   a.equal(w,provider)
   sent.push(payload)
   if(opts.uncertain)throw Error('transport lost')
   throw Object.assign(Error('user declined'),{code:4001})
  }}
 return {asks,sent,saved,resets,ctx,ui,run:()=>client.perform(ctx,quote,ui)}
}
test('2311B approval at 54220 units, 0.5 gwei renews in place then hands off exactly once',async()=>{
 const s=scenario()
 await a.rejects(s.run(),/user declined/)
 a.equal(s.asks.length,2)
 a.equal(s.resets.length,1)
 const [old,fresh]=s.asks
 a.equal(old.rows['Gas estimate / limit'],'54220 / 62353')
 a.equal(old.rows['Gas price · gwei'],'0.5')
 a.equal(old.rows['Projected gas cost'],'0.00002711 HYPE')
 a.equal(old.rows.Approval,'0.001 WHYPE')
 a.equal(fresh.rows['Previous gas cap'],old.rows['Maximum approval gas cost'])
 a.equal(fresh.prepared,true)
 a.equal(fresh.expires,old.expires)
 a.match(fresh.notice,/priority/)
 a.equal(old.data.maxPriorityFeePerGas,'0x0')
 a.equal(fresh.data.maxPriorityFeePerGas,hex(1000000))
 a.equal(fresh.data.data,old.data.data)
 a.equal(s.sent.length,1)
 a.equal(s.sent[0].method,'eth_sendTransaction')
 a.equal(s.sent[0].params[0].maxFeePerGas,hex(501000000))
 a.equal(s.sent[0].params[0].data,old.data.data)
 a.deepEqual(s.saved.map(r=>r.stage),['APPROVAL_REQUESTED','REJECTED'])
})
test('2311B declining the updated review creates neither request nor journal entry',async()=>{
 const s=scenario({reject:2})
 await s.run()
 a.equal(s.asks.length,2)
 a.equal(s.saved.length+s.sent.length,0)
})
test('2311B persistent congestion is bounded to three reviews without wallet traffic',async()=>{
 const s=scenario({tips:[0,1,2,3]})
 await a.rejects(s.run(),/Gas keeps changing/)
 a.equal(s.asks.length,3)
 a.equal(s.saved.length+s.sent.length,0)
})
test('2311B cheaper legacy estimate follows the network and drops EIP-1559 fields',async()=>{
 const s=scenario({legacy:true,tips:[1000,0]})
 await a.rejects(s.run(),/user declined/)
 a.equal(s.asks.length,1)
 const tx=s.sent[0].params[0]
 a.equal(tx.gasPrice,hex(base))
 a.equal(tx.maxFeePerGas,undefined)
 a.equal(tx.maxPriorityFeePerGas,undefined)
})
test('2311B increase in units requires review even when the tip is unchanged',async()=>{
 const s=scenario({tips:[0,0,0],units:[54220,55000,55000]})
 await a.rejects(s.run(),/user declined/)
 a.equal(s.asks.length,2)
 a.equal(s.sent[0].params[0].gas,hex(63250))
})
for(const [name,options,error] of [
 ['owner changed',{wallet:true},/ACCOUNT/],['network changed',{chain:true},/ACCOUNT/],
 ['market expired',{expired:true},/QUOTE_STALE/],['hard cap',{tips:[0,110000000]},/GAS_CAP/],
 ['orphaned confirmed anchor',{reorg:true},/GAS_REORG/],['RPC failed',{offline:true},/GAS_RPC/],
 ['simulation failed',{simulation:true},/APPROVAL_SIMULATION/]
])test('2311B no wallet handoff when '+name,async()=>{
 const s=scenario(options)
 await a.rejects(s.run(),error)
 a.equal(s.sent.length+s.saved.length,0)
})
test('2311B an approval already mined during review is skipped',async()=>{
 const s=scenario({funded:true,reject:2})
 await s.run()
 a.equal(s.asks[1].title,'Review swap intent')
 a.equal(s.sent.length,0)
})
test('2311B uncertain approval is reconciled on next action, never sent again',async()=>{
 const s=scenario({uncertain:true})
 await a.rejects(s.run(),/transport lost/)
 const pending=s.saved.at(-1)
 a.equal(pending.stage,'APPROVAL_REQUESTED')
 s.ctx.records=()=>[pending]
 for(const p of s.ctx.providers)p.getLogs=async()=>[]
 const next=await s.run()
 a.equal(next.uid,pending.uid)
 a.equal(next.cursor,223)
 a.equal(s.sent.length,1)
})
test('2311B cancellation gets its own bounded review and blocks duplicate uncertain submissions',async()=>{
 const s=scenario({uncertain:true}),{ctx,ui}=s
 const i=terms(ctx.c,owner,quote,{nonce:0n,marketNonce:0n,timestamp:Math.floor(Date.now()/1000),paused:false})
 const row={id:encode(ctx.c,i).digest,intent:i,stage:'SUBMITTED'}
 await a.rejects(client.cancel(ctx,row,ui),/transport lost/)
 a.equal(s.asks.length,2)
 await a.rejects(client.cancel(ctx,row,ui),/CANCELLATION_PENDING/)
 a.equal(s.sent.length,1)
})
test('2311B reorg, backward block, chain and model changes cannot be consented as price drift',()=>{
 const g={chain:99901,legacy:false,block:'2',hash:E.id('h'),limit:'10',maxFee:'20',priority:'1',ceiling:'200'}
 for(const [change,error] of [[{chain:99801},/GAS_CHAIN/],[{legacy:true},/GAS_MODEL/],
  [{block:'1'},/GAS_HEAD/],[{hash:E.id('fork')},/GAS_REORG/]])
  a.throws(()=>gas.increases(g,{...g,...change}),error)
})
test('2311B actual TxReview modal resets rows, click handlers and confirmation before handoff',async()=>{
 const s=scenario(),elements=new Map(),frames=[]
 const node=()=>({dataset:{},children:[],focus(){},setAttribute(){},
  append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
  querySelector(key){if(!elements.has(key))elements.set(key,node());return elements.get(key)},
  showModal(){this.open=true},close(){this.open=false}})
 const document={body:node(),createElement:node}
 const original=s.ctx.provider.request
 let sends=0
 s.ctx.provider.request=async p=>{
  if(p.method!=='eth_sendTransaction')return original(p)
  sends++
  throw Object.assign(Error('user declined'),{code:4001})
 }
 const source=require('node:fs').readFileSync(require.resolve('../../review.js'),'utf8')
 const ui=require('node:vm').runInNewContext(source+'\nTxReview',{
  document,window:{ethereum:s.ctx.provider},setInterval,clearInterval,setTimeout,clearTimeout})
 const ask=ui.ask
 ui.ask=args=>{
  s.asks.push(args)
  const answer=ask(args)
  const rows=elements.get('dl').children
  frames.push({count:rows.length,sends,labels:rows.map(x=>x.textContent)})
  elements.get('#txConfirm').onclick()
  return answer
 }
 await a.rejects(client.perform(s.ctx,quote,ui),/user declined/)
 a.equal(frames.length,2)
 a.equal(frames[1].count,frames[0].count+2)
 a.equal(frames[1].labels.filter(v=>v==='Approval').length,1)
 a.equal(frames[1].sends,0)
 a.equal(sends,1)
})
