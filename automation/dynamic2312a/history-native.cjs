'use strict'
// Public read-only runner. All three physical requests use ONE SQLite meter
// across both networks. A second meter has no outbound transport. It is used
// only to verify that the dual critical envelope cannot be spent on history.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {integrate}=require('../infra2312a/build-budget.cjs')
const {configure}=require('./audit/compat.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))

async function pressure(capacity){
 const call=async x=>{
  const r=await capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
  a.equal(r.status,200)
  return r.json()
 }
 const task=(units,rank,i=0)=>({op:'start',id:crypto.randomUUID(),source:i%2?'HYPER_INFO_TEST':'HYPER_INFO',
  rank,units,weight:1,candle:units===21})
 const weights=[0,0]
 async function use(units,rank,i){
  const x=task(units,rank,i)
  a.equal((await call(x)).admit,true)
  a.equal((await call({...x,op:'release'})).closed,true)
  weights[rank]+=units
  await wait(115)
 }
 for(let i=0;i<8;i++){
  a.equal((await call(task(520,3,i))).why,'NO_HEADROOM')
  for(const u of [2,2,20,20,21,21])await use(u,0,i)
 }
 for(const u of [20,20,20,20,20,20,2,2,2,2,2])await use(u,1,0)
 a.deepEqual(weights,[688,130])
}

async function main(){
 const {historyReader}=await import('./history.mjs')
 const plans=require('../v5/runtime234.cjs').plans()
 const root=fs.realpathSync(process.argv[2]),db=path.join(root,'history-db')
 a.ok(!fs.existsSync(db))
 configure(root,fs.mkdtempSync(path.join(root,'history-')),true)
 const {Miniflare,Response}=require('miniflare')
 const code=integrate(fs.readFileSync(require.resolve('../infra2312a/capacity.mjs'),'utf8'))
 const worker=(name,critical)=>{
  const limits={critical,review:130,starts:10,slots:2,unitsPerMinute:1200}
  return {name,compatibilityDate:'2026-12-26',
   bindings:{READ_LIMITS:{HYPER_INFO:limits,HYPER_INFO_TEST:{...limits}}},
   modules:[{type:'ESModule',path:name+'.mjs',contents:code}],
   outboundService:()=>new Response(null,{status:403}),
   durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}
 }
 // The 472 profile is exclusively for a history-only runner with zero other
 // outbound Info calls. Never copy that profile to the dual proof worker.
 const mf=new Miniflare({host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  durableObjectsPersist:db,workers:[worker('proofsim',688),worker('publichistory',472)]})
 try{
  const physical=await mf.getWorker('publichistory')
  const simulation=await mf.getWorker('proofsim')
  const run=async(network,type,units,delayed)=>{
   const user=plans[network].roles.account
   a.equal(plans[network].chain,network==='mainnet'?99901:99801)
   let active=null,ack=0,sent=0,reserved=0,ticket=null
   const capacity={async fetch(u,o){
    const x=JSON.parse(o.body)
    const r=await physical.fetch(u,o)
    const y=await r.clone().json()
    a.equal(x.source,network==='mainnet'?'HYPER_INFO':'HYPER_INFO_TEST')
    if(x.op==='start'){
     ticket??=x.id
     a.equal(ticket,x.id)
     a.equal(x.rank,3)
     a.equal(x.units,units)
     if(y.why==='RESERVED')reserved++
     if(y.admit===true){a.equal(active,null);active=x.id}
    }else{
     a.equal(x.op,'release')
     a.equal(x.id,active)
     a.equal(y.closed,true)
     active=null
     ack++
    }
    return r
   }}
   const send=async(u,o)=>{
    a.ok(active&&active===ticket&&++sent===1)
    return fetch(u,o)
   }
   const read=historyReader({network,user,shared:{capacity,send}})
   const endTime=Date.now()-60000,deadline=Date.now()+80000
   const r=await read({type,startTime:endTime-86400000,endTime,signal:AbortSignal.timeout(80000),deadline})
   a.equal(r.status,200)
   a.ok(Array.isArray(await r.json()))
   a.deepEqual([active,ack,sent,reserved>0],[null,1,1,delayed])
   console.log(units===120?'HISTORY_SHARED':'HISTORY '+network+' '+type,'UNITS='+units,'ACK=1 SENT=1 HTTP=200')
  }
  const [physicalResult,simulationResult]=await Promise.allSettled([(async()=>{
   await run('mainnet','userFunding',520,false)
   await run('testnet','userNonFundingLedgerUpdates',520,true)
   await run('mainnet','userFillsByTime',120,true)
  })(),pressure(simulation)])
  if(physicalResult.status==='rejected')throw physicalResult.reason
  if(simulationResult.status==='rejected')throw simulationResult.reason
 }finally{await mf.dispose()}
 a.ok(fs.readdirSync(db,{recursive:true}).some(f=>f.endsWith('.sqlite')&&
   fs.readFileSync(path.join(db,f)).subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'))
 console.log('HISTORY_SQLITE CRITICAL=688 REVIEW=130 DEFERRED=1 RECOVERED=1 PUBLIC_ONLY=1 CERTIFIED=0')
}
if(require.main===module)main().catch(e=>{
 const kind=/^HISTORY_[A-Z_]+$/.test(e.message)?e.message:e.name==='AssertionError'?'ASSERTION':'RUNTIME'
 console.log('HISTORY_STOP',kind)
 process.exitCode=1
})
