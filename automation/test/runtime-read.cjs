'use strict'
// Opt-in real reads from local workerd with ephemeral D1, same three release bundles.
const {Miniflare,Response}=require('miniflare')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {vars}=require('../config.cjs')
const dir=path.resolve(process.argv[2])
assert.equal(process.argv[3],'--read-testnet')
const methods=new Set('eth_call eth_getBlockByNumber eth_chainId eth_getTransactionReceipt eth_getTransactionByHash eth_estimateGas eth_gasPrice eth_getTransactionCount eth_getBalance eth_getCode'.split(' '))
const hosts=['https://testnet-rpc.elysium.kinetiq.xyz/','https://rpc.hyperliquid-testnet.xyz/evm','https://api.hyperliquid-testnet.xyz/info']
const requests={}
const worker=name=>({name,modules:true,modulesRoot:dir,scriptPath:path.join(dir,name+'.mjs'),compatibilityDate:'2026-07-30',
 bindings:vars,outboundService:async req=>{
  const body=await req.text()
  assert(req.method==='POST'&&hosts.includes(req.url))
  for(const q of [].concat(JSON.parse(body))){
   if(req.url===hosts[2])assert(['clearinghouseState','openOrders'].includes(q.type))
   else assert(methods.has(q.method))
  }
  requests[name]=(requests[name]||0)+1
  const r=await fetch(req.url,{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(9500)})
  return new Response(await r.arrayBuffer(),{status:r.status,headers:{'Content-Type':'application/json','Retry-After':r.headers.get('retry-after')||''}})
 }})
const mf=new Miniflare({workers:[
 {...worker('coordinator'),durableObjects:{CYCLES:{className:'MarketCycle',useSQLite:true}},
 d1Databases:{DB:'local-read-only'},serviceBindings:{WITNESS:'witness',RECONCILER:'reconciler'}},
 worker('witness'),worker('reconciler')]})
async function main(){
 const db=await mf.getD1Database('DB','coordinator')
 for(const sql of fs.readFileSync(__dirname+'/../schema.sql','utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
 const app=await mf.getWorker('coordinator')
 await app.scheduled({cron:'*/5 * * * *'})
 const r=await app.fetch('http://local/status'),s=await r.json()
 console.log(JSON.stringify({requests,localStatus:s}))
 assert.equal(s.cycles.length,1);assert.equal(s.receipts.length,2);assert.equal(s.enabled,false)
 assert.equal(s.signing,false);assert(!s.auditPending)
 assert(['SIMULATED','OBSERVED'].includes(s.cycles[0].status))
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose())
