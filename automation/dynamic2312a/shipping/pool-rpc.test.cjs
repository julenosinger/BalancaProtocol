'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {poolRpc}=require('./pool-rpc.mjs')
const {plans}=require('../../v5/runtime234.cjs')
const {pinned}=require('../../v5/releases234.cjs')
const {anchor}=require('../../v5/anchor233.cjs')
const {Interface,id}=require('../../v5/hash23.mjs')
const {resolve}=require('../../v5/tokens23.cjs')
const group=require('../../group.cjs'),R=require('../../../multi/registry.js')
const compiled=plans()
const plan=k=>({...compiled[k],hashes:pinned(compiled[k].chain,compiled[k]).hashes})
const word=n=>'0x'+n.toString(16).padStart(64,'0'),qty=n=>'0x'+n.toString(16)
const selector=name=>id(name).slice(0,10)
const abi=new Interface([
 'function aggregate((address target,bytes callData)[])',
 'function tryAggregate(bool,(address target,bytes callData)[])'
])
const stamp=qty(Math.floor(Date.now()/1000))
const header=(n,p)=>({number:qty(n),hash:word(n),parentHash:word(n-1),timestamp:stamp,
 transactions:n===60?[p.hashes[7]]:[]})
function result(p,{method:m,params:[v]}){
 switch(m){
  case 'eth_chainId':return qty(p.chain)
  case 'eth_getBlockByNumber':return header(v==='latest'?120:v==='finalized'?99:Number(v),p)
  case 'eth_getCode':return '0x6001'
  case 'eth_getStorageAt':return word(1)
  case 'eth_getTransactionReceipt':return {transactionHash:v,blockHash:word(60),blockNumber:qty(60)}
  case 'eth_getTransactionByHash':return {hash:v,blockHash:word(60),blockNumber:qty(60)}
  case 'eth_call':{
   const s=v.data.slice(0,10)
   return word(s===selector('arbBlockNumber()')?120:s===selector('arbChainID()')?p.chain:s===selector('arbBlockHash(uint256)')?119:1)
  }
  default:assert.fail('unexpected method')
 }
}
const first=raw=>Promise.all([raw('eth_chainId'),raw('eth_getBlockByNumber',['latest',false])])
async function verify(network){
 const p=plan(network),T=resolve(p.chain),calls=[],ids=new Set(),start=Date.now()
 const raw=poolRpc(p,{async read(url,opt){
  const origins=network==='testnet'?['https://testnet-rpc.elysium.kinetiq.xyz']:
   ['https://elysium-rpc.publicnode.com','https://elysium.drpc.org','https://rpc.elysium.kinetiq.xyz']
  assert.ok(origins.includes(url))
  assert.equal(opt.credentials,'omit')
  assert.equal(opt.redirect,'manual')
  assert.equal(opt.method,'POST')
  const b=JSON.parse(opt.body),rows=[].concat(b)
  assert.ok(rows.length>0&&rows.length<=3)
  calls.push({url,when:Date.now(),size:rows.length})
  const out=rows.map(q=>{
   assert.ok(q.jsonrpc==='2.0'&&Number.isSafeInteger(q.id)&&q.id>0&&!ids.has(q.id))
   ids.add(q.id)
   return {jsonrpc:'2.0',id:q.id,result:result(p,q)}
  })
  return Response.json(Array.isArray(b)?out.reverse():out[0])
 }},new AbortController().signal)
 const b=await R.block(R.get(network),raw)
 assert.equal(b.height,120)
 const tag=b.tag,block=t=>raw('eth_getBlockByNumber',[t,false]),get=x=>raw('eth_getCode',[x,tag])
 const call=(to,data)=>raw('eth_call',[{to,data},tag])
 const [time,chain]=['getCurrentBlockTimestamp()','getChainId()'].map(name=>[group.address,selector(name)])
 const getter=abi.encodeFunctionData('aggregate',[[[p.amm,selector('base()')],[p.mandate,selector('vault()')],time,chain]])
 const balances=abi.encodeFunctionData('tryAggregate',[false,[
  [group.address,selector('getEthBalance(address)')+p.roles.account.slice(2).padStart(64,'0')],
  [p.amm,selector('ledger(address)')+p.tokens[0].slice(2).padStart(64,'0')],chain,time]])
 await Promise.all([
  call(p.proofs,selector('vault()')),block(tag).then(h=>anchor(raw,p.chain,h)),
  ...[p.amm,p.mandate,p.proofs,...p.tokens,...Object.keys(T.code)].map(get),
  raw('eth_getStorageAt',[p.tokens[0],T.wrapSlot,tag]),raw('eth_getStorageAt',[p.tokens[1],T.beaconSlot,tag]),
  call(T.beacon,'0x5c60da1b'),
  Promise.all([raw('eth_getTransactionReceipt',[p.hashes[7]]),raw('eth_getTransactionByHash',[p.hashes[7]]),block('finalized')])
   .then(async ([r,t,f])=>{
    const [incl,end]=await Promise.all([block(r.blockNumber),block(f.number)])
    assert.equal(incl.transactions[0],p.hashes[7]);assert.equal(t.blockHash,incl.hash);assert.equal(end.hash,f.hash)
   }),
  block(tag),get(group.address),call(group.address,balances),
  block(tag),get(group.address),call(group.address,getter)
 ])
 assert.equal((await block(tag)).hash,b.hash)
 assert.ok(ids.size>=30&&calls.length<=22&&Date.now()-start<9800)
 assert.equal(new Set(calls.map(c=>c.url)).size,network==='mainnet'?3:1)
 for(const c of calls)assert.ok(calls.filter(x=>x.url===c.url&&x.when<=c.when&&x.when>c.when-1000).reduce((n,x)=>n+x.size,0)<=6)
 const before=ids.size
 for(const [m,a] of [['eth_sendRawTransaction',['0x00']],['eth_getTransactionReceipt',[p.hashes[6]]],
  ['eth_getBlockByNumber',['0x3',false]],['eth_getBlockByNumber',[tag,true]],
  ['eth_getCode',[p.roles.treasury,tag]],['eth_getStorageAt',[p.tokens[1],T.wrapSlot,tag]],
  ['eth_call',[{to:group.address,data:abi.encodeFunctionData('aggregate',[[[p.roles.account,selector('base()')],time,chain]])},tag]],
  ['eth_call',[{to:p.proofs,data:selector('vault()'),from:p.roles.account},tag]]])await assert.rejects(raw(m,a),/READ_SCOPE/)
 assert.equal(ids.size,before)
}
test('both pinned networks, 30+ logical reads, reordered IDs, two free starts and no arbitrary calls',async()=>{
 await Promise.all(['mainnet','testnet'].map(verify))
})
test('no replay or continued use after malformed identity, HTTP failures, lease loss or abort',async()=>{
 const p=plan('testnet')
 for(const fault of ['id','extra','version','chain','error','hint','lease','abort',409,429,503]){
  const ctrl=new AbortController()
  let sends=0
  const raw=poolRpc(p,{async read(url,opt){
   sends++
   if(typeof fault==='number')return new Response(null,{status:fault})
   if(fault==='lease')throw Error('LEASE_UNCONFIRMED')
   if(fault==='abort')ctrl.abort()
   const rows=JSON.parse(opt.body).map(q=>({jsonrpc:'2.0',id:q.id,result:result(p,q)}))
   if(fault==='id')rows[1].id=rows[0].id
   if(fault==='extra')rows.push({...rows[0],id:5})
   if(fault==='version')rows[1].jsonrpc='1.0'
   if(fault==='chain')rows[0].result=qty(99901)
   if(fault==='error')rows[0].error=null
   return Response.json(rows,{headers:fault==='hint'?{'Retry-After':'2'}:{}})
  }},ctrl.signal)
  await assert.rejects(first(raw))
  await assert.rejects(raw('eth_chainId'))
  assert.equal(sends,1)
 }
})

test('a backup must match the chain, parent, selected block and timestamp before accepting any getter',async()=>{
 for(const field of ['chain','hash','timestamp','parentHash']){
  const p=plan('mainnet')
  let offPrimary=0
  const raw=poolRpc(p,{async read(url,opt){
   const wrong=url.includes('kinetiq')
   if(wrong)offPrimary++
   const qs=JSON.parse(opt.body)
   const rows=qs.map(q=>{
    let v=result(p,q)
    if(q.method==='eth_getBlockByNumber'){
     v.timestamp='0x60000000'
     if(wrong&&field!=='chain')v[field]=field==='timestamp'?'0x60000010':word(1500)
    }else if(wrong&&field==='chain'&&q.method==='eth_chainId')v='0x01'
    return {jsonrpc:'2.0',id:q.id,result:v}
   })
   return Response.json(rows)
  }},new AbortController().signal)
  const [,h]=await first(raw)
  await assert.rejects(raw('eth_getCode',[p.amm,h.number]),/REORG|network/)
  await assert.rejects(raw('eth_getBlockByNumber',[h.number,false]))
  assert.equal(offPrimary,1)
 }
})
