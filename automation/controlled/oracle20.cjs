'use strict'
// Private release only. No external caller controls calldata, fees, signer, RPC or nonce.
const {SigningKey,Transaction,keccak256}=require('./signing.mjs')
const {computeAddress}=require('../identity-ethers.mjs')
const {a,hash,canonical,quantity}=require('../chain.cjs')
const {check}=require('../config.cjs')
const {digest}=require('../../vault/positions.cjs')
const methods={reporter:'observe',verifier:'attest'}
function authorize(role,g,p,grant,now){
 const {id,...scope}=grant
 check(Object.hasOwn(methods,role)&&hash(id)&&digest(scope)===id&&scope.chain===p.chain&&scope.market===p.market&&
  scope.amm===p.amm&&scope.generation>0&&scope.epoch===String(g.roleEpoch)&&g.marketId===p.market&&
  g.vault===p.amm&&g.hedgeMandate===p.mandate&&g.paused===false&&
  BigInt(scope.revision)+(role==='reporter'?1n:0n)===g.revision,'INVALID_GRANT')
 check(scope.from<=now&&now+3<scope.until&&scope.until-scope.from<=30&&
  Math.floor(scope.from/86400)===Math.floor(scope.until/86400),'EXPIRED_GRANT')
 const b=scope[role]
 check(b.address===g[role]&&b.address===p[role]&&
  !['reporter','verifier','witness','reconciler','guardian','treasury','operator','recoveryAdmin','account']
   .some(k=>k!==role&&g[k]===g[role]),'WRONG_ROLE_OR_ASSET')
 check(BigInt(b.gas)>0n&&BigInt(b.gas)<=500000n&&BigInt(b.price)>0n&&
  BigInt(b.price)*BigInt(b.gas)<=BigInt(b.budget),'GAS_LIMIT')
 return b
}
function journal(db,p,grant,role){
 const gate='SELECT 1 AS ok FROM oracle_grants g JOIN controls c ON c.market=g.market AND c.generation=g.generation WHERE g.market=? AND g.id=? AND g.generation=? AND g.enabled=1 AND c.emergency_stop=0 AND c.stopped=0'
 const params=[p.market,grant.id,grant.generation]
 const read=()=>db.prepare('SELECT * FROM oracle_attempts WHERE id=? AND role=?').bind(grant.id,role).first()
 return {read,async guard(){check((await db.prepare(gate).bind(...params).first())?.ok===1,'EMERGENCY_STOP')},
  async reserve(r){
   const sql="INSERT OR IGNORE INTO oracle_attempts(id,role,market,signer,nonce,day,tx,calldata_hash,cost,state) SELECT ?,?,?,?,?,?,?,?,?,'RECOVERY_REQUIRED' WHERE EXISTS ("+gate+")"
   const out=await db.prepare(sql).bind(grant.id,role,p.market,p[role],String(r.nonce),r.day,r.tx,r.calldata_hash,r.cost,...params).run()
   check(out.meta.changes===1,'DUPLICATE_OR_STOPPED')
  },
  async finish(tx){
   await db.prepare("UPDATE oracle_attempts SET state='FINALIZED' WHERE id=? AND role=? AND tx=?").bind(grant.id,role,tx).run()
  }}
}
async function recover(call,row,p,role,log){
 const {tx:id}=row
 const read=(m,k)=>call(m,[k])
 const pending={hash:id,state:'RECOVERY_REQUIRED'}
 const [r,t,chain]=await Promise.all([read('eth_getTransactionReceipt',id),read('eth_getTransactionByHash',id),call('eth_chainId',[])])
 if(!r||!t)return pending
 check(Number(chain)===p.chain&&Number(t.chainId)===p.chain&&r.transactionHash===id&&t.hash===id&&
  r.blockHash===t.blockHash&&r.blockNumber===t.blockNumber&&hash(r.blockHash)&&
  t.from.toLowerCase()===p[role].toLowerCase()&&t.to.toLowerCase()===p.amm.toLowerCase()&&quantity(t.value)===0n&&
  t.input.startsWith(a.getFunction(methods[role]).selector)&&BigInt(t.nonce)===BigInt(row.nonce)&&
  keccak256(t.input)===row.calldata_hash,'INVALID_RECEIPT')
 const [block,final]=await Promise.all([r.blockNumber,'finalized'].map(x=>call('eth_getBlockByNumber',[x,false])))
 check(block?.number===r.blockNumber&&block.hash===r.blockHash,'REORG')
 if(r.status!=='0x1')return {hash:id,state:'REVERTED'}
 const args=a.decodeFunctionData(methods[role],t.input)
 const view=async k=>a.decodeFunctionResult(k,await call('eth_call',[{to:p.amm,data:a.encodeFunctionData(k)},block.number]))
 if(role==='reporter'){
  const encoded=a.encodeFunctionData('observe',[await view('market')])
  check(encoded===t.input&&r.logs.some(l=>{
   if(l.removed||l.blockHash!==block.hash||l.transactionHash!==id||l.address.toLowerCase()!==p.amm.toLowerCase())return false
   const event=a.parseLog(l)
   return event?.name==='Observation'&&a.encodeFunctionData('observe',[event.args[1]])===t.input
  }),'OBSERVATION_MISMATCH')
 }else check((await view('referencePrice'))[0]===args[0]&&(await view('referenceTime'))[0]===args[1],'REFERENCE_MISMATCH')
 await canonical(call,block)
 const done=!!final&&hash(final.hash)&&quantity(final.number)>=quantity(block.number)
 if(done){await canonical(call,final);await log.finish(id)}
 return {hash:id,block:block.number,state:done?'FINALIZED':'INCLUDED'}
}
async function run({role,p,grant,log,call,load,secret,broadcast,clock=()=>Math.floor(Date.now()/1000)}){
 const prior=await log.read()
 if(prior)return recover(call,prior,p,role,log)
 await log.guard()
 const {g,proposal}=await load()
 const budget=authorize(role,g,p,grant,clock())
 check(proposal.ready===true&&proposal.issues.length===0&&proposal.expiresAt>clock()+3,'OBSERVATION_BLOCKED')
 const m=proposal.market,ref=proposal.reference
 if(role==='reporter')check(g.referenceTime>0n&&g.referenceTime+30n>BigInt(clock()+3)&&
  (g.referencePrice>m.oracle?g.referencePrice-m.oracle:m.oracle-g.referencePrice)*100n<=g.referencePrice,'REFERENCE_MISMATCH')
 const data=role==='reporter'?a.encodeFunctionData('observe',[m]):a.encodeFunctionData('attest',[ref.price,ref.time])
 check(data===proposal.calls[role],'BAD_FUNCTION_OR_SIGNER')
 const from=p[role],tx={from,to:p.amm,value:'0x0',data}
 const [nonce,latest,gas,price,result,balance,chain]=await Promise.all([
  call('eth_getTransactionCount',[from,'pending']),call('eth_getTransactionCount',[from,'latest']),
  call('eth_estimateGas',[tx]),call('eth_gasPrice',[]),call('eth_call',[tx,'latest']),
  call('eth_getBalance',[from,'latest']),call('eth_chainId',[])])
 check(Number(chain)===p.chain&&result==='0x'&&quantity(latest)===quantity(nonce)&&String(quantity(nonce))===budget.nonce,'NONCE_OR_SIMULATION')
 const gasLimit=(quantity(gas)*12n+9n)/10n,gasPrice=quantity(price),cost=gasLimit*gasPrice
 check(gasLimit<=BigInt(budget.gas)&&gasPrice>0n&&gasPrice<=BigInt(budget.price)&&cost<=quantity(balance),'INSUFFICIENT_GAS')
 const verify=async()=>{
  await log.guard()
  const [version,n]=await Promise.all([
   call('eth_call',[{to:p.amm,data:a.encodeFunctionData('revision')},'latest']),call('eth_getTransactionCount',[from,'pending'])])
  await canonical(call,g.block)
  authorize(role,g,p,grant,clock())
  check(BigInt(version)===g.revision&&n===nonce&&clock()<Math.min(m.time,ref.time)+15,'STALE_OBSERVATION')
 }
 await verify()
 const key=secret()
 check(typeof key==='string'&&/^0x[0-9a-f]{64}$/i.test(key)&&computeAddress(key)===from,'KEY_MISMATCH')
 const t=Transaction.from({chainId:p.chain,type:0,nonce:Number(nonce),gasLimit,gasPrice,to:p.amm,value:0n,data})
 t.signature=new SigningKey(key).sign(t.unsignedHash)
 check(t.from===from&&t.to===p.amm,'BAD_SIGNATURE')
 const row={tx:t.hash,nonce:String(quantity(nonce)),calldata_hash:keccak256(data),day:Math.floor(clock()/86400),cost:String(cost)}
 await log.reserve(row)
 await verify()
 let reply
 try{reply=await broadcast(t.serialized)}catch{}
 return {state:reply===row.tx?'SUBMITTED':'RECOVERY_REQUIRED',hash:row.tx}
}
module.exports={authorize,journal,recover,run}
