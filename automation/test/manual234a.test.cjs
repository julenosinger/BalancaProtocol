'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {fixture,sqlite}=require('./operation-fixture232.cjs')
const {access}=require('../v5/access234a.cjs')
const P=require('../v5/mandate234a.cjs'),O=require('../v5/operations232.cjs')
const E=require('../../vault/node_modules/ethers')
const {journal}=require('../v5/challenge232.cjs')
async function setup(options={}){
 const x=await fixture({network:'mainnet',...options})
 const {p,people,s,clock}=x,cp={height:1,hash:E.id('checkpoint')},{db,d1}=sqlite()
 db.exec('CREATE TABLE release21(singleton,chain,stopped,emergency_stop,generation);INSERT INTO release21 VALUES(1,'+p.chain+',1,0,1)')
 d1.batch=async items=>{
  db.exec('BEGIN')
  try{const results=items.map(x=>x.run());db.exec('COMMIT');return results}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 const store=k=>access(d1,p,cp,k,clock)
 const a=store('coordinator'),st=await a.status()
 const request={...x.row};delete request.signature
 const {g}=P.draft(p,cp,st,request,clock(),120)
 const {domain,types,value}=O.permit(p,g,request)
 request.signature=await people.treasury.signTypedData(domain,types,value)
 const input={g,request}
 s.sequence=BigInt(s.sequence)
 const sign=async()=>{
  const grant=await a.get(),permit=O.validate(p,grant,await a.policy(grant.grant_id),clock())
  const services={}
  for(const k of P.roles(request.purpose).slice(1)){
   const db=store(k)
   services[k]=O.roleService({...x.inputs[k],control:db.get,store:db})
  }
  const j=journal(d1,p,permit,clock)
  return O.aggregate({...x.args,permit,services,save:j.save,resume:await j.resume(s)})
 }
 return {...x,db,d1,a,cp,value,store,input,sign,issue:()=>a.issue(input,async()=>s)}
}
for(const network of ['mainnet','testnet'])for(const purpose of ['buy','sell','reconcile']){
 test('234A '+network+' '+purpose+' signed manual scope with persistent idempotent recovery',async()=>{
  const two=purpose==='reconcile'
  const x=await setup({network,buy:purpose==='buy',policy:two?{purpose:'RECONCILE_ATOMIC',size:'0',max_in:'0',min_out:'0'}:{}})
  await assert.rejects(x.a.get(),/OWNER_AUTHORIZATION_REQUIRED/)
  assert.equal((await x.issue()).active,true)
  await assert.rejects(x.issue(),/CONFLICT/)
  const bundle=await x.sign(),recovered=await x.sign()
  assert.deepEqual(recovered.signatures,bundle.signatures)
  assert.equal(bundle.signatures.length,two?2:4)
  assert.equal(bundle.chain,x.p.chain)
  assert.equal(bundle.method,two?'reconcileAtomic':'swapAtomic')
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM v5_lease').get().n,bundle.signatures.length)
  if(two)await assert.rejects(x.store('reporter').get(),/OWNER_AUTHORIZATION_REQUIRED/)
  const status=await x.a.status(),m=P.cancel(x.p,status)
  await assert.rejects(x.a.revoke({grant:status.grant,signature:x.input.request.signature}),/TREASURY/)
  const rev={grant:status.grant,signature:await x.people.treasury.signTypedData(m.domain,m.types,m.value)}
  assert.equal((await x.a.revoke(rev)).active,false)
  await assert.rejects(x.a.revoke(rev),/NO_ACTIVE/)
  await assert.rejects(x.sign(),/OWNER_AUTHORIZATION_REQUIRED/)
  await assert.rejects(x.issue(),/CONFLICT/)
 })
}
for(const [name,edit] of Object.entries({
 nonce:x=>x.s.nonce=5n,sequence:x=>x.s.sequence++,version:x=>x.s.revision++,paused:x=>x.s.paused=true,
 network:x=>x.input.g.chain=99801,domain:x=>x.input.g.plan=E.id('other'),checkpoint:x=>x.input.g.finalized_hash=E.id('fork'),
 deadline:x=>x.input.g.end_ms++,purpose:x=>x.input.request.purpose='HEDGE_IOC',trader:x=>x.input.request.trader=x.p.roles.operator,
 amount:x=>x.input.request.min_out='1',empty:x=>x.s.quote.available=0n,order:x=>x.s.pending=1n,
 clock:x=>x.wait(120001),unexpected:x=>x.input.request.data='0x',role:x=>x.s.treasury=x.p.roles.guardian,
 emergency:x=>x.db.exec('UPDATE release21 SET emergency_stop=1')
}))test('234A fail closed on '+name,async()=>{
 const x=await setup()
 await edit(x)
 await assert.rejects(x.issue())
 assert.equal(x.db.prepare('SELECT count(*) n FROM v5_grant').get().n,0)
})
test('234A no partial grant and correctly serialized concurrent Treasury intents',async()=>{
 const x=await setup()
 x.db.exec("CREATE TRIGGER fail BEFORE INSERT ON v5_policy WHEN NEW.role='reporter' BEGIN SELECT RAISE(ABORT,'fault'); END")
 await assert.rejects(x.issue(),/ACTIVATION_CONFLICT/)
 assert.equal((await x.a.status()).generation,0)
 x.db.exec('DROP TRIGGER fail')
 const result=await Promise.allSettled([x.issue(),x.issue()])
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1)
 assert.equal(x.db.prepare('SELECT count(*) AS n FROM v5_policy').get().n,5)
 x.db.exec('UPDATE release21 SET emergency_stop=1')
 await assert.rejects(x.sign(),/EMERGENCY_STOP/)
 x.db.exec('UPDATE release21 SET emergency_stop=0,generation=generation+1')
 await assert.rejects(x.sign(),/SCOPE_CHANGED/)
})
test('234A previously issued proof cannot be collected after an auth window',async()=>{
 const x=await setup()
 await x.issue()
 await x.wait(120000)
 await assert.rejects(x.sign(),/OWNER_AUTHORIZATION_REQUIRED/)
 assert.equal((await x.a.status()).active,false)
})
