const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const T=require('./testnet.js')
const addr='0x'+'a'.repeat(40)
const word=n=>'0x'+n.toString(16).padStart(64,'0')
const mock=async(method,params)=>{
 switch(method){
 case 'eth_chainId':return '0x185d9'
 case 'eth_getBlockByNumber':return {number:'0x123',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)}
 case 'eth_call':
  assert.equal(params[1],'0x123')
  assert.equal(params[0].to,'0x'+'0'.repeat(38)+'64')
  return word({'0xa3b1b31d':291,'0xd127f54a':99801,'0x051038f2':116}[params[0].data])
 case 'eth_getBalance':
  assert.deepEqual(params,[addr,'0x123'])
  return word(1234567890000000000n)
 default:throw Error('unexpected method')
 }
}
test('all ArbSys calls and optional balance are pinned to the same block',async()=>{
 const n=await T.network(mock,addr)
 assert.equal(n.balance,'1.234567');assert.equal(n.version,116)
 assert.equal((await T.network(mock)).balance,null)
})
test('rejects wrong network, malformed result, mismatched height and expired block',async()=>{
 for(const [name,bad] of [['eth_chainId','0x1'],['eth_call','0x'],['eth_call',word(9)],['eth_getBlockByNumber',{number:'0x123',timestamp:'0x1'}]]){
  await assert.rejects(T.network((method,p)=>method===name?bad:mock(method,p)))
 }
})
test('normalizes public ETH depth and rejects bad levels or timestamps',()=>{
 const a={px:'100',sz:'1.2'},b={px:'101',sz:'0.25'}
 const data={coin:'ETH',time:30000,levels:[[a],[b]]}
 assert.equal(T.normalize(data,30000).mid,100.5)
 for(const bad of [{coin:'BTC'},{time:1},{time:35000},{levels:[[b],[a]]},{levels:[[a,a],[b]]},{levels:[[],[b]]},{levels:[[{...a,sz:'NaN'}],[b]]}])
  assert.throws(()=>T.normalize({...data,...bad},30000))
 assert.equal(T.fresh(30000,45001),false)
})
function provider(){
 const p=new EventEmitter()
 p.chain='0x185d9';p.accounts=[addr];p.calls=[]
 p.request=async({method})=>{
  p.calls.push(method)
  if(method==='eth_chainId')return p.chain
  if(['eth_requestAccounts','eth_accounts'].includes(method))return p.accounts
  throw Error('unexpected wallet method')
 }
 return p
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
test('wrong chain hides address, changes reload, revoked permissions clear listeners',async()=>{
 const p=provider();let state
 const w=T.wallet(v=>state=v)
 await w.connect(p);assert.equal(state.address,addr)
 p.chain='0x1';p.emit('chainChanged');await tick()
 assert.equal(state.address,undefined);assert.match(state.status,/Wrong network/)
 p.chain='0x185d9';p.accounts=['0x'+'b'.repeat(40)];p.emit('accountsChanged');await tick()
 assert.equal(state.address,p.accounts[0])
 p.accounts=[];p.emit('accountsChanged');await tick()
 assert.equal(state.status,'Disconnected')
 assert.equal(p.listenerCount('chainChanged'),0)
 assert.deepEqual([...new Set(p.calls)],['eth_requestAccounts','eth_chainId','eth_accounts'])
})
test('late wallet response does not revive disconnected session',async()=>{
 let resolve,state
 const w=T.wallet(v=>state=v),p=provider()
 p.request=()=>new Promise(r=>resolve=r)
 const pending=w.connect(p);w.disconnect();resolve([addr]);await pending
 assert.equal(state.status,'Disconnected')
})
test('missing wallet or rejected permission stays disconnected',async()=>{
 let state
 const w=T.wallet(v=>state=v),p=provider()
 w.connect(null);assert.match(state.status,/No injected/)
 p.request=async()=>{throw {code:4001}}
 await w.connect(p);assert.equal(state.status,'Request declined')
 assert.equal(p.listenerCount('disconnect'),0)
})

test('rejects snapshots from a previous market even if they are fresh',()=>{
 for(const base of ['BTC','SOL','HYPE','ETH']){
  const snapshot={coin:base,time:1000,levels:[[{px:'10',sz:'1'}],[{px:'11',sz:'1'}]]}
  assert.equal(T.normalize(snapshot,1001,base).coin,base)
  assert.throws(()=>T.normalize(snapshot,1001,base==='ETH'?'HYPE':'ETH'))
 }
})
