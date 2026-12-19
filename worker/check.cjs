// Disposable identity. Only signs a domain-specific journal login. No RPC or financial authorization.
const {Wallet}=require('../vault/node_modules/ethers')
const assert=require('node:assert/strict')
const host='balanca-vault-preview.julenosinger.workers.dev',origin='https://'+host
async function test(transport=fetch){
 const w=Wallet.createRandom(),owner=w.address.toLowerCase(),key='arc-testnet'
 async function api(action,params={},token=''){
  const body=JSON.stringify({action,key,owner,...params})
  const res=await transport(origin+'/api/journal',{method:'POST',headers:{origin,'content-type':'application/json',authorization:token},body,redirect:'error'})
  return {status:res.status,...await res.json()}
 }
 async function login(){
  const {nonce,message}=await api('challenge')
  assert(message.startsWith(host+' wants you to sign in with your Ethereum account:\n'+w.address))
  assert(message.includes('No funds or trading permission.')&&message.includes('Chain ID: 5042002'))
  const signature=await w.signMessage(message)
  const r=await api('login',{nonce,signature})
  assert(r.token)
  assert.equal((await api('login',{nonce,signature})).status,400)
  return r.token
 }
 const [one,two]=await Promise.all([login(),login()])
 const row={owner,key,id:crypto.randomUUID(),env:'testnet',amount:'10000',stage:'deposit',recipient:owner,
  at:Date.now(),block:1,state:'Deposit requested'}
 const results=await Promise.all([one,two].map(token=>api('write',{row:{...row,id:crypto.randomUUID()},version:0},token)))
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
 const {rows}=await api('list',{},two)
 assert.equal(rows.length,1)
 row.id=rows[0].row.id
 assert.equal((await api('write',{row,version:0},one)).duplicate,true)
 assert.equal((await api('write',{row:{...row,amount:'20000'},version:1},one)).status,400)
 row.state='Recovery required'
 assert.equal((await api('write',{row,version:1},two)).version,2)
 assert.equal((await api('audit',{id:row.id},one)).rows.length,2)
 assert.equal((await api('list',{key:'arc-mainnet'},two)).status,401)
 assert.equal((await api('list',{owner:Wallet.createRandom().address.toLowerCase()},two)).status,401)
 for(const state of ['Finalized','Failed definitively']){
  const fake={...row,state,proof:'0x'+'af'.repeat(32),serverAnchor:{height:0},hash:'0x'+'ac'.repeat(32)}
  assert.equal((await api('write',{row:fake,version:2},one)).status,400)
  assert.equal((await api('write',{row:{...fake,id:crypto.randomUUID()},version:0},one)).status,400)
 }
 assert.equal((await api('write',{row:{...row,state:'Rejected'},version:2},one)).version,3)
 assert.equal((await api('list',{},two)).rows[0].row.state,'Recovery required')
 assert.equal((await api('write',{row:{...row,id:crypto.randomUUID(),state:'Deposit requested'},version:0},two)).status,409)
 console.log('PASS D1 two independent logins, replay, simultaneous intent exclusion, recovery, immutable amount, version audit, owner and environment isolation')
}
module.exports=test
if(require.main===module)test().catch(e=>{console.error(e.message);process.exitCode=1})
