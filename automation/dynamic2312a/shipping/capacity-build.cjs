'use strict'
// Reproducible PUBLIC_READ and two physically separate quota profiles.
// Requires root checkout and vault dependencies, never a Wrangler session.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {buildSync}=require('../../../vault/node_modules/esbuild')
const {integrate}=require('../../infra2312a/build-budget.cjs')
const root=path.resolve(__dirname,'../../..')
const pool=require('./pool-build.cjs')
const files={
 ...pool.pins,
 'automation/live.cjs':'20fa280ec06da50f3343e2f5cc6342efb5d03de8',
 'automation/activation21/margin236.cjs':'b0204e7f5de96cac9ad5788083e0e912dd8074c5',
 'automation/activation21/route237.cjs':'45470e13372949adf367c4f3ca7d12fd8cef3724',
 'worker/margin237.mjs':'973623b2fcb73fa75b333b4de76d8b719a0bfbc3',
 'worker/market234.mjs':'ce69cf7cb674ea9c4c5a56bbf6cb842a57ec8813',
 'automation/v5/hyper235.cjs':'1ec5b9d1c3a2a323d06014370a21e7d314b21b75'
}
function pinned(file){
 const raw=fs.readFileSync(path.join(root,file))
 assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),files[file],file)
 return raw.toString()
}
function part(src,from,to){
 assert.equal(src.split(from).length,2,from)
 assert.equal(src.split(to).length,2,to)
 assert.ok(src.indexOf(from)<src.indexOf(to))
 return src.slice(src.indexOf(from),src.indexOf(to))
}
function projects(){
 const l=pinned('automation/live.cjs'),m=pinned('worker/margin237.mjs'),v=pinned('worker/market234.mjs')
 const d=pinned('automation/activation21/margin236.cjs')
 pinned('automation/activation21/route237.cjs');pinned('automation/v5/hyper235.cjs')
 const route=require('../../activation21/route237.cjs')
 const plans=require('../../v5/runtime234.cjs').plans(),scopes={}
 for(const k of ['mainnet','testnet']){
  const p=plans[k],r=route.scope(k)
  assert.ok(p.network===k&&r.chain===p.chain&&route.eq(r.user,p.roles.account)&&r.source===p.source.chain&&r.plan===p.planHash&&route.eq(r.operator,p.roles.operator))
  scopes[k]={schema:p.schema,chain:p.chain,planHash:p.planHash,network:k,roles:{account:p.roles.account,operator:p.roles.operator},
   source:{chain:p.source.chain,asset:p.source.asset},userCall:route.userCall(r)}
 }
 // Keep the original numeric conversions, registration and event semantics.
 // Exclude private inventory transfers, signing and unrelated administration.
 const pure=[
  "const Route={eq:"+route.eq.toString()+"}",
  "const contexts=['testnet','mainnet']",
  "const stringify=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x)",
  "const external=()=>{throw Error('UNBOUND')}",
  part(l,'async function json(','async function external('),
  part(l,'function fills(','// Single flight in one Durable Object'),
  part(d,'const abs=','function evaluate('),
  part(m,'const hash=','async function info('),
  part(m,'export function events(','// Supplement the immutable').replace('export function','function'),
  part(v,'export async function controls(','// Only allowlisted diagnostics').replace('export async','async')
 ].join('\n')
 return {scopes,pure}
}
const common={starts:8,slots:2}
const info={starts:10,slots:2,unitsPerMinute:1200,critical:688,review:130}
const evm={...common,unitsPerMinute:100,critical:40,review:20}
const shared={PUBLICNODE:common,KINETIQ:common,DRPC:common,KINETIQ_TEST:common,
 HYPER_INFO:info,HYPER_INFO_TEST:info,HYPER_EVM:evm,HYPER_EVM_TEST:evm}
