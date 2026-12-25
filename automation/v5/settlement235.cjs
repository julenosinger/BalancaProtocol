'use strict'
// Recovery has no wallet or order transport. Resolve a journaled IOC on the
// pinned network and compare native exchange ids, not the last observed delta.
const {check,hash}=require('./finality.cjs')
const {parseUnits}=require('../readonly-ethers.mjs')
const {profiles}=require('../networks.cjs')
const amount=s=>{
 check(typeof s==='string'&&/^(0|[1-9][0-9]{0,19})(\.[0-9]{1,18})?$/.test(s),'FILL_PRECISION')
 return parseUnits(s,18)
}
function match(p,source,id,entry,stamp){
 const {order:o,status,statusTimestamp}=entry||{}
 check(hash(id)&&Number.isSafeInteger(stamp)&&stamp>0&&o?.cloid===id.slice(0,34)&&
  o.coin==='HYPE'&&['A','B'].includes(o.side)&&o.tif==='Ioc'&&Number.isSafeInteger(o.oid)&&o.oid>0&&
  Number.isSafeInteger(o.timestamp)&&o.timestamp>=stamp&&Number.isSafeInteger(statusTimestamp)&&
  statusTimestamp>=o.timestamp,'WRONG_IOC')
 check(['filled','canceled','iocCancelRejected'].includes(status),'NOT_TERMINAL')
 const max=amount(o.origSz),rest=amount(o.sz),price=amount(o.limitPx)
 check(max>0n&&price>0n&&rest<=max&&Array.isArray(source)&&source.length<500,'INCOMPLETE_FILLS')
 const seen=new Set(),fills=[]
 let units=0n
 for(const f of source){
  check(Number.isSafeInteger(f.oid),'UNKNOWN_ORDER')
  if(f.oid!==o.oid)continue
  const n=amount(f.sz),px=amount(f.px)
  check(Number.isSafeInteger(f.tid)&&f.tid>0&&!seen.has(f.tid)&&f.side===o.side&&f.coin===o.coin&&
   (!f.cloid||f.cloid===o.cloid)&&Number.isSafeInteger(f.time)&&f.time>=o.timestamp&&f.time<=statusTimestamp&&
   n>0n&&n%10n**16n===0n&&px>0n&&(o.side==='B'?px<=price:px>=price),'FILL_MISMATCH')
  seen.add(f.tid)
  units+=n
  fills.push({tradeId:String(f.tid),cloid:o.cloid,account:p.roles.account,chain:p.source.chain,asset:p.source.asset,
   size:String(o.side==='B'?n:-n),price:String(px),time:f.time})
 }
 check(units+rest===max&&(status!=='filled'||units===max)&&(status!=='iocCancelRejected'||!units),'INCOMPLETE_FILLS')
 return {confirmed:true,id,fills,asOf:statusTimestamp}
}
function observer(p,request=fetch,now=Date.now){
 const source=profiles[p.network]
 check(source?.network.chain===p.chain&&source.hyper.chain===p.source.chain&&source.index===p.source.asset,'WRONG_CHAIN')
 const post=async payload=>{
  const r=await request(source.network.infoURL,{method:'POST',headers:{'content-type':'application/json'},credentials:'omit',
   redirect:'manual',signal:AbortSignal.timeout(6000),body:JSON.stringify({...payload,user:p.roles.account})})
  check(r.ok&&!r.redirected,'HYPER_RPC_UNAVAILABLE')
  const raw=await r.text()
  check(raw.length<=1048576,'INCOMPLETE_FILLS')
  return JSON.parse(raw)
 }
 return {async lookupIOC(chain,account,cloid,proof){
  check(chain===p.source.chain&&account===p.roles.account&&hash(proof?.id)&&cloid===proof.id.slice(0,34),'WRONG_IOC')
  const {status,order}=await post({type:'orderStatus',oid:cloid})
  check(status==='order'&&order?.order?.cloid===cloid&&Number.isSafeInteger(order.statusTimestamp)&&
   order.statusTimestamp<=now()&&order.statusTimestamp>=proof.stamp,'UNCONFIRMED_IOC')
  const rows=await post({type:'userFillsByTime',startTime:proof.stamp,endTime:order.statusTimestamp,aggregateByTime:false})
  return match(p,rows,proof.id,order,proof.stamp)
 }}
}
module.exports={observer,match}
