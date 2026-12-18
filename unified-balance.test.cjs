const {test}=require('node:test')
const assert=require('node:assert/strict')
const U=require('./unified-balance.js')
const addr='0x'+'a'.repeat(40),word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0')
const symbol=s=>word(32)+word(s.length).slice(2)+Buffer.from(s).toString('hex').padEnd(64,'0')
test('USDC amounts preserve precision without floating point',()=>{
 assert.equal(U.decimal('10000000000000000.000001'),10000000000000000000001n)
 assert.equal(U.fmt(10000000000000000000001n),'10,000,000,000,000,000.000001')
 for(const invalid of ['-1','1e6','Infinity','0.0000001',1])assert.throws(()=>U.decimal(invalid))
})
test('Gateway total only covers returned domains; missing is not zero',()=>{
 const data={token:'USDC',balances:Object.keys(U.domains).map(domain=>({domain:Number(domain),depositor:addr,balance:'0.100001'}))}
 const result=U.gatewayRows(data,addr)
 assert.equal(result.total,1200012n)
 assert.equal(U.gatewayRows({...data,balances:data.balances.slice(1)},addr).total,null)
 assert.equal(U.gatewayRows({...data,balances:data.balances.map(r=>({...r,balance:'0'}))},addr).total,0n)
})
test('Gateway rejects duplicated or foreign domain, wrong token/account',()=>{
 for(const data of [
  {balances:[{domain:19,balance:'1'},{domain:19,balance:'2'}]},
  {balances:[{domain:99801,balance:'1'}]},
  {token:'EURC',balances:[]},
  {balances:[{domain:19,balance:'1',depositor:'0x'+'b'.repeat(40)}]},
  {balances:[{domain:19,balance:'-5'}]}
 ])assert.throws(()=>U.gatewayRows({token:'USDC',...data,balances:data.balances.map(r=>({depositor:addr,...r}))},addr))
})
test('wallet balances are pinned to the validated block and check decimals',async()=>{
 const now=()=>1700000000000
 const call=async(method,params)=>{
  if(method==='eth_chainId')return '0x3e7'
  if(method==='eth_getBlockByNumber')return {number:'0x1',timestamp:'0x'+(now()/1000).toString(16)}
  assert.equal(params[1],'0x1')
  if(method==='eth_getCode')return '0x6001'
  if(method==='eth_call'&&params[0].data==='0x95d89b41')return symbol('USDC')
  return method==='eth_getBalance'?'0x1':params[0].data==='0x313ce567'?word(6):word(1234500)
 }
 const result=await U.readWallet(call,999,addr,[{token:addr,symbol:'USDC',decimals:6}],now)
 assert.equal(result.values[0],1234500n)
 assert.equal(result.native,1n)
 await assert.rejects(U.readWallet(call,998,addr,[],now),/Wrong RPC network/)
 await assert.rejects(U.readWallet(call,999,addr,[{token:addr,symbol:'USDC',decimals:18}],now),/decimals/)
 await assert.rejects(U.readWallet(call,999,addr,[],()=>now()+31000),/Stale/)
})
test('HyperCore financial values are distinct and time validated',()=>{
 const d={time:1000,marginSummary:{accountValue:'-12.34567890',totalMarginUsed:'4'},withdrawable:'0'}
 assert.equal(U.coreSummary(d,1000).equity,-1234567890n)
 assert.throws(()=>U.coreSummary(d,32000),/Stale/)
 assert.throws(()=>U.coreSummary({...d,withdrawable:'-1'},1000))
})
test('network-specific sources never mix testnet and mainnet and request reads only',async()=>{
 for(const env of ['testnet','mainnet']){
  const cfg=U.config[env],signal=new AbortController().signal,calls=[]
  const request=async(url,body,s)=>{
   calls.push([url,body]);assert.equal(s,signal)
   if(url===cfg.gateway){
    assert.equal(body.token,'USDC');assert(body.sources.every(x=>x.depositor===addr));assert(body.sources.some(x=>x.domain===19))
    return {token:'USDC',balances:body.sources.map(x=>({...x,balance:'0'}))}
   }
   if(url===cfg.core)return {time:Date.now(),marginSummary:{accountValue:'0',totalMarginUsed:'0'},withdrawable:'0'}
   if(Array.isArray(body))return Promise.all(body.map(req=>request(url,req,s)))
   const chain=url===cfg.elysium?cfg.chain:cfg.hyperChain
   let result
   if(body.method==='eth_chainId')result='0x'+chain.toString(16)
   else if(body.method==='eth_getBlockByNumber')result={number:'0x1',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)}
   else if(body.method==='eth_getBalance')result='0x0'
   else if(body.method==='eth_getCode')result='0x6001'
   else if(body.method==='eth_call'&&body.params[0].data==='0x95d89b41')result=symbol(body.params[0].to===cfg.eWrap?'WHYPE':'USDC')
   else if(body.method==='eth_call')result=body.params[0].data==='0x313ce567'?word(body.params[0].to===cfg.eWrap?18:6):word(0)
   else assert.fail('unexpected method '+body.method)
   return {id:body.id,jsonrpc:'2.0',result}
  }
  const sources=U.sources(env,addr,signal,request)
  await Promise.all(Object.values(sources).map(fn=>fn()))
  assert.deepEqual(new Set(calls.map(x=>x[0])),new Set([cfg.gateway,cfg.core,cfg.elysium,cfg.hyper]))
 }
 assert.throws(()=>U.sources('simulation',addr))
})
test('balance tab is opt-in, clears on account/network switch, rejects late data',async t=>{
 const nodes=new Map()
 const node=id=>{
  if(!nodes.has(id))nodes.set(id,{disabled:false,textContent:'',rows:[],replaceChildren(){this.rows=[]},insertRow(){const row={cells:[],insertCell(){const cell={textContent:''};this.cells.push(cell);return cell}};this.rows.push(row);return row}})
  return nodes.get(id)
 }
 t.mock.method(globalThis,'fetch',async()=>{throw Error('must not read until refresh')})
 const oldDocument=globalThis.document;globalThis.document={getElementById:node}
 try{
  const ui=U.mount()
  ui.context('testnet',addr,true)
  assert.equal(node('ubRefresh').disabled,false)
  assert.equal(node('ubGateway').textContent,'—')
  let reads=0
  const pending=[]
  t.mock.method(globalThis,'fetch',(url,options)=>{
   reads++
   return new Promise(resolve=>pending.push(()=>resolve({ok:true,json:async()=>({balances:[]})})))
  })
  const run=node('ubRefresh').onclick()
  assert.equal(reads,4)
  ui.context('mainnet','0x'+'b'.repeat(40),true)
  assert.equal(node('ubGateway').textContent,'—')
  pending.forEach(resolve=>resolve())
  await run
  assert.equal(node('ubGateway').textContent,'—')
  assert.equal(node('ubGatewayState').textContent,'Not read')
  assert.match(node('ubStatus').textContent,/bbbb/)
  ui.context(null,null,false)
  assert.equal(node('ubRefresh').disabled,true)
 }finally{globalThis.document=oldDocument}
})
