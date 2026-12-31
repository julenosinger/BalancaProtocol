'use strict'
// Compile an installable set of internal read services. Never patch sealed
// handlers or discover a live binding. GitHub runners execute the same code
// as the release builder, with fetch provided only by each worker's meter.
const fs=require('node:fs'),path=require('node:path')
const {build:bundle}=require('../../../vault/node_modules/esbuild')
const {sha,check}=require('../audit/seal.cjs')
const {compile,route}=require('../private-readers.cjs')
const {seed,archive,verifyArchive,compile02}=require('./readers-price.cjs')
const plans=require('../../v5/runtime234.cjs').plans()
const timing={compatibility_date:'2026-12-26',compatibility_flags:['nodejs_als']}
const digits=id=>String(id).padStart(2,'0')
function layout(){
 return Array.from({length:14},(_,i)=>{
  const {id,network,role,chain,lane}=route(i),plan=plans[network]
  check(chain===plan.chain,'NETWORK')
  const account=id===4?require('../../controlled/post-config.cjs').pins.account:plan.roles.account
  return {id,network,chain,role,lane,binding:'READER_'+digits(id),
    entrypoint:id>=7?'Observation2312A':'Review2312A',method:id>=7?'observe':'inspect',
    file:digits(id)+'.mjs',account,marketId:plan.genesis.marketId}
 })
}
async function router(items){
 const code=[
 "import {WorkerEntrypoint} from 'cloudflare:workers'",
 "import {readerSet} from './readers-route.cjs'",
 'export const ReaderSet2312A=readerSet(WorkerEntrypoint,'+JSON.stringify(items)+')',
 'export default {fetch(){return new Response(null,{status:404})}}'
 ].join('\n')
 const out=await bundle({stdin:{contents:code,resolveDir:__dirname},platform:'browser',format:'esm',
  external:['cloudflare:workers'],target:'es2022',bundle:true,minify:true,write:false})
 return out.outputFiles[0].text
}
async function indexLane(item,base){
 const code=fs.readFileSync(path.join(__dirname,'readers-index.mjs'),'utf8')
 const pick={name:'public-risk',setup(b){
  b.onResolve({filter:/^sealed-reader$/},()=>({path:'base',namespace:'reviewed'}))
  b.onLoad({filter:/.*/,namespace:'reviewed'},()=>({contents:base,loader:'js',resolveDir:__dirname}))
  b.onResolve({filter:/^\.\.\/\.\.\/vault\/node_modules\/ethers$/},()=>({path:'safe',namespace:'financial-abi'}))
  b.onLoad({filter:/.*/,namespace:'financial-abi'},()=>({
   contents:"export {AbiCoder,keccak256,id} from '../../../vault/node_modules/ethers/lib.esm/index.js'",
   resolveDir:__dirname,loader:'js'}))
 }}
 const out=await bundle({stdin:{contents:code,resolveDir:__dirname},platform:'browser',format:'esm',
  external:['cloudflare:workers','node:async_hooks'],target:'es2022',bundle:true,minify:true,write:false,plugins:[pick],
  define:{INDEX_ROLE:JSON.stringify(item.role),INDEX_ACCOUNT:JSON.stringify(item.account),READS_ONLY_2312A:'true'}})
 return out.outputFiles[0].text
}
function scan(module,name){
 const compact=module.replaceAll('/PRIVATE_KEY|MNEMONIC|SEED|SECRET|PASSWORD|TOKEN/i','')
 check(module.includes(name)&&!/(eth_sign|wallet_send|signTransaction|signMessage|\.signTypedData\(|PRIVATE_KEY|PILOT_GRANT|AUTHORIZED_2312A)/.test(compact),'READER_CAPABILITY')
}
async function build(out,records=seed()){
 const items=layout(),raw=archive(records)
 const testnet=require('./readers-denial.cjs').compiler()
 const state=require('./readers-state.cjs').compiler()
 check(typeof out==='string'&&out.length&&!fs.existsSync(out),'OUTPUT')
 const files=new Map([['archive02.json',raw]])
 for(const item of items){
  const base=item.id===2?await compile02(records):[3,6].includes(item.id)?await state(item.id-1):item.id>=7&&item.chain===99801?
   await testnet(item.network,item.role):await compile(item.id-1)
  const code=item.id>=7&&item.chain===99801?await indexLane(item,base):base
  scan(code,item.entrypoint)
  check(code.includes('RPC_CAPACITY'),'CAPACITY')
  files.set(item.file,code)
 }
 check(new Set([...files.values()].map(x=>sha(x))).size===files.size,'DUPLICATE_MODULE')
 const app=await router(items)
 scan(app,'ReaderSet2312A')
 files.set('router.mjs',app)
 const manifest={format:'PROMMX_2312A_READ_SERVICES_V1',deploymentAllowed:false,certified:0,
  privateModules:0,writes:0,publicRoutes:[],...timing,
  controller:{binding:'RPC_CAPACITY',mandatory:true,sharedBy:14},
  router:{file:'router.mjs',entrypoint:'ReaderSet2312A',bindings:items.map(x=>x.binding)},
  archive:{file:'archive02.json',count:records.length,sha256:sha(raw),scope:'HISTORICAL_FEE_RECONCILIATION_ONLY'},
  readers:items.map(({account,marketId,...p})=>p),
  sha256:Object.fromEntries([...files].map(([file,data])=>[file,sha(data)]))}
 const content=JSON.stringify(manifest,null,2)+'\n'
 files.set('manifest.json',content)
 const dir=path.resolve(out)
 fs.mkdirSync(dir,{mode:0o700})
 for(const [name,data] of files){
  const dest=path.join(dir,name)
  fs.writeFileSync(dest,data,{flag:'wx',mode:0o600})
  check(fs.readFileSync(dest,'utf8')===data,'WRITE')
 }
 console.log('READERS_2312A BUILD=14 R0_ROLES=8 ARCHIVE='+records.length+' ARCHIVE_SHA256='+sha(raw)+
   ' MANIFEST_SHA256='+sha(content)+' PRIVATE=0 CERTIFIED=0')
 return manifest
}
module.exports={layout,router,build,scan}
if(require.main===module)(async()=>{
 check([3,5].includes(process.argv.length),'ARGS')
 const [out,filename,pin]=process.argv.slice(2)
 let rows
 if(filename){
  const stat=fs.lstatSync(filename)
  check(stat.isFile()&&stat.size<=65536&&!stat.isSymbolicLink(),'INPUT')
  rows=verifyArchive(fs.readFileSync(filename,'utf8'),pin)
 }
 await build(out,rows)
})().catch(e=>{
 console.error('READERS_2312A STOP '+(/^[A-Z0-9_]{1,40}$/.test(e.message)?e.message:'BUILD'))
 process.exitCode=1
})
