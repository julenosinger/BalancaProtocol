'use strict'
// Historical audit only. Reconstruct a *previously observed* call at its exact height.
// An asserted byte-for-byte match precedes eth_call. Never feeds a signer or renewal.
const C=require('../chain.cjs'),P=require('../../vault/positions.cjs')
const {keccak256}=require('../readonly-ethers.mjs')
const {check,reason,postRotation:p}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const {stringify}=require('../cycle.cjs')
function reconstruct(report){
 const w=report.witness,r=report.reconciler
 check(report.stage==='simulated'&&report.maySign===false&&report.writes===0&&report.chain===p.chain&&
  report.hyper===p.hyper&&report.market===p.market&&report.account===p.account&&(!Object.hasOwn(report,'paused')||report.paused===true)&&
  w?.method==='attestPosition'&&w.sequence==='2'&&w.revision==='7'&&w.epoch==='1'&&w.position==='0'&&
  w.free==='0'&&w.openOrders===0&&w.matched===true&&r?.matched===true&&w.fingerprint===r.fingerprint&&
  C.hash(w.infoHash)&&Number.isSafeInteger(w.infoTime)&&w.infoTime>0,'WRONG_ARCHIVE')
 const source={source:'Hyperliquid Info',id:p.hyper,index:profile(p).index,user:p.account,coin:'HYPE',
  time:w.infoTime,position:BigInt(w.position),free:BigInt(w.free),responseHash:w.infoHash}
 const next=BigInt(w.sequence)+1n
 const proof={domain:'Balanca.Position.v1',chain:p.chain,mandate:p.mandate,market:p.market,next,
  epoch:BigInt(w.epoch),source,free:source.free}
 const data=C.h.encodeFunctionData(w.method,[[p.account,p.market,next,source.position,source.free,BigInt(Math.floor(source.time/1000)),P.digest(proof)]])
 check(keccak256(data)===w.hash&&data.slice(0,10)===w.selector,'CALLDATA_MISMATCH')
 return {data,to:p.mandate,from:p.witness,value:'0x0'}
}
async function audit(report,io){
 const tx=reconstruct(report),w=report.witness,b=w.simulationBlock
 const started=Date.now(),call=io.call
 const [id,final]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',['finalized',false])])
 check(C.quantity(id)===BigInt(p.chain)&&C.quantity(final.number)>=C.quantity(b.number),'UNFINALIZED')
 const seen=new Map()
 for(const entry of [w,report.reconciler]){
  check(C.quantity(entry.block.number)<=C.quantity(b.number),'BACKWARDS_BLOCK')
  if(!seen.has(entry.block.hash))seen.set(entry.block.hash,await C.readAt(call,entry.block,p))
  const g=seen.get(entry.block.hash)
  check(g.paused===true&&g.block.number===entry.block.number&&entry.fingerprint===C.fingerprint(g)&&
   String(g.gas[entry.role])===entry.balance,'STATE_MISMATCH')
 }
 await C.canonical(call,b)
 const [result,nonce]=await Promise.all([call('eth_call',[tx,b.number]),call('eth_getTransactionCount',[p.witness,b.number])])
 check(result==='0x'&&C.quantity(nonce)===BigInt(w.nonce),'REPLAY_MISMATCH')
 await Promise.all([C.canonical(call,b),C.canonical(call,final)])
 return {historical:true,writes:0,maySign:false,source:'Elysium public RPC',block:b,calldataHash:w.hash,
  final:final.number,finalHash:final.hash,nonce:w.nonce,infoTime:w.infoTime,elapsedMs:Date.now()-started,
  rpcReturn:result,matched:true,gateAtCollection:report.blocked||null}
}
if(require.main===module)(async()=>{
 const files=process.argv.slice(2)
 if(!files.length)files.push(__dirname+'/../evidence/phase17-drills.json')
 const reports=files.flatMap(file=>JSON.parse(require('node:fs').readFileSync(file)))
 for(const entry of reports){
  const data=entry.rows?.find(r=>r.key==='testnet')?.rehearsal?.data||entry.data||entry
  try{console.log(stringify(await audit(data,C.clients(AbortSignal.timeout(86000)))))}
  catch(e){console.log(stringify({block:data?.block?.number,error:reason(e),maySign:false,writes:0}));process.exitCode=1}
  if(process.exitCode)break
  await new Promise(resolve=>setTimeout(resolve,1500))
 }
})()
module.exports={audit,reconstruct}
