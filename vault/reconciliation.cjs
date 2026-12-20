// A previous verified deployment supplies only immutable identity, never authority.
const {getAddress,keccak256,ZeroHash,ZeroAddress}=require('ethers')
const P=require('./positions.cjs')
const check=(ok,message)=>{if(!ok)throw Error(message)}
const security=(ok,message)=>{if(!ok)throw Object.assign(Error('Security mismatch · '+message),{security:true})}
async function read(contract,call,tag,name){
 const {address:to,iface}=contract
 const result=await call('eth_call',[{to,data:iface.encodeFunctionData(name)},tag])
 const row=iface.decodeFunctionResult(name,result)
 return name==='first'?row:row[0]
}
async function canonical(call,block){
 const header=await call('eth_getBlockByNumber',[block.tag,false])
 check(header?.hash,'Block unavailable')
 security(header.number===block.tag&&header.hash===block.hash,'block changed')
}
async function context(registry,verified,signal,id){
 const {c,contracts,pin}=verified,a=contracts.BalancaAMM,h=contracts.HedgeMandate
 check(h&&verified.identity,'Verify the complete V4 market first')
 const call=registry.rpc(c,signal,undefined,'position')
 const block=await registry.block(c,call)
 security(block.height>=verified.block.height,'RPC behind verified market')
 const guard={maxAge:h.values.maxAge}
 const fields=['witness','reconciler','first','sequence','lastObservation','active','pending','position','margin','positionAt','marginAt','minMargin','marginFresh','nativeAligned','riskBreach','marginDeficit','residual','operator']
 const bindings=[...fields.map(k=>[h,k]),...[ 'roleEpoch','guardian','treasury','hedgeMandate'].map(k=>[a,k])]
 await Promise.all([
  canonical(call,verified.block),
  ...[a,h].map(async x=>{
   const code=await call('eth_getCode',[x.address,block.tag])
   security(keccak256(code)===verified.identity[x.address],'runtime changed')
  }),
  ...bindings.map(async([x,k])=>guard[k]=await read(x,call,block.tag,k))
 ])
 security(guard.hedgeMandate===h.address&&h.values.vault===a.address&&guard.maxAge===300n,'mandate binding')
 security(new Set([guard.witness,guard.reconciler,guard.treasury,ZeroAddress]).size===4&&
  ![guard.witness,guard.reconciler].includes(guard.operator),'observer separation')
 await canonical(call,block)
 check(!signal.aborted,'Cancelled')
 return {c,id,pin,contracts:{BalancaAMM:{...a,values:{...a.values,guardian:guard.guardian,treasury:guard.treasury}},
  HedgeMandate:{...h,values:{...h.values,reconciler:guard.reconciler}}},block,call,guard,
  reported:{position:guard.position,margin:guard.margin,account:h.values.account},unit:verified.unit,summary:{base:{token:a.values.base},mandate:{account:h.values.account}}}
}
function pending(g,now=Date.now()){
 if(!g.first||g.first.evidence===ZeroHash)return null
 return {next:g.first.next,seconds:Number(g.first.observedAt+g.maxAge)-Math.floor(now/1000)}
}
function ready(g,witness,now=Date.now()){
 check(g.active===ZeroHash&&g.pending===0n,'Settle pending orders first')
 const p=pending(g,now)
 if(witness)check(!p||p.seconds<0,'Witness already recorded · switch to Reconciler')
 else check(p&&p.seconds>=0&&g.first.next===g.sequence+1n&&g.first.observedAt===g.lastObservation,'Missing or expired Witness · obtain a new observation')
}
function fresh(s,proof,now=Date.now()){
 check(P.fresh(s.block.time,now)&&P.fresh(proof.source.time,now)&&(!proof.info||P.fresh(proof.info.time,now)),
  'Review expired · prepare and review fresh evidence again')
 ready(s.guard,!proof.info,now)
}
// Re-read all mutable signing inputs at one new block before review. The
// previous observation remains timestamped and the wallet has no reusable grant.
async function anchor(registry,s){
 const {call,c,guard,contracts}=s,h=contracts.HedgeMandate,a=contracts.BalancaAMM
 const block=await registry.block(c,call)
 security(block.height>=s.block.height,'provider behind position snapshot')
 const fields=['first','sequence','lastObservation','active','pending','witness','reconciler','minMargin','operator']
 await Promise.all([canonical(call,s.block),...['roleEpoch',...fields].map(async k=>{
  const value=await read(k==='roleEpoch'?a:h,call,block.tag,k)
  check(k==='first'?value.evidence===guard.first.evidence:value===guard[k],'Position or permissions changed · compare again')
 })])
 await canonical(call,block)
 return {...s,block}
}
async function recheck(s,tx,proof,hyper){
 const {call,c,contracts,guard}=s,h=contracts.HedgeMandate,a=contracts.BalancaAMM
 fresh(s,proof)
 const [chain,roleEpoch,witness,reconciler,first,sequence,lastObservation,minMargin]=await Promise.all([
  call('eth_chainId'),read(a,call,'latest','roleEpoch'),...['witness','reconciler','first','sequence','lastObservation','minMargin'].map(k=>read(h,call,'latest',k)),
  canonical(call,s.block),call('eth_call',[tx,'latest']),
  proof.info?canonical(hyper,{tag:proof.source.height,hash:proof.source.hash}):null
 ])
 security(BigInt(chain)===BigInt(c.chain),'network changed')
 check(minMargin===guard.minMargin&&roleEpoch===guard.roleEpoch&&witness===guard.witness&&reconciler===guard.reconciler&&
  sequence===guard.sequence&&first.evidence===guard.first.evidence&&lastObservation===guard.lastObservation,
  'Roles or observation changed · compare again')
 fresh(s,proof)
}
async function signer(rpc,expected,chain){
 const [accounts,id]=await Promise.all([rpc('eth_accounts'),rpc('eth_chainId')])
 check(BigInt(id)===BigInt(chain)&&accounts?.length&&getAddress(accounts[0])===expected,'Required signer '+expected+' · chain '+chain)
}
const cooldown=new Map()
function infoReader(c,post){
 return async(url,body,signal)=>{
  check(url===c.infoURL&&['clearinghouseState','openOrders'].includes(body.type),'Invalid Info read')
  for(let n=0;n<3;n++){
   const wait=(cooldown.get(url)||0)-Date.now()
   if(wait>4000)throw Error('Hyperliquid Info cooldown · retry in '+Math.ceil(wait/1000)+'s')
   if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait))
   check(!signal.aborted,'Cancelled')
   if(cooldown.get(url)>Date.now()){n--;continue}
   try{return await post(url,body,signal,6500)}
   catch(e){
    if(signal.aborted||!([429,408,502,503,504].includes(e.status)||/timed out|Network or CORS/.test(e.message)))throw e
    const after=e.retryAfter
    const delay=after?(/^\d+$/.test(after)?1000*Number(after):Date.parse(after)-Date.now()):0
    cooldown.set(url,Math.max(cooldown.get(url)||0,Date.now()+Math.max(delay||0,500*2**n)+Math.floor(Math.random()*240)))
    if(n===2)throw e
   }
  }
 }
}
async function compare(c,post,user,signal,hyper){
 const [info,native]=await Promise.allSettled([P.capture(c,post,user,signal),P.native(c,hyper,user)])
 check(!signal.aborted,'Cancelled')
 const result=x=>x.status==='rejected'?{error:x.reason.message}:P.fresh(x.value.time)?{value:x.value}:{error:'Evidence expired · compare again'}
 return {info:result(info),native:result(native)}
}
function confirmed(receipt,h,method,proof){
 const event=method==='attestPosition'?'PositionWitnessed':'PositionReconciled'
 const log=receipt.logs.find(x=>!x.removed&&x.transactionHash===receipt.transactionHash&&x.blockHash===receipt.blockHash&&
  getAddress(x.address)===h.address&&x.topics[0]===h.iface.getEvent(event).topicHash)
 check(log,'Missing canonical position event')
 const args=h.iface.parseLog(log).args
 check(args.next===proof.next&&(proof.info?
  args.sourceA===proof.first&&args.sourceB===P.digest(proof)&&args.user===proof.source.user&&args.market===proof.market&&args.size===proof.source.position:
  args.evidence===P.digest(proof)&&args.size===proof.source.position),'Unexpected position event')
 return args
}
module.exports={anchor,infoReader,context,signer,compare,canonical,ready,pending,fresh,recheck,confirmed,read}
