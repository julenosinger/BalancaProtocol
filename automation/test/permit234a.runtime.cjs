'use strict'
// Isolated workerd integration. Only chain and source adapters are fixtures,
// with disposable per-process keys. No live RPC requests or application secrets.
const {Miniflare}=require('miniflare')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {build}=require('../../vault/node_modules/esbuild')
const {fixture}=require('./operation-fixture232.cjs')
const {copy}=require('../v5/quorum23.cjs')
const {draft,cancel}=require('../v5/mandate234a.cjs')
const {permit}=require('../v5/operations232.cjs')
const {messages}=require('../v5/typed.cjs')
const roles=['witness','reconciler','reporter','verifier']
async function run(){
 const x=await fixture({network:'mainnet'}),{p,people,s}=x
 const cp={height:1,hash:E.id('local checkpoint')}
 const ctrl='coordinator',ctx={chain:p.chain,planHash:p.planHash}
 const workers=await Promise.all([...roles,ctrl].map(async k=>{
  const data=k===ctrl?null:await x.inputs[k].ownRead()
  const mockState={...copy(s),operator:E.ZeroAddress,paused:false,status:'VERIFIED_V5'}
  const code=await build({stdin:{contents:`
   const M=require('./manual234a.cjs'),S=require('./state23.cjs'),P=require('./private23.cjs')
   M.state=async(p,cp,trader)=>{const s=${JSON.stringify(mockState)}
    s.trader=trader
    s.block.timestamp='0x'+Math.floor(Date.now()/1000).toString(16)
    s.sequence=BigInt(s.sequence)
    s.economicExposure=BigInt(s.economicExposure)
    return s}
   P.anchors=async()=>true
   S.collect=async()=>{const x=${JSON.stringify(copy(data))},t=x.t,n=Date.now()-1000
    t.started=t.account.time=t.external.time=t.context.received=t.book.time=t.orders.at=x.c.end=n
    return x}
   export {${k===ctrl?'V5Coordinator':'V5Operational'}} from './service232.mjs'
   export default {fetch(){return new Response(null,{status:404})}}
  `,resolveDir:path.resolve(__dirname,'../v5')},bundle:true,platform:'browser',format:'esm',target:'es2022',
   write:false,minify:true,external:['cloudflare:workers'],alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},
   define:{MANUAL234A:JSON.stringify(cp),PUBLIC23:JSON.stringify(p),ROLE23:JSON.stringify(k),VERIFIED_MAINNET:'null'}})
  const flags={ENVIRONMENT:'mainnet',CHAIN_ID:'99901',AUTOMATION_ENABLED:'false',MAX_DAILY_WRITES:'0',AUTO_HEDGE_ENABLED:'false',DRY_RUN:'true'}
  if(k!==ctrl)flags[k.toUpperCase()+'_PRIVATE_KEY']=people[k].privateKey
  return {name:k,modules:true,script:code.outputFiles[0].text,compatibilityDate:'2026-07-30',bindings:flags,d1Databases:{DB:'isolated'},
   serviceBindings:k===ctrl?Object.fromEntries(roles.map(role=>['V5_'+role.toUpperCase(),{name:role,entrypoint:'V5Operational'}])):{},
   outboundService:()=>{throw Error('UNEXPECTED_IO')}}
 }))
 const mf=new Miniflare({workers:[{name:'consumer',modules:true,compatibilityDate:'2026-07-30',
  script:"export default {async fetch(req,e){const {k,v}=await req.json();return Response.json(await e.C[k](v))}}",
  serviceBindings:{C:{name:ctrl,entrypoint:'V5Coordinator'}}},...workers]})
 const call=async(k,v)=>(await mf.dispatchFetch('https://private.invalid/',{method:'POST',body:JSON.stringify({k,v})})).json()
 try{
  const db=await mf.getD1Database('DB',ctrl)
  for(const file of ['activation21/storage','v5/pilot-store23','v5/leases232','v5/public235'])
   for(const sql of fs.readFileSync(path.resolve(__dirname,'..',file+'.sql'),'utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
  await db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,99901)').run()
  const {inspect}=await import('../../worker/quorum234a.mjs')
  const result=await inspect({check:()=>call('check')},p,true)
  assert.equal(result.ready,true,JSON.stringify(result))
  assert.equal(result.operator,false)
  assert.equal(result.operatorAddress,E.ZeroAddress)
  assert.equal(result.contract,'VERIFIED_V5')
  assert.equal(result.paused,false)
  for(const [purpose,buy] of [['SWAP_ATOMIC',0],['SWAP_ATOMIC',1],['RECONCILE_ATOMIC',0]]){
   const h=await call('health')
   assert(h.ready&&!h.active)
   const size=purpose==='SWAP_ATOMIC'?'500000000000000':'0'
   const r={trader:p.roles.treasury,purpose,buy,size,nonce:'0',sequence:'2',revision:'5',
    max_in:buy?'40000':size,min_out:buy||size==='0'?size:'30000'}
   const {g}=draft(p,cp,h,r,Date.now()-1000,120)
   const m=permit(p,g,r)
   r.signature=await people.treasury.signTypedData(m.domain,m.types,m.value)
   const input={...ctx,action:'permit',data:{g,request:r}}
   const st=await call('manage',input)
   assert(st.active,JSON.stringify(st))
   assert.equal((await call('manage',input)).error,'AUTHORIZATION_CONFLICT')
   const intent={purpose,trader:r.trader,buy:!!buy,size}
   const res=await call('quote',{...ctx,intent})
   assert(!res.error,res.error)
   const typed=messages(p,res.order,res.pair,res.prices,s)
   assert.equal(res.signatures.length,size==='0'?2:4)
   for(const [i,sig] of res.signatures.entries()){
    const k=roles[i],t=typed[k]
    assert.equal(E.verifyTypedData(t.domain,t.types,t.value,sig),p.roles[k])
   }
   assert.deepEqual((await call('quote',{...ctx,intent})).signatures,res.signatures)
   const revoke=cancel(p,st)
   const signature=await people.treasury.signTypedData(revoke.domain,revoke.types,revoke.value)
   assert.equal((await call('manage',{...ctx,action:'revoke',data:{grant:st.grant,signature}})).active,false)
   assert.equal((await call('quote',{...ctx,intent})).error,'OWNER_AUTHORIZATION_REQUIRED')
   console.log('PASS local workerd permit, signatures, recovery and revocation',purpose,buy,res.signatures.length)
   // Independent local contract scenarios with reset nonce and revision.
   await db.prepare('DELETE FROM v5_lease').run()
  }
  const Q=require('../v5/public235.cjs')
  const status=await call('health')
  const trader=E.Wallet.createRandom().address
  assert.equal(status.marketPolicy.enabled,false)
  const m=Q.draft(p,cp,status.marketPolicy,s,BigInt(p.limits.maxSize),3,3600,Date.now()-1000)
  const sig=await people.treasury.signTypedData(m.domain,m.types,m.value)
  const packet={...ctx,action:'openPublic',data:{value:m.value,signature:sig}}
  const policy=await call('manage',packet)
  assert.equal(policy.enabled,true,JSON.stringify(policy))
  assert.equal((await call('health')).active,false)
  const intent={purpose:'SWAP_ATOMIC',trader,buy:true,size:'500000000000000'}
  const trade={...ctx,publicGrant:policy.id,intent}
  const res=await call('quote',trade)
  assert(!res.error,JSON.stringify(res.error&&res))
  assert.equal(res.order.trader,trader)
  assert.equal(res.signatures.length,4)
  assert.deepEqual((await call('quote',trade)).signatures,res.signatures)
  assert.equal((await call('quote',{...trade,intent:{...intent,purpose:'RECONCILE_ATOMIC'}})).error,'SCOPE')
  // Exercise the actual HTTP bridge. A public policy must not also need
  // a trader-specific Treasury permit on the final recheck.
  const {quote}=await import('../../worker/v5quote232.mjs')
  const origin='https://preview.invalid'
  const invoke=async service=>quote(new Request(origin+'/api/v5/quote',{method:'POST',headers:{
   'Content-Type':'application/json','Origin':origin},body:JSON.stringify({...ctx,trader,buy:true,size:intent.size})}),
   {V5_MAINNET:service},{plans:{mainnet:p}})
  const bound={health:()=>call('health'),quote:arg=>call('quote',arg)}
  const returned=await (await invoke(bound)).json()
  assert.equal(returned.publicGrant,policy.id,JSON.stringify(returned.error))
  assert.deepEqual(returned.signatures,res.signatures)
  assert.equal(returned.order.trader,trader)
  let calls=0
  const stopped=await invoke({...bound,health:async()=>++calls===1?call('health'):{...ctx,active:false,marketPolicy:{enabled:false}}})
  assert.equal((await stopped.json()).error,'STOPPED')
  const stop=Q.cancel(p,policy)
  const signature=await people.treasury.signTypedData(stop.domain,stop.types,stop.value)
  assert.equal((await call('manage',{...ctx,action:'closePublic',data:{signature}})).enabled,false)
  assert.equal((await call('quote',trade)).error,'OWNER_AUTHORIZATION_REQUIRED')
  assert.equal((await call('manage',packet)).error,'AUTHORIZATION_CONFLICT')
  console.log('PASS public policy · independent trader, four private proofs, recovery, scope and revocation')
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
