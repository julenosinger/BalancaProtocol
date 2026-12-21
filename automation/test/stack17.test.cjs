'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {postRotation:p,vars}=require('../config.cjs')
const {verify}=require('../audit/bindings.cjs'),{inspect}=require('../audit/assets.cjs')
const {profiles}=require('../networks.cjs')
const {Interface}=require('../readonly-ethers.mjs')
const {context}=require('../fleet.cjs')
const clock=()=>Math.floor(Date.now()/1000)
function fixture(env='testnet'){
 const services={},files={}
 const ns='balanca-automation-'+env
 const database=env==='testnet'?'fd685b1c-7eec-401b-a9c5-079cd9f17a4e':'00000000-0000-0000-0000-000000000011'
 const plain={...vars,CHAIN_ID:String(profiles[env].network.chain),ENVIRONMENT:'elysium-'+env+'-dry-run'}
 for(const k of ['coordinator','witness','reconciler']){
  const admin=k==='coordinator',name=admin?ns:'balanca-'+k+'-'+env
  const bindings=Object.entries(plain).map(([name,text])=>({type:'plain_text',name,text}))
  const secret=name=>({name,type:'secret_text'})
  if(admin)bindings.push({name:'DB',type:'d1',database_id:database},
   {name:'CYCLES',type:'durable_object_namespace',class_name:'MarketCycle',namespace_id:env},
   ...['witness','reconciler'].map(role=>({name:role.toUpperCase(),type:'service',service:'balanca-'+role+'-'+env,environment:'production'})),
   secret('ALCHEMY_MAINNET_API_KEY'),...(env==='testnet'?[secret('ALCHEMY_API_KEY')]:[]))
  else bindings.push(secret(k.toUpperCase()+'_PRIVATE_KEY'))
  services[name]={bindings,obs:{invocation:false,traces:false},schedules:admin?['*/5 * * * *']:[],
   subdomain:{enabled:admin,previews_enabled:false},refs:{domains:[],services:{outgoing:[],
    incoming:admin?[]:[{name:k.toUpperCase(),service:ns,environment:'production'}]}},
   deployments:[{versions:[{percentage:100,version_id:'local'}]}]}
  files[k]={name,version:'local',match:true,sha256:'0'.repeat(64)}
 }
 return {metadata:{services},files,database,coordinator:services[ns],witness:services[files.witness.name]}
}
test('worker metadata audit fails for public, aliased, log-exporting or unpinned policies',()=>{
 const {metadata,files}=fixture()
 assert.equal(verify(p,metadata,files).witness.private,true)
 for(const mutate of [x=>x.subdomain.enabled=true,x=>x.subdomain.previews_enabled=true,x=>x.schedules.push('* * * * *'),
  x=>x.refs.domains.push('alias'),x=>x.refs.services.incoming.push({}),x=>x.obs.traces=true,
  x=>x.bindings.at(-1).text='never',x=>x.deployments[0].versions[0].percentage=50]){
  const f=fixture();mutate(f.witness)
  assert.throws(()=>verify(p,f.metadata,f.files))
 }
})
test('coordinator rejects signer credentials, alternate databases, mutable flags and mismatched code',()=>{
 for(const mutate of [
  f=>f.coordinator.bindings.push({name:'WITNESS_PRIVATE_KEY',type:'secret_text'}),
  f=>f.coordinator.bindings.find(x=>x.name==='DB').database_id='other',
  f=>f.coordinator.bindings.find(x=>x.name==='DRY_RUN').text='false',
  f=>f.coordinator.bindings.find(x=>x.name==='WITNESS').service='different',
  f=>f.files.reconciler.match=false,f=>f.files.coordinator.version='stale']){
  const f=fixture();mutate(f)
  assert.throws(()=>verify(p,f.metadata,f.files))
 }
})
for(const env of ['testnet','mainnet'])test(env+' rejects token substitution even at a finalized height',async()=>{
 const {c}=context(env),abi=new Interface(['function symbol() view returns (string)'])
 const read=async (method,args=[])=>{
  if(method==='eth_chainId')return '0x'+c.chain.toString(16)
  if(method==='eth_getBlockByNumber')return {number:'0x10',timestamp:'0x'+clock().toString(16),hash:p.market}
  if(method==='eth_getCode')return '0x01'
  if(method==='eth_call'){
   assert.equal(args[1],'0x10')
   if(args[0].data==='0x313ce567')return '0x'+(18).toString(16).padStart(64,'0')
   return abi.encodeFunctionResult('symbol',['OTHER'])
  }
 }
 await assert.rejects(inspect(env,read),/WRONG_TOKEN/)
})

test('a Mainnet worker set cannot reuse the Testnet Durable Object namespace or D1 database',()=>{
 const e=require('../../vault/node_modules/ethers')
 const t=fixture(),f=fixture('mainnet')
 const live={...p,chain:99901,hyper:999,operator:e.ZeroAddress,base:context('mainnet').c.wrapped,usd:context('mainnet').c.usdc}
 for(const k of ['treasury','witness','reconciler','guardian','account','reporter','verifier','recoveryAdmin','amm','mandate'])
  live[k]=e.getAddress(e.id('test-role/'+k).slice(0,42))
 live.market=e.id('namespace-fixture')
 const changed={AMM_ADDRESS:live.amm,HEDGE_MANDATE_ADDRESS:live.mandate,MARKET_ID:live.market,DEDICATED_ACCOUNT:live.account}
 for(const worker of Object.values(f.metadata.services)){
  for(const b of worker.bindings)if(changed[b.name])b.text=changed[b.name]
 }
 Object.assign(f.metadata.services,t.metadata.services)
 const checked=verify(live,f.metadata,f.files,{database:f.database})
 assert.equal(checked.coordinator.namespace,'balanca/v4/mainnet/99901')
 for(const db of [undefined,t.database])assert.throws(()=>verify(live,f.metadata,f.files,{database:db}),/ISOLATION/)
 f.coordinator.bindings.find(b=>b.name==='CYCLES').namespace_id='testnet'
 assert.throws(()=>verify(live,f.metadata,f.files,{database:f.database}),/ISOLATION/)
})

test('a zero balance and a nonzero target never become a submitted short or a contract credit',()=>{
 const {assess}=require('../audit/inventory.cjs')
 const ledger={market:p.market,paused:true,tradeAuthorized:false,attestedPosition:null,attestedMargin:null,
  target:10n**18n,inventoryDeviation:-(10n**18n),rows:[p.base,p.usd].map(token=>({token,reserves:0n}))}
 const zero=assess(p,ledger,{position:0n,free:0n})
 assert.equal(zero.externalObservation.gross,0n)
 assert.equal(zero.externalObservation.net,0n)
 assert.equal(zero.contractCredit.position,null)
 assert.equal(zero.marginShortfall,10000000n)
 assert.deepEqual(zero.quantities,{observed:0n,desired:null,proposed:0n,executable:0n,sent:0n,filled:0n,residual:ledger.inventoryDeviation})
 assert.equal(assess(p,ledger,null).externalObservation.net,null)
 assert.throws(()=>assess(p,{...ledger,inventoryDeviation:1n},null),/EXPOSURE_MISMATCH/)
 assert.throws(()=>assess(p,{...ledger,paused:false},null),/WRONG_MARKET/)
})
