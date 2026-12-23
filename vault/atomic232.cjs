'use strict'
// Only a reviewed V5 release may be selected. A missing plan must never fall through to V4.
const {check,hash}=require('../automation/v5/finality.cjs')
const {compiler,generate}=require('../automation/v5/portable232.cjs')
const {keccak256,Interface,formatUnits,verifyTypedData}=require('ethers')
const {messages}=require('../automation/v5/typed.cjs')
const {bounds}=require('../automation/v5/swap231.cjs')
const {assess}=require('../automation/v5/economics232.cjs')
const {grouped}=require('../automation/group.cjs')
const {pins}=require('../automation/config.cjs')
const selected=c=>!!c&&c.family==='Elysium'&&new URLSearchParams(location.search).get('v5')===String(c.chain)
const cache=new Map()
async function file(url,signal){
 const r=await fetch(url,{signal,cache:'no-store',redirect:'error',credentials:'omit'})
 check(r.ok,'V5 release unavailable. Complete deployment verification first.')
 return r.text()
}
async function release(c,signal){
 if(cache.has(c.chain))return cache.get(c.chain)
 const local=c.chain===99901&&localStorage.getItem('balanca.v5.verified.'+c.chain)
 const raw=local||await file('/api/v5/release?network='+c.key,signal)
 const {input,price,hashes,planHash,history,finalized}=JSON.parse(raw)
 check(input.chain===c.chain&&hashes.length===8&&new Set(hashes).size===8&&hashes.every(hash),'Incomplete V5 deployment.')
 const art=compiler(await file('/v5/compiler.json',signal))
 const plan=generate(c.key,input,art,price)
 check(planHash===plan.planHash,'Different plan.')
 if(c.key==='testnet')check(require('../automation/v5/treasury23.cjs').decode(await file('/v5/manifest.json',signal)).planHash===planHash,'Package changed.')
 if(c.chain===99801){
  const known=require('../automation/v5/testnet-history233.json')
  check(known.planHash===planHash&&hashes.every((h,i)=>h===known.hashes[i]),'V5 receipt set changed.')
 }
 const records=c.chain===99801?require('../automation/v5/testnet-history233.json').history:history
 const events=deploymentEvents(plan,hashes,records)
 const ref=Object.freeze({v5:true,plan,art,hashes,records,events,finalized})
 cache.set(c.chain,ref)
 return ref
}
function deploymentEvents(p,hashes,records){
 if(!records)return []
 check(records.length===8&&records.every((r,i)=>r.tx===hashes[i]&&r.name===p.actions[i].name&&
  hash(r.hash)&&Number.isSafeInteger(r.height)&&r.height>0&&r.bill?.hash===r.tx),'Deployment archive mismatch.')
 return records.map((r,i)=>({height:r.height,hash:r.hash,tx:r.tx,idx:i,kind:'V5 · '+r.name,
  body:JSON.stringify({utc:r.utc,fields:{chain:p.chain,nonce:p.actions[i].nonce,feeWei:r.bill.feeWei,
   gasPolicy:r.bill.compliance,exceptions:r.bill.deviations,events:r.events}})})).reverse()
}
async function open(registry,c,signal,m){
 const {plan:p,art,hashes}=m
 check(p.chain===c.chain&&c.key===p.network&&c.wrapped===p.tokens[0]&&c.usdc===p.tokens[1],'Wrong V5 network.')
 const raw=registry.rpc(c,signal,undefined,'verify'),b=await registry.block(c,raw)
 const A=new Interface(art.AtomicAMM.abi),H=new Interface(art.AtomicMandate.abi)
 const call=grouped(raw,A,H,{...p,base:c.wrapped,usd:c.usdc})
 const read=(addr,i)=>(name,args=[])=>call('eth_call',[{to:addr,data:i.encodeFunctionData(name,args)},b.tag]).then(x=>i.decodeFunctionResult(name,x))
 const contract=(address,iface)=>({address,iface,read:read(address,iface),values:{}})
 const a=contract(p.amm,A),h=contract(p.mandate,H),T=require('../automation/v5/tokens23.cjs').resolve(c.chain)
 const s={c,plan:p,deploymentEvents:m.events,contracts:{BalancaAMM:a,HedgeMandate:h},a,h,b,raw,call}
 const checks=[]
 // A native read failure blocks proof preparation, never independent reserve inspection.
 checks.push(raw('eth_getBlockByNumber',[b.tag,false]).then(header=>{
  check(header.hash===b.hash,'V5 checkpoint changed.')
  return require('../automation/v5/anchor233.cjs').anchor(raw,c.chain,header)
 }).then(v=>{s.arb=v},()=>{s.arb=null}))
 for(const [addr,expected] of Object.entries({[p.amm]:p.expectedRuntime.amm,[p.proofs]:p.expectedRuntime.proofs,
  [p.mandate]:p.expectedRuntime.mandate,[c.wrapped]:pins.code.base,[c.usdc]:pins.code.usd,...T.code})){
  checks.push(raw('eth_getCode',[addr,b.tag]).then(x=>check(keccak256(x)===expected,'V5 runtime changed.')))
 }
 checks.push(raw('eth_getStorageAt',[c.wrapped,T.wrapSlot,b.tag]).then(v=>check(BigInt(v)===BigInt(T.wrapper),'WHYPE changed.')),
  raw('eth_getStorageAt',[c.usdc,T.beaconSlot,b.tag]).then(v=>check(BigInt(v)===BigInt(T.beacon),'USDC changed.')),
  raw('eth_call',[{to:T.beacon,data:'0x5c60da1b'},b.tag]).then(v=>check(BigInt(v)===BigInt(T.usdc),'USDC implementation changed.')))
 for(const [dest,names] of [[a,'base usd unit target maxSize treasury guardian recoveryAdmin reporter verifier proofs hedgeMandate roleEpoch paused proposedTreasury revision minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit dailyVolume volumeDay FEE economicExposure referenceTime referencePrice lastHyperHeight'],
  [h,'vault account marketId MAX_AGE reconciler witness operator position positionAt dailyLimit dailyUsed marginAt margin positionFresh riskBreach marginFresh riskConfigured nativeAligned marginDeficit minMargin maxPosition maxResidual epoch lastObservation sequence pending active expiry maxOrder']]){
  for(const k of names.split(' '))checks.push(dest.read(k).then(([v])=>dest.values[k]=v))
 }
 for(const [side,token,dp] of [['base',c.wrapped,18],['quote',c.usdc,6]]){
  checks.push(Promise.all(['ledger','available','reconcile'].map(k=>a.read(k,[token]))).then(([[reserves,committed,hedge,fees],[available],[actual,tracked]])=>{
   check(available===reserves-committed-hedge&&tracked===reserves+fees&&actual>=tracked,'V5 ledger mismatch.')
   s[side]={token,dp,symbol:side==='base'?'WHYPE':'USDC',reserves,committed,hedge,fees,available,tracked,actual}
  }))
 }
 // The last finalized configuration receipt anchors this market even after subsequent trades.
 checks.push(Promise.all([raw('eth_getTransactionReceipt',[hashes[7]]),raw('eth_getTransactionByHash',[hashes[7]]),
  raw('eth_getBlockByNumber',['finalized',false])]).then(async ([r,t,f])=>{
  require('../automation/v5/treasury23.cjs').assessReceipt(p,7,hashes[7],r,t)
  check(!m.records||m.records[7].hash===r.blockHash&&m.records[7].height===+r.blockNumber,'Changed deployment checkpoint.')
  check(+r.blockNumber<=+f.number&&+f.number<=b.height&&
   (await raw('eth_getBlockByNumber',[r.blockNumber,false])).hash===r.blockHash&&
   (await raw('eth_getBlockByNumber',[f.number,false])).hash===f.hash,'Unfinalized deployment.')
 }))
 await Promise.all(checks)
 const x=a.values,y=h.values
 check(x.proofs===p.proofs&&x.hedgeMandate===p.mandate&&x.base===c.wrapped&&x.usd===c.usdc&&x.unit===10n**18n&&
  Object.keys(p.roles).every(k=>(x[k]??y[k])===p.roles[k]||k==='operator'&&BigInt(y.operator)===0n)&&y.vault===p.amm&&y.account===p.roles.account&&y.marketId===p.genesis.marketId&&y.MAX_AGE===300n,'Unbound V5 identity.')
 check(y.riskConfigured&&x.roleEpoch===y.epoch&&x.target===BigInt(p.limits.target)&&x.maxSize===BigInt(p.limits.maxSize),'V5 risk configuration changed.')
 check((await raw('eth_call',[{to:p.proofs,data:require('ethers').id('vault()').slice(0,10)},b.tag])).toLowerCase()===
  '0x'+p.amm.slice(2).toLowerCase().padStart(64,'0'),'V5 proof verifier detached.')
 check((await raw('eth_getBlockByNumber',[b.tag,false]))?.hash===b.hash&&!signal.aborted,'Changed checkpoint.')
 y.maxAge=y.MAX_AGE
 const {base,usd,...common}=x
 Object.assign(s,common,y,{baseLedger:s.base})
 require('./operations.cjs').fresh(s)
 return s
}
function project(view,row){
 const clean={...view,atomic:true,archive:null,controls:null,arb:null,error:null,market:null,nav:null,risk:null,finalityLag:null}
 if(!row||view.chain!==row.chain)return {...clean,position:null,free:null,orders:null,fills:null,matched:null}
 if(view.external?.account!==row.account)Object.assign(clean,{position:null,free:null,orders:null,fills:null,matched:null})
 const result=require('./operations.cjs').project({...clean,market:{address:row.address,account:row.account,height:0}},row)
 return {...result,arb:row.arb,error:view.error==='OBSERVER_UNAVAILABLE'?view.error:null,archive:{history:[],events:row.deploymentEvents||[],cursors:[]}}
}
async function fetchProof(s,trader,buy,size,signal){
 check(s.arb&&BigInt(s.arb.id)===BigInt(s.c.chain)&&BigInt(s.arb.height)===BigInt(s.b.height),'V5 · ArbSys anchor not confirmed. Refresh the market.')
 check(!s.paused,'V5 · Market paused.')
 check(buy?s.base.available>=size:s.quote.available>0n,buy?'V5 · Insufficient WHYPE reserve.':'V5 · Insufficient USDC reserve.')
 const r=await fetch('/api/v5/quote',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',
  signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),headers:{'Content-Type':'application/json'},
  body:JSON.stringify({chain:s.c.chain,planHash:s.plan.planHash,trader,buy,size:String(size)})})
 const x=await r.json()
 check(r.ok,'V5 · '+(x.error==='NO_AUTHORIZED_QUORUM'?'No authorized proof service on this network.':String(x.error||'Proof unavailable').replaceAll('_',' ')))
 check(x.method==='swapAtomic'&&x.planHash===s.plan.planHash&&x.chain===s.c.chain&&Number.isSafeInteger(x.expires)&&
  x.expires>Date.now()+1500&&/^0x[0-9a-f]{1,16}$/.test(x.block?.number),'V5 proof expired or changed.')
 const header=await s.raw('eth_getBlockByNumber',[x.block.number,false])
 check(header?.hash===x.block.hash&&header.parentHash===x.order.anchor,'V5 proof reorganized.')
 await require('../automation/v5/anchor233.cjs').anchor(s.raw,s.c.chain,header)
 return x
}
async function trade(s,trader,buy,size,proof,clock=Date.now){
 const O=require('./operations.cjs'),p=s.plan,{order:o,pair,prices,signatures,block}=proof
 check(!s.paused&&proof.method==='swapAtomic'&&proof.chain===p.chain&&proof.planHash===p.planHash&&
  o.trader===trader&&o.buy===buy&&BigInt(o.size)===size&&signatures.length===4&&Number.isSafeInteger(proof.expires),'Different V5 trade.')
 const side=buy?'quote':'base',v=s[side],out=buy?s.base:s.quote
 const [[nonce],w,header]=await Promise.all([s.a.read('nonces',[trader]),O.wallet(s,side,trader),s.raw('eth_getBlockByNumber',[block.number,false])])
 check(header?.hash===block.hash&&header.parentHash===o.anchor&&+header.number===Number(o.height)+1&&header.number===block.number,'V5 proof reorganized.')
 const state={...s,chain:p.chain,amm:s.a.address,mandate:s.h.address,trader,verified:true,planHash:p.planHash,block:header,anchor:header.parentHash,
  nonce,stop:false,breaker:false,pending:s.pending!==0n||BigInt(s.active)!==0n,authorizedFor:'SWAP_ATOMIC'}
 if(s.lastHyperHeight!=null)check(BigInt(pair.firstHeight)>=s.lastHyperHeight,'V5 · Earlier HyperEVM anchor.')
 const limits=bounds(p,o,pair,prices,state,clock()),q=assess(state,o,pair,prices)
 const msg=messages(p,o,pair,prices,state)
 for(const [i,k] of ['witness','reconciler','reporter','verifier'].entries()){
  const x=msg[k]
  check(verifyTypedData(x.domain,x.types,x.value,signatures[i])===p.roles[k],'V5 signature mismatch.')
 }
 const tx={from:trader,to:p.amm,data:s.a.iface.encodeFunctionData('swapAtomic',[o,pair,prices,signatures]),value:'0x0'}
 const until=Math.min(limits.reviewUntil,proof.expires)
 check(until>clock()+1000,'V5 evidence expired · refresh the quote.')
 const fmt=(n,t)=>formatUnits(n,t.dp)+' '+t.symbol
 const atomic={scope:msg.scope,prices:msg.reporter.value.payload,buy,size:String(size),input:String(q.input),output:String(q.output),
  nonce:String(o.nonce),mandate:p.mandate,tokens:p.tokens,
  sequence:String(o.sequence),info:pair.info.evidence,read:pair.read.evidence,fee:String(q.fee)}
 return {kind:'swap',proof,atomic,until,tx,v,w,required:q.input,detail:{Direction:v.symbol+' → '+out.symbol,
  'Market status':'Open · V5 atomic',Input:fmt(q.input,v),'Estimated receive':fmt(q.output,out),'Min received':fmt(q.output,out),
  'Reference price':formatUnits(prices.price,6)+' USDC','Contract price':formatUnits(q.price,6)+' USDC',
  'Pool fee':formatUnits(q.fee,6)+' USDC','Price impact vs mid':formatUnits((q.price>q.mid?q.price-q.mid:q.mid-q.price)*1000000n/q.mid,4)+'%',
  Slippage:'0% · exact V5 bounds','Available reserve':fmt(out.available,out),Balance:fmt(w.balance,v),Allowance:fmt(w.allowance,v),
  'Review cutoff':new Date(until).toISOString(),'Inclusion deadline':new Date(limits.inclusionUntil).toISOString()}}
}
module.exports={deploymentEvents,selected,release,open,project,fetchProof,trade}
