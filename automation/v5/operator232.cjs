'use strict'
// No arbitrary to/data/agent arguments. The Operator can only propose a reducing
// hedge on the pinned mandate. A proposal never counts as a fill.
const E=require('./operator-ethers232.mjs')
const F=require('./finality.cjs'),{check,fresh}=F
const {validate}=require('./operations232.cjs')
const {inspectTape}=require('../activation21/guards.cjs'),{profiles}=require('../networks.cjs')
const {preview}=require('../../execution/orders.js')
const abi=new E.Interface(['function propose(bytes32 id,uint256 revision,int128 size)',
 'event Proposed(bytes32 indexed id,uint256 revision,int256 size)'])
const abs=n=>n<0n?-n:n
// HEDGE_IOC uses nonce=Operator EOA nonce, maxIn=gas budget (wei),
// minOut=limit price (Q18, floor on sell or ceiling on buy). All are signed.
function order(p,v,s,t,now,already=null){
 check(v.purpose==='HEDGE_IOC'&&v.trader===p.roles.operator&&s.verified&&s.planHash===p.planHash&&
  s.amm===p.amm&&s.mandate===p.mandate&&s.chain===p.chain&&s.marketId===p.genesis.marketId&&
  s.account===p.roles.account&&s.operator===p.roles.operator&&BigInt(s.epoch)===BigInt(s.roleEpoch)&&
  !s.paused&&+v.end>now&&Number(s.expiry)*1000>now&&
  BigInt(s.sequence)===BigInt(v.sequence)&&BigInt(s.revision)===BigInt(v.revision)+(already?1n:0n),'OPERATOR_DENIED')
 fresh(s.block,now)
 const x=inspectTape(t,profiles[p.network],now)
 const delta=BigInt(v.size)*(v.buy?1n:-1n),position=BigInt(s.position),exposure=BigInt(s.economicExposure)+position
 check(x.agree&&x.validSpread&&!t.stale&&t.account.user===s.account&&t.orders.user===s.account&&
  t.external.account===s.account&&t.orders.all===0&&[t.orders.at,t.account.time,t.book.time].every(n=>Number.isSafeInteger(n)&&n<=now&&now-n<15000)&&
  [t.account,t.external].every(a=>BigInt(a.position)===position&&BigInt(a.free)>=BigInt(s.minMargin)),'HEDGE_EVIDENCE')
 check(already?s.active===already&&BigInt(s.pending)===delta:s.active===E.ZeroHash&&!BigInt(s.pending),'PENDING_ORDER')
 check(s.marginFresh===true&&s.nativeAligned===true&&s.marginDeficit===false&&
  BigInt(s.positionAt)*1000n+300000n>BigInt(now),'UNRECONCILED')
 check(delta*exposure<0n&&abs(delta)<=abs(exposure)&&abs(delta)<=BigInt(s.maxOrder)&&
  abs(position+delta)<=BigInt(s.maxPosition)&&position*(position+delta)>=0n&&
  BigInt(s.economicExposure)+abs(position+delta)<=BigInt(s.maxGrossExposure),'NOT_REDUCING')
 const lot=10n**BigInt(18-x.szDecimals)
 check(abs(delta)%lot===0n,'BELOW_LOT_OR_PRECISION')
 const limit=BigInt(v.minOut),mark=BigInt(x.mark)
 check(limit>0n&&abs(limit-mark)*100n<=mark,'PRICE_GUARD')
 let remaining=abs(delta),last
 for(const level of v.buy?t.book.asks:t.book.bids){
  const px=BigInt(level.price),qty=BigInt(level.size)
  check(px>0n&&qty>0n&&(v.buy?px<=limit:px>=limit)&&(!last||(v.buy?px>last:px<last)),'IOC_LIMIT')
  last=px
  remaining-=qty
  if(remaining<=0n)break
 }
 check(remaining<=0n,'DEPTH')
 const id=E.id(JSON.stringify([p.chain,p.planHash,p.mandate,v.grant,v.nonce,v.revision,v.sequence,v.buy,v.size,v.minOut]))
 check(!already||already===id,'DIFFERENT_PROPOSAL')
 const action=preview('Exchange API',{position,order:delta,lot,index:p.source.asset,limit,fillPrice:last},id.slice(0,34))
 return {id,delta,action,exposure,position}
}
function journal(db,scope,dailyLimit=1){
 const group=scope.split('/').slice(0,-1).join('/')+'/'
 const load=()=>db.prepare('SELECT * FROM v5_execution WHERE scope=?').bind(scope).first()
 const run=async(sql,...args)=>(await db.prepare(sql).bind(...args).run()).meta.changes===1
 const reserve=(id,hash,stamp)=>run("INSERT OR IGNORE INTO v5_execution SELECT ?,?,'UNCERTAIN',?,'0',? "+
  "WHERE NOT EXISTS (SELECT 1 FROM v5_execution WHERE scope LIKE ? AND phase NOT IN ('SETTLED','REVERTED')) "+
  "AND (SELECT count(*) FROM v5_execution WHERE scope LIKE ? AND stamp>=?)<?",
  scope,id,hash,stamp,group+'%',group+'%',Math.floor(stamp/86400000)*86400000,dailyLimit)
 const advance=(from,to,id,filled)=>run('UPDATE v5_execution SET phase=?,filled=? WHERE scope=? AND phase=? AND intent=?',to,String(filled),scope,from,id)
 const remember=(z,v)=>db.prepare('INSERT OR IGNORE INTO v5_hedge_origin VALUES(?,?,?,?,?,?,?)')
  .bind(z.id,scope,String(z.position),String(z.exposure),String(z.delta),String(v.nonce),v.trader).run()
 return {load,reserve,advance,remember}
}
function bookFills(plan,original,fills,info,external){
 const {id,delta,position}=original,seen=new Set()
 let filled=0n
 for(const f of fills){
  const n=BigInt(f.size)
  check(f.account===plan.roles.account&&f.chain===plan.source.chain&&f.asset===plan.source.asset&&
   f.cloid===id.slice(0,34)&&typeof f.tradeId==='string'&&f.tradeId.length>0&&!seen.has(f.tradeId)&&
   n*delta>0n&&abs(filled+n)<=abs(delta),'FILL_MISMATCH')
  seen.add(f.tradeId);filled+=n
 }
 check(info.user===plan.roles.account&&external.account===plan.roles.account&&external.chain===plan.source.chain&&
  external.index===plan.source.asset&&F.hash(external.hash)&&BigInt(info.position)===position+filled&&
  BigInt(external.position)===position+filled,'POSITION_UNCONFIRMED')
 return {filled,executedPosition:position+filled,exposure:original.exposure+filled,
  phase:!filled?'NO_FILL':filled===delta?'FILLED':'PARTIAL',requiresSettlement:true}
}
async function execute({plan:p,db,read,ownRead,readState,control,wallet,clock=Date.now,send,exchange,mode,gasCap,dailyLimit=1,minimumNotional}){
 const g=await control.get(),r=await control.policy(g.grant_id)
 const auth=async()=>{
  const current=await control.get(),terms=await control.policy(current.grant_id)
  const v=validate(p,current,terms,clock())
  check(g.role==='operator'&&current.role===g.role&&v.grant===g.grant_id&&r.signature===terms.signature&&
   v.purpose==='HEDGE_IOC'&&v.trader===wallet.address&&v.trader===p.roles.operator,'NO_OPERATOR_GRANT')
  return v
 }
 const v=await auth(),scope=[p.chain,p.mandate,v.trader,v.nonce].join('/')
 check(Number.isSafeInteger(dailyLimit)&&dailyLimit>0,'DAILY_LIMIT')
 const j=journal(db,scope,dailyLimit),row=await j.load()
 if(row)return {phase:row.phase,hash:row.reference,mayResend:false}
 const [s,{t},nonce,pending,gasPrice,balance,chain,base,finalized]=await Promise.all([
  readState(v.trader),ownRead(),...['latest','pending'].map(k=>read('eth_getTransactionCount',[v.trader,k])),
  read('eth_gasPrice',[]),read('eth_getBalance',[v.trader,'latest']),read('eth_chainId',[]),
  read('eth_getBlockByNumber',[g.finalized_number,false]),read('eth_getBlockByNumber',['finalized',false])])
 check(+chain===p.chain&&base.hash===g.finalized_hash&&+base.number===+g.finalized_number&&+finalized.number>=+base.number&&
  nonce===pending&&BigInt(nonce)===BigInt(v.nonce)&&BigInt(gasPrice)>0n&&BigInt(gasPrice)<=BigInt(p.priceCapWei),'NONCE_OR_NETWORK')
 const z=order(p,v,s,t,clock())
 if(minimumNotional!=null)check(abs(z.delta)*BigInt(v.minOut)>=minimumNotional*10n**30n,'BELOW_MIN_NOTIONAL')
 const tx={from:v.trader,to:p.mandate,value:'0x0',data:abi.encodeFunctionData('propose',[z.id,v.revision,z.delta])}
 const [sim,estimate]=await Promise.all([read('eth_call',[tx,'latest']),read('eth_estimateGas',[tx])])
 const gasLimit=BigInt(estimate)*12n/10n+1n,cost=gasLimit*BigInt(gasPrice)
 check(sim==='0x'&&gasLimit>1n&&gasLimit<=BigInt(gasCap)&&cost<=BigInt(balance)&&cost<=BigInt(v.maxIn),'GAS_LIMIT')
 if(mode==='dry')return {phase:'DRY_RUN',tx,cost:String(cost),action:z.action}
 check(mode==='authorized'&&exchange&&typeof exchange.submitIOC==='function'&&
  await exchange.ready(p.source.chain,p.roles.account,z.action)&&typeof send==='function','NO_AUTHORIZED_EXECUTOR')
 await auth()
 order(p,v,s,t,clock())
 const raw=await wallet.signTransaction({...tx,nonce:Number(nonce),type:0,gasPrice,gasLimit,chainId:p.chain})
 const signed=E.Transaction.from(raw),hash=signed.hash
 check(signed.from===v.trader&&signed.to===p.mandate&&signed.data===tx.data&&signed.chainId===BigInt(p.chain)&&
  signed.nonce===Number(nonce)&&signed.value===0n&&signed.gasLimit===gasLimit&&signed.gasPrice===BigInt(gasPrice),'BAD_SIGNATURE')
 await j.remember(z,v)
 check(await j.reserve(z.id,hash,clock()),'DUPLICATE')
 const [head,last]=await Promise.all([read('eth_getBlockByNumber',[s.block.number,false]),read('eth_getTransactionCount',[v.trader,'pending'])])
 check(head.hash===s.block.hash&&last===nonce,'HEAD_OR_NONCE_CHANGED')
 await auth();order(p,v,s,t,clock())
 try{check(await send(raw)===hash,'UNCERTAIN')}catch{return {phase:'UNCERTAIN',hash,mayResend:false}}
 await j.advance('UNCERTAIN','TRANSMITTED',z.id,0,clock())
 return {phase:'TRANSMITTED',hash,mayResend:false}
}
// Require matching canonical finalized receipts before handing off an IOC.
// Lost acknowledgements must be reconciled by client order id, never submitted twice.
async function afterProposal({plan:p,db,control,views,readState,ownRead,exchange,clock=Date.now,minimumNotional}){
 const verify=async()=>{
  const g=await control.get(),v=validate(p,g,await control.policy(g.grant_id),clock())
  check(g.role==='operator'&&v.purpose==='HEDGE_IOC','NO_OPERATOR_GRANT')
  return v
 }
 const v=await verify(),j=journal(db,[p.chain,p.mandate,v.trader,v.nonce].join('/')),r=await j.load()
 check(r&&['TRANSMITTED','UNCERTAIN'].includes(r.phase),'RECOVER_BY_ORDER_ID')
 const observations=await views(r.reference)
 const results=observations.map(x=>F.advance(F.start(p.chain,r.reference,null,x.provider),x,clock()))
 check(results.length===2,'PROVIDER_QUORUM')
 F.assertPair(...results)
 for(const {receipt:q} of observations){
  check(q.status==='0x1'&&E.getAddress(q.from)===v.trader&&E.getAddress(q.to)===p.mandate&&q.logs.some(l=>{
   if(l.removed||l.transactionHash!==r.reference||l.blockHash!==q.blockHash||E.getAddress(l.address)!==p.mandate)return false
   const e=abi.parseLog(l)
   return e?.name==='Proposed'&&e.args.id===r.intent&&e.args.revision===BigInt(v.revision)&&e.args.size===(v.buy?1n:-1n)*BigInt(v.size)
  }),'BAD_PROPOSAL')
 }
 const [s,{t}]=await Promise.all([readState(v.trader),ownRead()])
 check(+s.block.number>=+observations[0].receipt.blockNumber&&await exchange.ready(p.source.chain,p.roles.account),'EXECUTOR')
 const z=order(p,v,s,t,clock(),r.intent)
 if(minimumNotional!=null)check(abs(z.delta)*BigInt(v.minOut)>=minimumNotional*10n**30n,'BELOW_MIN_NOTIONAL')
 check(await j.advance(r.phase,'IOC_UNCERTAIN',z.id,0,clock()),'DUPLICATE')
 check(JSON.stringify(await verify())===JSON.stringify(v),'GRANT_CHANGED')
 order(p,v,s,t,clock(),r.intent)
 await exchange.submitIOC({chain:p.source.chain,account:p.roles.account,id:z.id,action:z.action,expires:v.end})
 await j.advance('IOC_UNCERTAIN','AWAITING_FILLS',z.id,0,clock())
 return {phase:'AWAITING_FILLS',id:z.id}
}
async function recoverFills({plan:p,db,permit:v,original,exchange,ownRead,clock=Date.now,canonical}){
 const j=journal(db,[p.chain,p.mandate,v.trader,v.nonce].join('/')),r=await j.load()
 check(r?.intent===original.id&&['IOC_UNCERTAIN','AWAITING_FILLS','PARTIAL'].includes(r.phase),'BAD_STAGE')
 const result=await exchange.lookupIOC(p.source.chain,p.roles.account,r.intent.slice(0,34),{id:r.intent,stamp:r.stamp})
 check(result?.confirmed&&result.id===r.intent&&Number.isSafeInteger(result.asOf)&&Array.isArray(result.fills),'UNCONFIRMED_IOC')
 const {t}=await ownRead(),now=clock()
 check(t.key===p.network&&t.chain===p.chain&&[t.account.time,t.external.time].every(z=>z<=now&&now-z<15000&&z>=result.asOf)&&
  result.asOf>=r.stamp&&await canonical(t.external),'STALE_CONFIRMATION')
 const observed=bookFills(p,original,result.fills,t.account,t.external)
 check(abs(observed.filled)>=abs(BigInt(r.filled)),'FILL_REGRESSION')
 check(await j.advance(r.phase,observed.phase,r.intent,observed.filled),'DUPLICATE')
 return observed
}
async function recoverPending(args){
 const {plan:p,db}=args
 const prefix=[p.chain,p.mandate,p.roles.operator].join('/')+'/'
 const row=await db.prepare('SELECT o.* FROM v5_hedge_origin o JOIN v5_execution e '+
  "ON e.intent=o.id AND e.scope=o.scope WHERE e.scope LIKE ? AND e.phase IN ('IOC_UNCERTAIN','AWAITING_FILLS','PARTIAL')")
  .bind(prefix+'%').first()
 check(row&&row.trader===p.roles.operator&&row.scope===prefix+row.nonce,'NO_PENDING_IOC')
 return recoverFills({...args,permit:{trader:row.trader,nonce:row.nonce},original:{
  id:row.id,delta:BigInt(row.delta),position:BigInt(row.position),exposure:BigInt(row.exposure)}})
}
module.exports={order,execute,afterProposal,bookFills,journal,recoverFills,recoverPending}
