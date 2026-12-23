'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {DatabaseSync}=require('node:sqlite')
const E=require('../../vault/node_modules/ethers'),Q=require('../v5/quorum23.cjs')
const {budget}=require('../v5/batch23.cjs'),{decode,inspectReceipt,verifyHistory}=require('../v5/treasury23.cjs')
const {privateRole,store,anchors}=require('../v5/private23.cjs'),{rig,empty}=require('./pilot-fixture23.cjs')
const raw=fs.readFileSync(__dirname+'/../v5/manifest23.json','utf8'),release=decode(raw)
const keys=Object.fromEntries(Q.roles.map(k=>[k,E.Wallet.createRandom()]))
function fixture(){
 const p=structuredClone(release),start=Date.now()
 let now=start
 const clock=()=>now
 for(const k of Q.roles)p.roles[k]=keys[k].address
 const state=empty(p,now,E.id('anchor'))
 const x=rig(p,keys,state,clock)
 x.args.wait=async n=>{now+=n}
 return {...x,p,state,clock}
}
test('23 package is independent, hash pinned, zero value, exact price and gas limits',()=>{
 const {pins}=require('../config.cjs')
 assert.throws(()=>decode(raw.replace('99801','99901')),/PACKAGE/)
 assert.notEqual(release.planHash,'0xff725b474c1e85e2bd03904fbe4472491ca01a9c1e6ab34597bb1e24735b4c88')
 assert.equal(release.planHash,'0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9')
 assert.equal(release.proofs,E.getCreateAddress({from:release.amm,nonce:1}))
 assert.equal(release.actions.reduce((x,a)=>x+BigInt(a.gas)*BigInt(release.priceCapWei),0n),E.parseEther('0.001968'))
 for(const a of release.actions)assert(![pins.amm,pins.mandate].includes(a.to)&&a.value==='0x0')
})
test('23 deployment recovery rejects duplicate, invalid and wrong receipts',async()=>{
 const h=E.id('one')
 await assert.rejects(verifyHistory(release,[h,h],[]),/BAD_HISTORY/)
 await assert.rejects(verifyHistory(release,[h],[]),/SECOND_PROVIDER/)
 assert.throws(()=>inspectReceipt(release,0,h,{status:'0x0'},{}),/TRANSACTION/)
 const a=release.actions[0],b=E.id('block'),common={blockNumber:'0x30',blockHash:b}
 const tx={...common,hash:h,chainId:99801,nonce:17,from:a.from,to:null,value:'0x0',input:a.data}
 const r={...common,contractAddress:release.amm,transactionHash:h,gasUsed:'0x789',effectiveGasPrice:'0x1',status:'0x1',
  logs:[{...a.logs[0],address:release.amm,transactionHash:h,...common}]}
 inspectReceipt(release,0,h,r,tx)
 assert.throws(()=>inspectReceipt(release,0,h,r,{...tx,nonce:18}),/TRANSACTION/)
 assert.throws(()=>inspectReceipt(release,0,h,{...r,logs:[]},tx),/EVENT/)
 assert.throws(()=>inspectReceipt(release,0,h,{...r,effectiveGasPrice:'120000001'},tx),/GAS/)
})
test('23 backoff is bounded, order restored and no wallet traffic',async()=>{
 let calls=0
 const read=budget(async rows=>{
  calls++;assert(rows.length<=8)
  if(calls===1)return [{error:{code:-32017}}]
  return rows.map(({id,params})=>({id,result:params[0]})).reverse()
 },async()=>{})
 const q=Array.from({length:20},(_,i)=>['eth_getCode',[i]])
 assert.deepEqual(await read(q),q.map(x=>x[1][0]))
 assert.equal(calls,4)
 await assert.rejects(read([['eth_sendTransaction',[]]]),/BATCH_DENIED/)
 await assert.rejects(budget(async()=>{throw {status:429}},async()=>{})(q),/RPC_THROTTLED/)
})
test('23 independent quorum one-use and receipt-only',async()=>{
 const x=fixture(),q=await Q.aggregate(x.args)
 assert.equal(q.method,'recordPilot')
 assert.equal(q.writes,0);assert.equal(new Set(q.signatures).size,4)
 assert.equal(q.order.size,'0');assert.equal(q.order.trader,x.p.roles.treasury)
 assert.equal(q.prices.price,65000000n)
 await assert.rejects(Q.aggregate(x.args),/DUPLICATE/)
})
for(const [label,edit] of Object.entries({
 emergency:g=>g.stop=true,breaker:g=>g.breaker=true,expired:g=>g.end=0,wrongChain:g=>g.chain=99901,
 wrongAmm:g=>g.amm=E.ZeroAddress,wrongPlan:g=>g.planHash=E.ZeroHash,moreThanOne:g=>g.count=2,
 wrongRole:g=>g.role='verifier',automatic:g=>g.financial=true,dry:g=>g.dryRun=true,
 noFinality:g=>g.finalizedGenesis=false,wide:g=>g.end+=300000
}))test('23 each signer independently denies '+label,async()=>{
 const x=fixture();edit(x.ctl.witness)
 await assert.rejects(Q.aggregate(x.args),/PILOT_GRANT_DENIED/);assert.equal(x.saved.size,0)
})
for(const [label,edit] of Object.entries({
 opened:s=>s.paused=false,operator:s=>s.operator=release.roles.operator,
 preloaded:s=>s.economicExposure=1,used:s=>s.pilotDigest=E.id('used'),nonce:s=>s.nonce=1,
 sequence:s=>s.sequence=2,epoch:s=>s.epoch=99,revision:s=>s.revision++,position:s=>s.position=-1,
 pending:s=>s.pending=1,old:s=>s.block.timestamp='0x1',market:s=>s.marketId=E.id('other')
}))test('23 rejects changed state '+label,async()=>{
 const x=fixture();edit(x.state)
 await assert.rejects(Q.aggregate(x.args));assert.equal(x.saved.size,0)
})
for(const [label,edit] of Object.entries({
 divergence:t=>t.context.oracle='110000000000000000000',margin:t=>t.external.free=1,
 orders:t=>t.orders.all=1,depth:t=>t.book.bids[0].size=0,stale:t=>t.external.time=0,
 wrongAsset:t=>t.index=159,wrongChain:t=>t.external.chain=999
}))test('23 independent observation rejects '+label,async()=>{
 const x=fixture(),s=x.inputs.reporter,f=s.ownRead
 s.ownRead=async()=>{const data=await f();edit(data.t);return data}
 x.args.services.reporter=Q.signer(s)
 await assert.rejects(Q.aggregate(x.args));assert.equal(x.saved.size,0)
})
test('23 substituted local sample and canonicality fail before signature',async()=>{
 const x=fixture(),w=x.args.services.witness
 const samples={witness:await w.observe()};samples.witness.t.account.free='1'
 await assert.rejects(w.seal({samples,grant:x.args.grant}),/SUBSTITUTED/)
 const y=fixture()
 for(const k of Q.roles)y.args.services[k]=Q.signer({...y.inputs[k],canonical:async()=>false})
 await assert.rejects(Q.aggregate(y.args),/REORG/);assert.equal(y.saved.size,0)
})
test('23 concurrent reservations and restart consume a single durable slot',async()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync(__dirname+'/../v5/pilot-store23.sql','utf8'))
 const d1={prepare(sql){return {bind(...v){return {first:()=>db.prepare(sql).get(...v),run:()=>({meta:db.prepare(sql).run(...v)})}}}}}
 const now=Date.now(),id=E.id('permit')
 db.prepare('INSERT INTO v5_grant VALUES(?,?,?,?,?,?,?,?,?,0,0)').run(release.planHash,99801,'witness',id,now-10,now+30000,1,E.id('block'),'0x25')
 const v=store(d1,release,'witness'),take=s=>s.reserve('slot',id,E.id('digest'))
 assert.equal((await v.get()).grant_id,id)
 assert.deepEqual(await Promise.all([take(v),take(v)]),[true,false])
 assert.equal(await take(store(d1,release,'witness')),false)
 db.exec('UPDATE v5_grant SET emergency_stop=1')
 assert.equal(await v.reserve('slot2',id,E.id('x')),false)
 db.close()
})
test('23 blocked release cannot use a secret or a cross-role binding',()=>{
 assert.throws(()=>privateRole({},release,'witness'),/LOCKED/)
 assert.throws(()=>privateRole({REPORTER_PRIVATE_KEY:'invalid'},release,'witness'),/ROLE_ISOLATION/)
})
test('23 different finalized checkpoint fails closed',async()=>{
 const io={direct:async(method,args)=>method==='eth_chainId'?'0x185d9':{number:'0x5',hash:E.id('other')},l1:async()=>'0x3e6'}
 await assert.rejects(anchors(io,release,{number:'0x6'},{},{finalized_number:'0x5',finalized_hash:E.id('original')}),/GENESIS_REORG/)
})
test('23 stop asserted after reservation prevents issuing a signature',async()=>{
 const x=fixture()
 let attempts=0
 for(const k of Q.roles)x.args.services[k]=Q.signer({...x.inputs[k],reserve:async()=>{x.ctl[k].stop=true;return true},
  wallet:{address:keys[k].address,signTypedData:()=>{attempts++}}})
 await assert.rejects(Q.aggregate(x.args),/DENIED/);assert.equal(attempts,0)
})
test('23 refusal to release signatures after aggregate expiry',async()=>{
 const x=fixture(),s=x.args.services.verifier
 x.args.services.verifier={observe:s.observe,seal:async q=>({...await s.seal(q),expiry:x.clock()})}
 await assert.rejects(Q.aggregate(x.args),/EXPIRED_SIGNATURE/)
})
test('23 opt-in private builds expose no transaction transport, installed builds exclude private grant RPC',()=>{
 const {buildSync}=require('../../vault/node_modules/esbuild')
 const path=require('node:path')
 for(const role of Q.roles){
  const artifact=buildSync({entryPoints:[path.join(__dirname,'../v5/authorized23.mjs')],define:{ROLE23:JSON.stringify(role)},
   alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},bundle:true,platform:'browser',external:['cloudflare:workers'],
   format:'esm',write:false,minify:true}).outputFiles[0].text
  assert(artifact.includes('V5PrivatePilot'))
  assert(!/eth_send|wallet_send|eth_sign|signTransaction|sendRawTransaction/.test(artifact))
 }
 const installed=fs.readFileSync(__dirname+'/../v5/build23.cjs','utf8')
 assert(!installed.includes('authorized23.mjs'))
})
test('23 no signing without both deployment and a live private permit',async()=>{
 const x=fixture(),s=x.p.roles.witness
 const env={PILOT_ROLE:'witness',PILOT_PLAN:x.p.planHash,PILOT_MODE:'ONE_PAUSED_PROOF',CHAIN_ID:'99801',
  AUTOMATION_ENABLED:'true',DRY_RUN:'false',AUTO_HEDGE_ENABLED:'false',MAX_DAILY_WRITES:'0',
  WITNESS_PRIVATE_KEY:keys.witness.privateKey,DB:{prepare:()=>({bind:()=>({first:async()=>null})})}}
 assert.equal(s,keys.witness.address)
 await assert.rejects(privateRole(env,x.p,'witness').observe(),/MISSING_GRANT/)
})