const history={slots:1,starts:2,unitsPerMinute:1200}
const archive={HYPER_INFO:history,HYPER_INFO_TEST:history}
function controllers(){
 const src=fs.readFileSync(require.resolve('../../infra2312a/capacity.mjs'),'utf8')
 const applied=integrate(src)
 assert.ok(applied.includes('originalDecision')&&applied.includes('const family='))
 // A shared worker can never be installed with the dedicated history
 // profile, or vice versa. Provider contracts may lower throughput only.
 const at='  const ns=env.READ_BUDGET'
 assert.equal(applied.split(at).length,2)
 const enforcement=`  if(x.source.startsWith('HYPER_INFO')){
   const k=env.READ_LIMITS[x.source]
   if(k.critical!==688||k.review!==130||k.unitsPerMinute>1200)return Response.json({why:'CONFIG',wait:1000})
  }`
 const live=applied.replace(at,()=>enforcement+'\n'+at)
 // The archive has no R0/R1/R2 ingress at all. It cannot serve any non-
 // history call. Its separate database shares one upstream across chains.
 // Preserve the same durable queue, circuit, deadline and rolling debits.
 const before=applied.indexOf('export const decide='),after=applied.indexOf('export class ReadBudget')
 assert.ok(before>0&&after>before)
 const only=`export function decide(s,x,now,limits){
  if(x.op==='start'&&(x.rank!==3||x.weight!==1||x.candle||![120,520].includes(x.units)||
    !Number.isSafeInteger(x.deadline)||x.deadline<=now||x.deadline>now+125000))
   return {why:'SCOPE',wait:1000}
  if(now<(s.checkedAt??0))return {why:'CLOCK',wait:1000}
  s.checkedAt=now
  const item=[...s.q,...s.busy].find(t=>t.id===x.id&&t.end>now)
  if(x.source&&item&&item.meterOrigin!==x.source)return {why:'SCOPE',wait:1000}
  // Dedicated quota across BOTH networks. Background fills cannot spend
  // the two 520-unit reservations, including while either chain is quiet.
  if(x.op==='start'&&x.units===120){
   const prior=(s.charges||[]).find(c=>c.units===120&&c.time>now-60000)
   if(prior)return {why:'OPEN',wait:Math.max(1,prior.time+60000-now,(s.until||0)-now)}
  }
  const reply=originalDecision(s,x.op==='start'?{...x,rank:2}:x,now,limits)
  for(const t of [...s.q,...s.busy])if(t.id===x.id)t.meterOrigin=x.source
  return reply
 }\n`
 const limits=`  if(!x.source.startsWith('HYPER_INFO'))return Response.json({why:'SCOPE',wait:1000})
  const k=env.READ_LIMITS[x.source]
  if(k.critical!==undefined||k.review!==undefined||k.unitsPerMinute>1200||k.slots!==1||k.starts>2)
    return Response.json({why:'CONFIG',wait:1000})`
 const dedicated=(applied.slice(0,before)+only+applied.slice(after)).replace(at,()=>limits+'\n'+at)
 return {'capacity.mjs':live,'archive-capacity.mjs':dedicated}
}
function compile(){
 const {scopes,pure}=projects()
 const accounts=Object.fromEntries(Object.entries(scopes).map(([k,v])=>[k,v.roles.account]))
 const bundle=(body,name)=>buildSync({stdin:{contents:body,resolveDir:__dirname,sourcefile:name},
  define:{PLANS:JSON.stringify(scopes),ARCHIVE_ACCOUNTS:JSON.stringify(accounts),READS_ONLY_2312A:'true',fetch:'unboundFetch'},
  banner:{js:"const unboundFetch=()=>{throw Error('UNMETERED_READ')}"},
  alias:{ethers:path.resolve(__dirname,'../../readonly-ethers.mjs')},
  bundle:true,platform:'browser',format:'esm',minify:true,target:'es2022',write:false}).outputFiles[0].text
 const source=name=>fs.readFileSync(path.resolve(__dirname,name),'utf8')
 const reader=bundle(source('capacity-reader.mjs')+'\n'+pure+'\n'+pool.compile(pinned,part),'capacity-reader.mjs')
 const gateway=bundle(source('history-archive.mjs'),'history-archive.mjs')
 for(const body of [reader,gateway]){
  const checked=body.replaceAll('/PRIVATE_KEY|MNEMONIC|SEED|SECRET|PASSWORD|TOKEN/i','')
  assert.ok(!/eth_sign|wallet_send|signTransaction|signMessage|\.signTypedData\(|PRIVATE_KEY|spotToPerps|v5_capital236/.test(checked))
 }
 assert.ok(reader.includes('RPC_CAPACITY')&&reader.includes('PUBLIC_WINDOWS')&&reader.includes('ARCHIVE_CAPACITY'))
 const names={'capacity.mjs':{object:{READ_BUDGET:'ReadBudget'},vars:{READ_LIMITS:shared}},
  'archive-capacity.mjs':{object:{READ_BUDGET:'ReadBudget'},vars:{READ_LIMITS:archive},dedicatedOnly:true},
  'history-reader.mjs':{publicBinding:'PUBLIC_READ',object:{PUBLIC_WINDOWS:'PublicWindows'},
   services:['RPC_CAPACITY','LEGACY_READ'],optional:['MAINNET_STATUS','TESTNET_STATUS','RISK_SUMMARY'],
   optionalArchive:['ARCHIVE_EGRESS','ARCHIVE_CAPACITY','ARCHIVE_TRUST']},
  'history-archive.mjs':{services:['ARCHIVE_UPSTREAM'],requiredVars:['ARCHIVE_TRUST'],dedicatedOnly:true}}
 const manifest={scope:'PUBLIC_READ_ONLY',compatibilityDate:'2026-12-26',automatedDeployment:false,
  requiresSeparateNamespaces:true,workers:names,release:Object.fromEntries(Object.entries(scopes).map(([k,p])=>[k,p.planHash])),
  trust:{authority:'P256_SPki_base64',liveQuota:'lower_hex_32',lease:{provider:'P256_SPki_base64',archiveQuota:'lower_hex_32',from:'UTC_ms',until:'UTC_ms'},signature:'ECDSA_SHA256_raw_base64'},
  pins:files}
 return {...controllers(),'history-reader.mjs':reader,'history-archive.mjs':gateway,'capacity.json':JSON.stringify(manifest,null,2)+'\n'}
}
function build(dir){
 const files=compile()
 for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(dir,name),data,{flag:'wx'})
 return Object.keys(files)
}
module.exports={build,compile,controllers,shared,archive,projects}
if(require.main===module)build(process.argv[2])
