'use strict'
// Consumes metadata with secret NAMES only. It never connects to Cloudflare or
// forwards settings to a Worker. Compare the deployed module bytes independently.
const {check,reason}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const testDB='fd685b1c-7eec-401b-a9c5-079cd9f17a4e'
const roles=['coordinator','witness','reconciler']
function verify(p,metadata,files,options={}){
 const {network,namespace}=profile(p),env=network.env,active=options.active===true
 const names=Object.fromEntries(roles.map(role=>[role,'balanca-'+(role==='coordinator'?'automation':role)+'-'+env]))
 const out={}
 const prior=metadata.services['balanca-automation-testnet']
 const database=env==='testnet'?testDB:options.database
 const controlId=prior?.bindings.find(x=>x.name==='CYCLES')?.namespace_id
 check(/^[0-9a-f-]{36}$/.test(database)&&
  (env==='testnet'||database!==testDB&&controlId),'STORAGE_ISOLATION')
 const expected={CHAIN_ID:String(p.chain),AMM_ADDRESS:p.amm,HEDGE_MANDATE_ADDRESS:p.mandate,MARKET_ID:p.market,
  DEDICATED_ACCOUNT:p.account,AUTOMATION_ENABLED:String(active),DRY_RUN:String(!active),AUTO_HEDGE_ENABLED:'false',
  MAX_DAILY_WRITES:active?'1':'0',GAS_CEILING:String(p.gasCeiling),ENVIRONMENT:'elysium-'+env+(active?'-once':'-dry-run')}
 for(const k of roles){
  const worker=metadata.services[names[k]],module=files[k],admin=k==='coordinator'
  check(worker&&worker.deployments[0].versions.length===1&&worker.deployments[0].versions[0].percentage===100&&
   worker.deployments[0].versions[0].version_id===module.version&&module.match===true&&
   /^[a-f\d]{64}$/.test(module.sha256)&&module.name===names[k],'UNVERIFIED_DEPLOYMENT')
  const bindings=Object.fromEntries(worker.bindings.map(item=>[item.name,item]))
  check(Object.keys(bindings).length===worker.bindings.length&&Object.entries(expected).every(([name,value])=>
   bindings[name]?.type==='plain_text'&&bindings[name].text===value),'WRONG_ENVIRONMENT')
  const needsDb=admin||active
  if(needsDb)check(bindings.DB?.type==='d1'&&(bindings.DB.database_id||bindings.DB.id)===database,'STORAGE_ISOLATION')
  const secrets=admin?env==='testnet'?['ALCHEMY_API_KEY','ALCHEMY_MAINNET_API_KEY']:['ALCHEMY_MAINNET_API_KEY']:[k.toUpperCase()+'_PRIVATE_KEY']
  check(secrets.every(name=>bindings[name]?.type==='secret_text'&&Object.keys(bindings[name]).every(f=>f==='name'||f==='type')),'SECRET_METADATA_ONLY')
  const allowed=[...Object.keys(expected),...secrets,...(needsDb?['DB']:[]),...(admin?['CYCLES','WITNESS','RECONCILER']:[])]
  check(worker.bindings.every(b=>allowed.includes(b.name)),'UNEXPECTED_SECRET')
  check(worker.obs.invocation===false&&worker.obs.traces===false&&!(worker.tail||worker.logpush),'TELEMETRY_SCOPE')
  const info={namespace,sha256:module.sha256,traffic:100,worker:names[k],version:module.version}
  if(admin){
   const ns=bindings.CYCLES
   check(ns?.type==='durable_object_namespace'&&ns.class_name==='MarketCycle'&&!!ns.namespace_id&&
    (env==='testnet'||ns.namespace_id!==controlId),'STORAGE_ISOLATION')
   for(const role of roles.slice(1)){
    const dest=bindings[role.toUpperCase()]
    check(dest?.type==='service'&&dest.service===names[role]&&dest.environment==='production','WRONG_SERVICE')
   }
   check(worker.schedules.length===1&&worker.schedules[0]===(active?'* * * * *':'*/5 * * * *'),'WRONG_SCHEDULE')
   out[k]={...info,keyless:true,bindingsVerified:true}
  }else{
   const inbound=worker.refs.services.incoming
   check(worker.subdomain.enabled===false&&worker.subdomain.previews_enabled===false&&worker.refs.domains.length===0&&
    !worker.schedules.length&&!worker.refs.services.outgoing.length&&inbound.length===1&&inbound[0].name===k.toUpperCase()&&
    inbound[0].service===names.coordinator&&inbound[0].environment==='production','PRIVATE_SERVICE_REQUIRED')
   out[k]={...info,private:true}
  }
 }
 return out
}
if(require.main===module)try{
 const read=path=>JSON.parse(require('node:fs').readFileSync(path))
 const [settings,hashes]=process.argv.slice(2)
 console.log(JSON.stringify(verify(require('../config.cjs').postRotation,read(settings),read(hashes))))
}catch(e){console.error(reason(e));process.exitCode=1}
module.exports={verify}
