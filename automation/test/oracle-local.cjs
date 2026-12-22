'use strict'
const E=require('../../vault/node_modules/ethers'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {digest}=require('../../vault/positions.cjs')
const oracle=require('../controlled/oracle20.cjs'),C=require('../chain.cjs')
const P=require('../../market/oracle.cjs')
const Q=10n**18n,U=10n**6n
module.exports=async({p,v,h,provider,call,keys,c,actor,observers})=>{
 assert.match(await call('web3_clientVersion'),/anvil/i)
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18677')
 const snap=await call('evm_snapshot')
 const db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE controls (market TEXT, generation INTEGER, stopped INTEGER, emergency_stop INTEGER);')
 db.exec(require('node:fs').readFileSync(__dirname+'/../controlled/oracle20.sql','utf8'))
 const d1={prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>({meta:db.prepare(sql).run(...args)})})})}
 try{
  const reserves=await v.ledger(p.usd)
  await (await v.earmark(p.usd,0,0)).wait()
  await (await v.withdraw(p.base,96n*Q/1000n,false)).wait()
  await (await v.withdraw(p.usd,reserves[0]-5n*U,false)).wait()
  assert.equal((await v.ledger(p.base))[0],4n*Q/1000n)
  const size=Q/2000n,spec=require('../networks.cjs').profiles[c.key]
  await assert.rejects(v.quote(false,size),/stale/)
  const t=(await provider.getBlock('latest')).timestamp,at=t*1000
  const scope={market:p.market,chain:p.chain,amm:p.amm,from:t,until:t+30,revision:String(await v.revision()),
   epoch:String(await v.roleEpoch()),size:String(size),generation:1}
  for(const role of ['reporter','verifier'])scope[role]={address:p[role],nonce:'0',gas:'500000',price:'100000000000',budget:'50000000000000000'}
  const grant={...scope,id:digest(scope)}
  db.prepare('INSERT INTO controls VALUES (?,1,0,0)').run(p.market)
  db.prepare('INSERT INTO oracle_grants VALUES (?,?,1,1)').run(p.market,grant.id)
  const tape={key:c.key,chain:p.chain,started:at,index:spec.index,coin:'HYPE',
   context:{mark:60n*Q,oracle:60n*Q,received:at,szDecimals:2,index:spec.index,funding:0n},
   book:{time:at,bids:[{price:60n*Q-Q/100n,size:Q}],asks:[{price:60n*Q+Q/100n,size:Q}]},
   external:{time:at,hash:E.id('local source'),mark:60n*Q,oracle:60n*Q,index:spec.index,chain:p.hyper}}
  const proposal=P.propose(tape,{count:6,key:c.key,rmsBps:1,end:at-at%60000},spec,size,null,at)
  assert.equal(proposal.ready,true)
  const out=[]
  for(const role of ['verifier','reporter']){
   const start=Date.now(),log=oracle.journal(d1,p,grant,role)
   const g=await C.monitorAt(call,await provider.send('eth_getBlockByNumber',['latest',false]),p)
   g.referenceTime=await v.referenceTime();g.referencePrice=await v.referencePrice()
   let sent=0
   const args={role,p,grant,log,call,load:async()=>({proposal,g}),secret:()=>keys[role].privateKey,clock:()=>t+1,
    broadcast:async raw=>{
     const hash=await call('eth_sendRawTransaction',[raw]);sent++
     if(role==='verifier')throw Error('lost response')
     return hash
    }}
   db.exec('UPDATE controls SET emergency_stop=1')
   await assert.rejects(oracle.run(args),/EMERGENCY_STOP/)
   db.exec('UPDATE controls SET emergency_stop=0')
   await assert.rejects(oracle.run({...args,secret:()=>keys[role==='reporter'?'verifier':'reporter'].privateKey}),/KEY_MISMATCH/)
   const first=await oracle.run(args)
   assert.equal(first.state,role==='verifier'?'RECOVERY_REQUIRED':'SUBMITTED')
   const recover=()=>oracle.run({...args,log:oracle.journal(d1,p,grant,role)})
   let recovered=await recover()
   for(let i=0;recovered.state==='RECOVERY_REQUIRED'&&i<80;i++){
    await new Promise(resolve=>setTimeout(resolve,25))
    recovered=await recover()
   }
   assert.equal(sent,1)
   assert.ok(['INCLUDED','FINALIZED'].includes(recovered.state))
   const rec=await provider.getTransactionReceipt(first.hash)
   out.push({role,...recovered,gas:Number(rec.gasUsed),elapsed:Date.now()-start})
   if(role==='verifier')await assert.rejects(v.quote(false,size),/stale/)
  }
  await assert.rejects(v.quote(false,size),/stale or divergent position/)
  if(observers?.length===2)await require('./session-local21.cjs')({p,call,provider,observers,c})
  await require('../../vault/local-observation.cjs')(provider,h,actor('witness'),actor('reconciler'),0n,0n)
  await assert.rejects(v.quote(false,size),/residual exposure/)
  const reduce=await v.quote(true,size)
  assert.equal(reduce.output,size)
  assert.equal(await h.marginDeficit(),true)
  await call('evm_increaseTime',[31]);await call('evm_mine')
  await assert.rejects(v.quote(true,size),/stale/)
  await require('./atomic20.cjs')({p,provider,call,keys,v})
  console.log(JSON.stringify({labOnly:true,chain:p.chain,oraclePair:out,reducingInput:String(reduce.input),increasing:'residual exposure'}))
 }finally{db.close();assert.equal(await call('evm_revert',[snap]),true)}
}
