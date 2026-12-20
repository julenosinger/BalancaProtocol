'use strict'
// No user credentials. This uses only the generated identities of automatic.cjs.
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const C=require('../chain.cjs'),{pins}=require('../config.cjs'),O=require('../controlled/one-cycle.cjs')
const {url}=require('./local-session.cjs')
async function testOnce({provider,verified,p,witness,reconciler,advance,finalize,file}){
 const rpc=(m,args=[])=>provider.send(m,args)
 assert.equal(provider._getConnection().url,url)
 assert.match(await rpc('web3_clientVersion'),/anvil/i)
 assert.notEqual(p.amm,pins.amm);assert.notEqual(p.mandate,pins.mandate)
 const fileName=file+'.once'
 let db
 function open(){
  if(db)db.close()
  db=new DatabaseSync(fileName)
  db.exec('CREATE TABLE IF NOT EXISTS journal(id TEXT PRIMARY KEY, entry TEXT NOT NULL)')
 }
 open()
 const storage=scope=>({
  get:k=>JSON.parse(db.prepare('SELECT entry FROM journal WHERE id=?').get(scope+k)?.entry||'null')||undefined,
  put:(k,v)=>db.prepare('INSERT OR REPLACE INTO journal VALUES(?,?)').run(scope+k,JSON.stringify(v))
 })
 const clock=()=>Math.floor(Date.now()/1000)
 const a=O.makePlan(verified,p,clock()+295,1,{witness:10n**17n,reconciler:10n**17n})
 assert.equal(a.seq,'3')
 const control={stopped:0,emergency_stop:0,generation:1,grant:a.id}
 const counters={witness:0,reconciler:0},start=clock()
 let loseResponse=true
 const build=(role,identity)=>O.privateRole(role,a,p,{
  kv:storage(role),rpcSeconds:8,control:async()=>({...control}),privateValue:()=>identity.privateKey,
  witnessProof:async()=>storage('witness').get(p.market+'/witness'),
  reads:()=>({call:rpc,l1:(m,args)=>m==='eth_chainId'?Promise.resolve('0x3e6'):rpc(m,args)}),
  async sources(io,g){
   const b=g.block
   await advance(2)
   const sample={user:p.account,coin:'HYPE',id:998,index:135,time:Number(b.timestamp)*1000,position:0n,free:0n}
   return {info:{...sample,source:'Hyperliquid Info',responseHash:b.hash},
    native:{...sample,source:'HyperEVM L1Read',hash:b.hash,height:b.number}}
  },
  async submit(raw){
   counters[role]++
   const tx=await rpc('eth_sendRawTransaction',[raw])
   if(loseResponse){loseResponse=false;throw Error('LOST_RESPONSE')}
   return tx
  }
 })
 const actors=()=>({witness:build('witness',witness),reconciler:build('reconciler',reconciler)})
 const step=()=>O.advance(storage('coordinator'),a,actors())
 await advance(2)
 control.emergency_stop=1
 await assert.rejects(step(),/EMERGENCY_STOP/)
 control.emergency_stop=0
 await assert.rejects(step(),/LOST_RESPONSE/)
 open()
 await assert.rejects(step(),/RECOVERY_REQUIRED/)
 await finalize()
 open()
 const first=await step()
 assert.equal(first.state,'WITNESS_CONFIRMED')
 await advance(2)
 control.generation=2
 await assert.rejects(step(),/EMERGENCY_STOP/)
 control.generation=1
 const next=await step()
 assert.equal(next.state,'AWAITING_FINALITY')
 await finalize()
 open()
 const result=await step()
 assert.equal(result.state,'COMPLETE')
 assert.equal(result.first,first.first)
 for(let i=0;i<4;i++)assert.deepEqual(await step(),result)
 const g=await C.snapshot(rpc,p)
 assert(g.riskBreach&&g.marginDeficit&&g.paused&&!g.position&&g.sequence===BigInt(a.seq)&&!BigInt(g.operator))
 assert.deepEqual(counters,{witness:1,reconciler:1})
 assert(clock()-start<300)
 assert(!db.prepare('SELECT entry FROM journal').all().some(x=>x.entry.includes(witness.privateKey)||x.entry.includes(reconciler.privateKey)))
 console.log('PASS controlled single cycle, restart, lost submission, stop, four duplicate alarms, Operator revoked, no credit')
 console.log(JSON.stringify({elapsed:clock()-start,submissions:counters,seq:a.seq,first:result.first,second:result.second,state:result.state}))
 db.close()
}
module.exports={testOnce}
