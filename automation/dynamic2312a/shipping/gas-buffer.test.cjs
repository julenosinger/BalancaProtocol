'use strict'
// Standalone process. Authenticate workerd before loading Miniflare.
const {test}=require('node:test'),a=require('node:assert/strict')
test('gas preflight shares only a fresh two-source header, never an order or a refusal',async()=>{
 const {buffer}=require('./fee-buffer.cjs')
 let now=1700000000000,reads=0,live=true,retry=false,block=11n
 const set={async gasHeader(){
  ++reads
  if(retry)return {error:'RPC_THROTTLED',retryMs:3700}
  return {scope:'GAS_ONLY_02',chain:99901,executable:false,maySign:false,
   writes:0,certified:0,deploymentAllowed:false,value:{at:now,chain:99901,block,
    hash:'0x'+'1'.repeat(64),maxFee:3n,sources:['PUBLICNODE','DRPC']}}
 }}
 const b=buffer(set,async()=>a.ok(live),()=>now,3n)
 const [timer,h]=await Promise.all([b.prepare(),b.read(),b.read()])
 a.equal(timer,10000);a.equal(reads,1);a.ok(Object.isFrozen(h.sources))
 now+=9999;a.equal(await b.read(),h)
 now++;retry=true
 a.equal(await b.prepare(),3700);a.equal(reads,2)
 retry=false;now+=3699;await a.rejects(b.read(),/RPC_THROTTLED/);a.equal(reads,2)
 now++;block=10n;await a.rejects(b.read(),/STATE_CHANGED/)
 now+=1000;block=12n;a.equal((await b.read()).block,block)
 live=false;a.equal(await b.prepare(),0)
 live=true;await a.rejects(b.read(),/Session changed/);a.equal(reads,4)
})

function gasFixture(at,hash='0x'+'1'.repeat(64)){
 const head={hash,number:'0x64',timestamp:'0x'+Math.floor(at/1000).toString(16),
  parentHash:'0x'+'2'.repeat(64),baseFeePerGas:'0x10'}
 return {eth_chainId:'0x1863d',eth_getBlockByNumber:head,eth_gasPrice:'0x15',
  eth_feeHistory:{oldestBlock:'0x60',baseFeePerGas:[...Array(5).fill('0x10'),'0x14'],
   reward:['0x8','0x1','0x2','0x4','0x3'].map(x=>[x])}}
}
test('paired gas preserves startup cost and refuses stale or inconsistent anchors',async()=>{
 const {pairedGas}=require('./paired-gas.cjs')
 const at=1700000000000,clock=()=>at
 const data=[gasFixture(at),gasFixture(at)]
 const rows=data.map((v,i)=>({origin:['PUBLICNODE','DRPC'][i],rpc:{async send(method){return v[method]}}}))
 const h=await pairedGas(rows,clock)
 a.equal(h.maxFee,23n)
 a.deepEqual(h,await require('../startup.cjs').observeFees(rows,clock))
 await a.rejects(pairedGas(rows,()=>at+15000),/stale/)
 data[1].eth_getBlockByNumber.parentHash='0x'+'3'.repeat(64)
 await a.rejects(pairedGas(rows,clock),/reorg/)
})

if(process.env.GITHUB_ACTIONS==='true'&&process.env.LAB)test('gas preparation crosses Window02, Meter02 and the SQLite authority with no network',{timeout:100000},async()=>{
 const fs=require('node:fs'),path=require('node:path')
 const lab=process.env.LAB,tmp=fs.mkdtempSync(path.join(lab,'gas-mainnet-'))
 require('../audit/compat.cjs').configure(lab,tmp,true)
 const sdk=require('miniflare')
 const {workers}=await require('./mainnet-budget.cjs').sandbox(path.join(tmp,'readers'))
 const fixture=gasFixture(Date.now()-1000),calls=new Map()
 workers.find(w=>w.name==='reader02').outboundService=async req=>{
  const body=await req.json(),key=new URL(req.url).hostname
  const methods=calls.get(key)||[]
  calls.set(key,methods)
  function reply({method,params,id}){
   methods.push(method)
   if(method==='eth_feeHistory')a.deepEqual(params,['0x5','0x64',[50]])
   return {id,jsonrpc:'2.0',result:fixture[method]}
  }
  return new sdk.Response(JSON.stringify(Array.isArray(body)?body.map(reply):reply(body)),{headers:{'content-type':'application/json'}})
 }
 const probe=`export default {async fetch(req,env){
  const h=await env.SET.gasHeader()
  return Response.json({status:h.error||h.scope,ok:h.value?.maxFee===23n&&h.value.block===100n&&
    h.writes===0&&!h.maySign&&!h.executable&&!h.deploymentAllowed})
 }}`
 workers.push({name:'warm',compatibilityDate:'2026-12-26',modules:[{type:'ESModule',path:'warm.mjs',contents:probe}],
  serviceBindings:{SET:{name:'readset',entrypoint:'ReaderSet2312A'}},outboundService:()=>new sdk.Response(null,{status:403})})
 const mf=new sdk.Miniflare({workers,host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:path.join(tmp,'db')})
 try{
  const client=await mf.getWorker('warm')
  const data=await (await client.fetch('https://local.invalid/')).json()
  a.deepEqual(data,{status:'GAS_ONLY_02',ok:true})
  a.deepEqual([...calls.keys()].sort(),['elysium-rpc.publicnode.com','elysium.drpc.org'])
  for(const row of calls.values())a.deepEqual(row,['eth_chainId','eth_getBlockByNumber','eth_gasPrice','eth_feeHistory','eth_getBlockByNumber'])
  console.log('MAINNET_GAS_02 origins=2 metered_methods=10 external=0 issued=0')
 }finally{await mf.dispose()}
})
