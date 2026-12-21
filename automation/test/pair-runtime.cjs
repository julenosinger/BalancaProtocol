'use strict'
// Real local V4, signatures, nonces, EVM, D1 and DO. Exchange, RPC routing and finality timing are laboratory fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {Miniflare,Response}=require('miniflare'),E=require('../../vault/node_modules/ethers')
const {vars}=require('../config.cjs'),{address,codeHash}=require('../group.cjs')
const {build}=require('../controlled/build-pair.cjs'),{seal}=require('../controlled/seal.cjs')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function lab({provider,verified,p,witness,reconciler,finalize,dir}){
 const rpc=(m,a=[])=>provider.send(m,a)
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18676')
 assert.match(await rpc('web3_clientVersion'),/anvil/i)
 assert.equal(p.chain,99901)
 const code=JSON.parse(fs.readFileSync(process.argv[4])).code
 assert.equal(E.keccak256(code),codeHash)
 await rpc('anvil_setCode',[address,code])
 await rpc('evm_setIntervalMining',[1])
 const rot=await rpc('eth_getBlockByNumber',[verified.block,false])
 const grant=seal(verified,p,rot.hash,Math.floor(Date.now()/1000)+295,2,
  {witness:5000000000000000n,reconciler:5000000000000000n},10000000000n)
 const out=path.join(dir,'dist')
 const artifact=await build(out,p,grant,grant.id)
 const names=['coordinator','witness','reconciler']
 const counts={witness:0,reconciler:0}
 const included=new Map(),receipts=new Map()
 const params={...vars,ENVIRONMENT:'elysium-mainnet-once',CHAIN_ID:String(p.chain),AMM_ADDRESS:p.amm,
  HEDGE_MANDATE_ADDRESS:p.mandate,MARKET_ID:p.market,DEDICATED_ACCOUNT:p.account,
  AUTOMATION_ENABLED:'true',DRY_RUN:'false',MAX_DAILY_WRITES:'1'}
 const headers={'Content-Type':'application/json'}
 const respond=x=>new Response(JSON.stringify(x),{headers})
 const workers=names.map(name=>({
  name,modules:true,modulesRoot:out,scriptPath:path.join(out,name+'.mjs'),compatibilityDate:'2026-07-30',
  d1Databases:{DB:'lab-pair'},bindings:{...params,...(name==='coordinator'?{ALCHEMY_MAINNET_API_KEY:'lab'}:
   {[name.toUpperCase()+'_PRIVATE_KEY']:name==='witness'?witness.privateKey:reconciler.privateKey})},
  ...(name==='coordinator'?{durableObjects:{CYCLES:{className:'MarketCycle',useSQLite:true}},
   serviceBindings:{WITNESS:'witness',RECONCILER:'reconciler'}}:{}),
  outboundService:async req=>{
   const body=await req.json(),url=new URL(req.url)
   if(url.pathname==='/info'){
    if(body.type==='metaAndAssetCtxs'){
     const universe=Array.from({length:160},(_,i)=>({name:i===159?'HYPE':'fixture'+i,szDecimals:2}))
     return respond([{universe},universe.map(()=>({funding:'0',markPx:'109',oraclePx:'109'}))])
    }
    assert.equal(body.user,p.account)
    if(body.type==='openOrders')return respond([])
    assert.equal(body.type,'clearinghouseState')
    return respond({assetPositions:[],time:Date.now()-1200,marginSummary:{totalMarginUsed:'0',accountValue:'0'}})
   }
   const hyper=url.hostname.startsWith('hyperliquid-')||url.hostname==='rpc.hyperliquid.xyz'
   async function one({id,method,params:args}){
    let result
    if(hyper&&method==='eth_chainId')result='0x3e7'
    else if(hyper&&method==='eth_call'){
     const slot=Number(BigInt(args[0].to)),encode=(types,values)=>E.AbiCoder.defaultAbiCoder().encode(types,values)
     if(slot===0x80a)result=encode(['tuple(string,uint32,uint8,uint8,bool)'],[['HYPE',159,2,5,false]])
     else if(slot===0x800)result=encode(['int64','uint64','int64','uint32','bool'],[0,0,0,0,false])
     else if(slot===0x80f)result=encode(['int64','uint64','uint64','int64'],[0,0,0,0])
     else{assert([0x806,0x807].includes(slot));result=encode(['uint64'],[1090000])}
    }else{
     if(method==='eth_sendRawTransaction'){
      assert(name!=='coordinator'&&!hyper)
      const t=E.Transaction.from(args[0])
      assert.equal(t.from,p[name]);assert.equal(t.to,p.mandate);assert.equal(t.value,0n)
      counts[name]++
     }else assert(/^eth_(call|getBlockByNumber|getTransactionReceipt|getTransactionByHash|chainId|getBalance|getCode|getTransactionCount|gasPrice|estimateGas)$/.test(method))
     result=await rpc(method,args)
     if(method==='eth_sendRawTransaction')included.set(name,{hash:result,at:Date.now()})
    }
    return {jsonrpc:'2.0',id,result}
   }
   const result=await Promise.all([].concat(body).map(one))
   if(name==='witness'&&body.method==='eth_sendRawTransaction')return new Response(null,{status:503})
   return respond(Array.isArray(body)?result:result[0])
  }
 }))
 const mf=new Miniflare({workers,verbose:false})
 try{
  const db=await mf.getD1Database('DB','coordinator')
  for(const name of ['../schema.sql','../controlled/pair.sql']){
   const script=fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^--.*$/gm,'')
   for(const sql of script.split(';'))if(sql.trim())await db.prepare(sql).run()
  }
  await db.prepare('UPDATE controls SET market=?').bind(p.market).run()
  for(const [slot,details]of [[1,{breaker:'CLOSED'}],[-1,{evidence:{witness:{matched:true},reconciler:{matched:true},sequence:'2',paused:true}}]]){
   await db.prepare("INSERT INTO cycles (market,slot,finished,status,details) VALUES(?,?,?,'SIMULATED',?)")
    .bind(p.market,slot,Date.now(),JSON.stringify(details)).run()
  }
  const app=await mf.getWorker('coordinator'),tick=()=>app.scheduled({cron:'*/5 * * * *'})
  for(const name of names.slice(1)){
   const service=await mf.getWorker(name)
   assert.equal((await service.fetch('http://local/sign',{method:'POST'})).status,404)
   assert.equal((await service.perform({data:'0x'})).state,'BLOCKED')
  }
  await tick()
  assert.equal((await db.prepare('SELECT count(*) AS n FROM pair_attempts').first()).n,0)
  const namespace=require('../networks.cjs').profile(p).namespace
  // These are local module digests and local binding assertions only.
  const remote=Object.fromEntries(names.map(k=>[k,{namespace,traffic:100,
   sha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(out,k+'.mjs'))).digest('hex'),
   ...(k==='coordinator'?{keyless:true,bindingsVerified:true}:{private:true})}]))
  const review={grant,issuedAt:grant.expires-295,deadline:grant.expires,blocked:null,screen:true}
  const approval={deadline:grant.expires,id:grant.id,chain:p.chain,onePair:true,renewal:false,resend:false,value:'0'}
  const {arm}=require('../controlled/authorize.cjs')
  await arm(db,review,p,approval,artifact,remote)
  await assert.rejects(arm(db,review,p,approval,artifact,remote),/ARM_DENIED/)
  const start=Date.now()
  let last
  for(let i=0;i<120;i++){
   if(i===0)await Promise.all([tick(),tick()])
   const rows=(await db.prepare('SELECT details FROM pair_audit ORDER BY at_ms DESC LIMIT 1').all()).results
   const row=rows[0]&&JSON.parse(rows[0].details)
   if(row&&row.state!==last){console.log('stage',row.state,row.reason||row.role,Date.now()-start);last=row.state}
   if(last==='PAIR_FINALIZED'||last==='BLOCKED')break
   // Advance Anvil finality once per included transaction, never once per poll.
   // Repeated blank batches retain thousands of useless intermediate states.
   for(const [role,{hash,at}] of included){
    if(receipts.has(role))continue
    const receipt=await rpc('eth_getTransactionReceipt',[hash])
    if(!receipt)continue
    assert.equal(receipt.status,'0x1')
    await finalize()
    const block=await rpc('eth_getBlockByNumber',['finalized',false])
    assert(Number(block.number)>=Number(receipt.blockNumber))
    receipts.set(role,{hash,submittedMs:at-start,block:receipt.blockNumber,blockHash:receipt.blockHash,
     finalizedAtHeight:block.number,gasUsed:Number(receipt.gasUsed)})
   }
   await sleep(2000)
  }
  assert.equal(last,'PAIR_FINALIZED')
  await tick()
  assert.deepEqual(counts,{witness:1,reconciler:1})
  assert.equal(receipts.size,2)
  const state=await (await app.fetch('http://local/status')).json()
  assert.equal(state.enabled,false);assert.equal(state.attempts.length,2)
  assert(state.attempts.every(x=>x.state==='FINALIZED'&&x.tx===receipts.get(x.role).hash))
  const result=await require('../chain.cjs').snapshot(rpc,p)
  assert(result.paused&&result.marginDeficit&&result.riskBreach&&result.sequence===3n&&result.position===0n)
  console.log(JSON.stringify({lab:true,elapsedMs:Date.now()-start,attempts:state.attempts,receipts:Object.fromEntries(receipts),sequence:'3',riskBreach:true,paused:true}))
  console.log('PASS workerd, D1, DO alarms, two private services, one lost response, two local receipts')
 }finally{await mf.dispose()}
}
module.exports={lab}
