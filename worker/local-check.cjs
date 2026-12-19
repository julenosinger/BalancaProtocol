// Disposable session in an in-memory SQLite database. No public RPC or journal writes.
const {DatabaseSync}=require('node:sqlite')
const {Interface}=require('../vault/node_modules/ethers')
const fs=require('node:fs'),assert=require('node:assert/strict')
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(__dirname+'/schema.sql','utf8'))
const DB={
 prepare(sql){
  const stmt=db.prepare(sql)
  return {bind(...p){return {first:async()=>stmt.get(...p),all:async()=>({results:stmt.all(...p)}),run:async()=>({meta:stmt.run(...p)})}}}
 },
 async batch(list){
  db.exec('BEGIN')
  try{const results=[];for(const q of list)results.push(await q.run());db.exec('COMMIT');return results}
  catch(e){db.exec('ROLLBACK');throw e}
 }
}
async function test(){
 const {journal}=await import('./journal.mjs'),{advance}=await import('./protocol.mjs')
 const hash='0x'+'bc'.repeat(32),other='0x'+'da'.repeat(32)
 global.fetch=async(url,{body})=>{
  const {id,method}=JSON.parse(body)
  assert(['eth_chainId','eth_getBlockByNumber'].includes(method))
  const result=method==='eth_chainId'?'0x4cef52':{number:'0xa',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash}
  return Response.json({jsonrpc:'2.0',id,result})
 }
 await require('./check.cjs')((url,init)=>journal(new Request(url,init),{DB}))
 const address='0x'+'ba'.repeat(20),id='market',abi=new Interface(require('../vault/BalancaAMM.abi.json'))
 db.prepare('INSERT INTO cursors VALUES(?,?,10,9,?,0)').run(id,address,'')
 const read=()=>db.prepare('SELECT * FROM cursors').get()
 const first=read()
 const encoded=abi.encodeEventLog(abi.getEvent('HedgeRequested'),[other,10,1])
 let canonical=hash
 const call=async m=>m==='eth_getBlockByNumber'?{hash:canonical}:[{...encoded,address,transactionHash:other,blockNumber:'0xa',blockHash:canonical,logIndex:'0x1'}]
 const run=r=>advance(DB,id,r,call,{height:12,hash:canonical},abi)
 const count=()=>db.prepare('SELECT COUNT(*) AS n FROM protocol_events').get().n
 assert.equal((await run(first)).events,1)
 assert.equal(read().height,12)
 assert.equal(await run(read()),'Caught up')
 await assert.rejects(run(first),/Concurrent/)
 assert.equal(count(),1)
 db.prepare('INSERT INTO observations VALUES(?,12,?,100,?)').run(id,hash,'{}')
 canonical=other;assert.match(await run(read()),/Reorg/);assert.equal(count(),0)
 assert.equal(db.prepare('SELECT * FROM observations').get(),undefined)
 assert.equal(read().height,9)
 assert.equal((await run(read())).events,1)
 assert.equal(db.prepare('SELECT * FROM protocol_events').get().block_hash,other)
 assert.equal(count(),1)
 console.log('PASS forged final/rejection guard, indexing, CAS, replay, reorg, orphaned history and cursor reset')
}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1})

module.exports.indexCycle=async function(data,c,call,options={}){
 assert.equal(c.chain,31337)
 assert.match(await call('web3_clientVersion'),/anvil/i)
 const {register,sync}=await import('./protocol.mjs')
 const id=await register(DB,c,data,call)
 const m=db.prepare('SELECT * FROM markets WHERE id=?').get(id)
 await sync(DB,m,call,c)
 const events=db.prepare('SELECT kind FROM protocol_events WHERE market=?')
 const first=events.all(id).map(r=>r.kind)
 assert(first.includes('Swap')&&first.includes('Capital')&&first.includes('HedgeRequested')&&first.includes('Observation'),first.join(','))
 const row=db.prepare('SELECT * FROM observations WHERE market=?').get(id)
 assert.equal(BigInt(JSON.parse(row.body).base.reserves),49n*10n**18n)
 if(options.hedge){
  assert.equal(JSON.parse(row.body).protectionAtBlock,true)
  assert.equal(JSON.parse(row.body).reported_sequence,'2')
  for(const event of ['PositionWitnessed','PositionReconciled','Mandate','Proposed','Report'])assert(first.includes(event),event)
  assert.equal(BigInt(JSON.parse(row.body).reported_residual),48n*10n**18n)
  assert.equal(BigInt(JSON.parse(row.body).reported_pending),0n)
  console.log('PASS indexed mandate, proposal, partial fill and separate attested residual snapshot')
 }
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cursors WHERE market=?').get(id).n,2)
 await sync(DB,m,call,c)
 assert.equal(events.all(id).length,first.length)
 const forged=structuredClone(data);forged.contracts[0].runtimeBytecodeHash='0x00'
 await assert.rejects(register(DB,c,forged,call))
 console.log('PASS manifest → indexer → local SQLite history and 49 base inventory after swap · idempotence, two addresses, divergent runtime')
}
