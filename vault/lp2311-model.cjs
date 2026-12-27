'use strict'
// Fixed release. No URL, storage or wallet override for an LP destination.
const E=require('ethers'),V=require('../automation/live239/release.json'),C=require('./public-lp2311.json')
const pins=require('../automation/v5/tokens23.cjs').resolve(99901)
const {address:multi,codeHash}=require('../automation/group.cjs')
const Fees=require('./fees234.cjs'),Gas=require('./gas2311.cjs'),L=require('./operation-log.cjs')
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const min=(a,b)=>a<b?a:b,ceil=(a,b)=>(a+b-1n)/b,U=10n**18n,M=2n**128n-1n
const isModern=c=>['https://prommx-2311a-preview.julenosinger.workers.dev','https://prommx-2311b-preview.julenosinger.workers.dev'].includes(c.origin)
const roleKeys=['guardian','witness','reconciler','reporter','verifier','independentAccount']
const abi=new E.Interface([
 ...[...roleKeys,'account','operator','controller','recoveryAdmin','review'].map(k=>'function '+k+'() view returns(address)'),
 'function marketId() view returns(bytes32)','function priceCeiling() view returns(uint128)','function validThrough() view returns(uint256)',
 ...['base','usd','pool','mandate','treasury','hedgeMandate','proofs','vault','implementation'].map(k=>'function '+k+'() view returns(address)'),
 ...['bootstrapPrice','totalFees','paidFees','HOLD','decimals'].map(k=>'function '+k+'() view returns(uint256)'),
 'function available(address) view returns(uint128)','function paused() view returns(bool)',
 'function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)','event Approval(address indexed owner,address indexed spender,uint256 value)',
 'event Transfer(address indexed from,address indexed to,uint256 value)',
 'function state() view returns(uint256 version,uint256 supply,uint256 b,uint256 q,uint256 fees,uint256 providers,uint256 capB,uint256 capQ,bool canJoin,bool canExit)',
 'function position(address) view returns(uint256 shares,uint256 assets0,uint256 assets1,uint256 earned,uint256 claimed,uint256 deposited0,uint256 deposited1,uint256 withdrawn0,uint256 withdrawn1,uint256 unlockedAt)',
 'function previewJoin(uint128,uint128) view returns(uint256,uint256,uint256)',
 'function previewExit(address,uint256) view returns(uint256,uint256,uint256)',
 'function join(uint128,uint128,uint256,uint256,uint256)',
 'function exit(uint256,uint256,uint256,uint256,uint256)',
 'event Joined(address indexed user,uint256 shares,uint256 amount0,uint256 amount1)',
 'event Exited(address indexed user,uint256 shares,uint256 amount0,uint256 amount1,uint256 fee)',
 'function aggregate((address,bytes)[]) returns(uint256,bytes[])',
 'function getChainId() view returns(uint256)','function getCurrentBlockTimestamp() view returns(uint256)'
])
function enabled(c=C,origin=globalThis.location?.origin){
 if(isModern(c)){
  if(origin!==c.origin||c.active!==true||c.chain!==99901||c.proofPath!=='/api/public-pool/proofs'||
   !L.validHash(c.manifestHash)||!L.validHash(c.marketId)||typeof c.priceCeiling!=='string'||
   !/^[1-9][0-9]{0,8}$/.test(c.priceCeiling)||BigInt(c.priceCeiling)>200000000n||c.bootstrapPrice!==null)return false
  const addresses=['controller','pool','mandate','proofs','review','inert']
  const actors=[...addresses,...roleKeys].map(k=>c[k])
  const denied=[V.amm,V.router,V.implementation,V.executor,V.mandate,V.proofs,...V.tokens,multi,
    require('../automation/v5/releases234.cjs').record(99901).input.account]
  if(!actors.every(a=>E.isAddress(a)&&a===E.getAddress(a)&&BigInt(a)>65535n&&!denied.includes(a))||
     new Set(actors).size!==actors.length||!addresses.every(k=>L.validHash(c.hashes?.[k]))||
     new Set(addresses.map(k=>c.hashes[k])).size!==addresses.length)return false
  return c.marketId===E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
   ['string','uint256','address','address','address'],['Balanca.Position.v1',99901,c.pool,...V.tokens]))
 }
 if(!c.active||c.active!==true||c.chain!==99901||c.origin!=='https://prommx-2311-preview.julenosinger.workers.dev'||
    origin!==c.origin||!/^[1-9][0-9]{0,37}$/.test(c.bootstrapPrice))return false
 const keys=['controller','pool','mandate','proofs']
 const used=[V.amm,V.router,V.implementation,V.executor,V.mandate,V.proofs,...V.tokens,multi,E.ZeroAddress]
 return keys.every(k=>E.isAddress(c[k])&&c[k]===E.getAddress(c[k])&&L.validHash(c.hashes?.[k])&&!used.includes(c[k]))&&
  new Set(keys.map(k=>c[k])).size===4
}
function ratio(s){
 const p=s.supply?[s.b,s.q,s.supply]:[U,s.bootstrapPrice,U]
 check(p.every(v=>typeof v==='bigint'&&v>0n),'POOL_RATIO')
 return p
}
function join(s,b,q){
 const [x,y,z]=ratio(s)
 check(b>0n&&q>0n&&b<=M&&q<=M,'AMOUNT')
 const shares=min(b*z/x,q*z/y),amount0=ceil(shares*x,z),amount1=ceil(shares*y,z)
 check(shares>0n&&shares<=M-s.supply&&amount0>=10n**12n&&amount1>=1n,'MINIMUM')
 check(amount0<=s.capB&&amount1<=s.capQ&&amount0<=b&&amount1<=q,'CAPACITY')
 return {kind:'join',shares,amount0,amount1,fee:0n}
}
function input(s,k,n){
 const [x,y,z]=ratio(s)
 check((k===0||k===1)&&n>0n&&n<=M,'AMOUNT')
 const units=n*z/(k===0?x:y)
 return join(s,ceil(units*x,z),ceil(units*y,z))
}
function maximum(s){
 const [x,y]=ratio(s)
 const b=min(s.capB,s.wallet[0]),q=min(s.capQ,s.wallet[1])
 return {...join(s,b,q),limiting:b*y<=q*x?'WHYPE':'USDC'}
}
function exit(s,percent){
 check([25,50,75,100].includes(percent)&&s.supply>0n&&s.user.shares<=s.supply,'POSITION')
 const shares=s.user.shares*BigInt(percent)/100n
 const amount0=shares*s.b/s.supply,amount1=shares*s.q/s.supply
 check(shares>0n&&(amount0>0n||amount1>0n||(shares===s.user.shares&&s.user.earned>0n)),'MINIMUM')
 const left=s.user.shares-shares
 check(!left||left*(s.b-amount0)>=s.supply-shares||left*(s.q-amount1)>=s.supply-shares,'DUST')
 return {kind:'exit',shares,amount0,amount1,fee:s.user.earned}
}
function plan(s,v,deadline){
 const {shares,amount0:b,amount1:q,fee}=v
 const {version,account,controller}=s
 check(account&&deadline>s.time&&shares>0n,'ACCOUNT')
 let name=v.kind,to=controller,args,asset=null
 if(name==='join'){
  check(s.canJoin,'JOIN_UNAVAILABLE')
  const j=join(s,b,q)
  check(j.shares===shares&&j.amount0===b&&j.amount1===q,'CHANGED')
  check(s.wallet[0]>=b&&s.wallet[1]>=q,'BALANCE')
  asset=[b,q].findIndex((n,k)=>s.allowance[k]<n)
  if(asset!==-1){
   name='approve';to=V.tokens[asset]
   args=[controller,s.allowance[asset]===0n?[b,q][asset]:0n]
  }else args=[b,q,shares,version,deadline]
 }else{
  check(name==='exit'&&s.canExit&&s.time>=s.user.unlockedAt,'LOCKED')
  check(shares<=s.user.shares&&b===shares*s.b/s.supply&&q===shares*s.q/s.supply&&fee===s.user.earned,'POSITION')
  args=[shares,b,q,version,deadline]
 }
 return {name,asset,version,deadline,args,v,tx:{from:account,to,value:'0x0',data:abi.encodeFunctionData(name,args)}}
}
const encode=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v)
const both=async(rs,f)=>{const [a,b]=await Promise.all(rs.map(f));check(rs.length===2&&encode(a)===encode(b),'RPC_MISMATCH');return a}
const call=(raw,to,name,args,tag)=>raw('eth_call',[{to,data:abi.encodeFunctionData(name,args)},tag]).then(x=>abi.decodeFunctionResult(name,x))
function readers(){
 let id=0
 return V.rpc.map(url=>async(method,params=[])=>{
  const serial=++id
  const response=await fetch(url,{method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000),
   headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:serial,method,params})})
  check(response.ok,'RPC_UNAVAILABLE')
  const json=await response.json()
  check(json.id===serial&&!json.error&&json.result!==undefined,'RPC_UNAVAILABLE')
  return json.result
 })
}
const header=(raw,tag)=>raw('eth_getBlockByNumber',[tag,false])
const fresh=s=>check(Math.abs(Date.now()-Number(s.time)*1000)<15000&&Number(s.time)*1000<=Date.now()+2000,'STALE')
async function snapshot(rs,account,c=C){
 check(enabled(c),'INACTIVE')
 const heads=await Promise.all(rs.map(async raw=>{
  const [chain,h]=await Promise.all([raw('eth_chainId'),header(raw,'latest')])
  check(BigInt(chain)===99901n,'NETWORK')
  return BigInt(h.number)
 }))
 const tag=E.toQuantity(min(...heads))
 const {controller,pool,mandate,proofs}=c,[base,usd]=V.tokens
 const targets=[[multi,codeHash],...V.tokens.map((t,k)=>[t,V.tokensHash[k]]),...Object.entries(pins.code),
  ...['controller','pool','mandate','proofs',...(isModern(c)?['review','inert']:[])].map(k=>[c[k],c.hashes[k]])]
 return both(rs,async raw=>{
  // Only caller-independent, statically selected getters are batched.
  const list=[[controller,'state'],[controller,'position',account||E.ZeroAddress],[controller,'bootstrapPrice'],
   [controller,'totalFees'],[controller,'paidFees'],[controller,'HOLD'],[multi,'getChainId'],[multi,'getCurrentBlockTimestamp'],
   [controller,'base'],[controller,'usd'],[controller,'pool'],[controller,'mandate'],[pool,'base'],[pool,'usd'],[pool,'treasury'],
   [pool,'hedgeMandate'],[pool,'proofs'],[mandate,'vault'],[proofs,'vault'],[pins.beacon,'implementation'],
   [base,'decimals'],[usd,'decimals'],[pool,'available',base],[pool,'available',usd],[pool,'paused']]
  if(account)list.push([base,'balanceOf',account],[usd,'balanceOf',account],[base,'allowance',account,controller],[usd,'allowance',account,controller])
  const extra=list.length
  if(isModern(c))list.push([controller,'review'],[c.review,'controller'],[controller,'priceCeiling'],
   [controller,'independentAccount'],[mandate,'account'],[mandate,'marketId'],[pool,'recoveryAdmin'],
   [pool,'guardian'],[controller,'guardian'],[mandate,'operator'],[controller,'validThrough'],
   [pool,'reporter'],[pool,'verifier'],[mandate,'witness'],[mandate,'reconciler'])
  const entries=list.map(([to,fn,...args])=>[to,abi.encodeFunctionData(fn,args)])
  const [h,[,values],wrap,beacon]=await Promise.all([header(raw,tag),call(raw,multi,'aggregate',[entries],tag),
   raw('eth_getStorageAt',[base,pins.wrapSlot,tag]),raw('eth_getStorageAt',[usd,pins.beaconSlot,tag]),
   ...targets.map(async([to,hash])=>check(E.keccak256(await raw('eth_getCode',[to,tag]))===hash,'CODE'))])
  check(h.number===tag&&L.validHash(h.hash)&&values.length===list.length&&BigInt(wrap)===BigInt(pins.wrapper)&&BigInt(beacon)===BigInt(pins.beacon),'PROXY')
  const out=list.map(([,fn],i)=>abi.decodeFunctionResult(fn,values[i]))
  const get=i=>out[i][0],time=BigInt(h.timestamp)
  let currentRoles=true,validThrough=0n
  if(isModern(c)){
   check([c.review,controller,BigInt(c.priceCeiling),c.independentAccount,c.independentAccount,c.marketId,c.inert,
     c.guardian,c.guardian,E.ZeroAddress].every((v,i)=>get(extra+i)===v),'PUBLIC_BINDINGS')
   validThrough=get(extra+10)
   check(!get(2)||(get(2)<=BigInt(c.priceCeiling)&&validThrough>=time&&validThrough<=time+15n),'OPENING')
   // Recovery blocks new deposits until the updated roles are pinned.
   // Withdrawals remain independent of the four signing services.
   currentRoles=[c.reporter,c.verifier,c.witness,c.reconciler].every((v,i)=>get(extra+11+i)===v)
  }
  check([isModern(c)?get(2):BigInt(c.bootstrapPrice),get(3),get(4),isModern(c)?0n:3600n,99901n,time,base,usd,pool,mandate,base,usd,controller,mandate,proofs,pool,pool,pins.usdc,18n,6n]
   .every((v,i)=>v===get(i+2)),'BINDINGS')
  const [version,supply,b,q,fees,providers,capB,capQ,canJoin,canExit]=out[0]
  const s={version,supply,b,q,fees,providers,capB,capQ,canJoin:canJoin&&currentRoles,canExit,currentRoles,validThrough,
   user:out[1].toObject(),account,controller,bootstrapPrice:get(2),totalFees:get(3),paid:get(4),
   free:[get(22),get(23)],paused:get(24),wallet:account?[get(25),get(26)]:null,allowance:account?[get(27),get(28)]:null,tag,time,hash:h.hash}
  fresh(s)
  check(s.user.shares<=s.supply&&s.user.assets0<=s.b&&s.user.assets1<=s.q&&s.paid+s.fees===s.totalFees&&s.free[0]<=s.b&&s.free[1]<=s.q&&
   (await header(raw,tag)).hash===h.hash,'SOLVENCY')
  return s
 })
}
async function preview(rs,s,v){
 const join=v.kind==='join',wanted=[v.shares,v.amount0,v.amount1]
 const actual=await both(rs,async raw=>Array.from(await call(raw,s.controller,join?'previewJoin':'previewExit',
  join?[v.amount0,v.amount1]:[s.account,v.shares],s.tag)))
 check(encode(actual)===encode(join?wanted:[v.amount0,v.amount1,v.fee]),'PREVIEW')
}
function projected(q,s){
 check(q.chain===99901&&L.validHash(q.hash)&&BigInt(q.block)>=BigInt(s.tag)&&
  (BigInt(q.block)!==BigInt(s.tag)||q.hash===s.hash),'GAS_BLOCK')
 check(BigInt(q.limit)>=BigInt(q.estimate)&&BigInt(q.price)>0n&&BigInt(q.maxFee)>=BigInt(q.price)&&
  BigInt(q.estimate)*BigInt(q.price)===BigInt(q.projected)&&BigInt(q.limit)*BigInt(q.maxFee)===BigInt(q.ceiling),'GAS_QUOTE')
 const fields=q.legacy?{gas:E.toQuantity(q.limit),gasPrice:E.toQuantity(q.maxFee)}:
  {gas:E.toQuantity(q.limit),maxFeePerGas:E.toQuantity(q.maxFee),maxPriorityFeePerGas:E.toQuantity(q.priority)}
 return {model:q.legacy?'Legacy':'EIP-1559',fields,estimated:q.estimate,expectedWei:q.projected,
  worstWei:q.ceiling,priceWei:q.price,priceCap:q.maxFee,quote:q}
}
async function simulate(rs,s,p){
 fresh(s)
 check(rs.length===2&&p.tx.value==='0x0'&&p.tx.from===s.account&&p.version===s.version,'SCOPE')
 const [q,x]=await Promise.all([Gas.quote({chain:99901,rpc:rs,tx:p.tx}),Promise.all(rs.map(async raw=>{
  const [output,balance,nonce,confirmed,h]=await Promise.all([
   raw('eth_call',[p.tx,'latest']),raw('eth_getBalance',[s.account,'latest']),
   raw('eth_getTransactionCount',[s.account,'pending']),raw('eth_getTransactionCount',[s.account,'latest']),header(raw,s.tag)])
  check(h.hash===s.hash&&nonce===confirmed,'PENDING')
  check(output==='0x'||p.name==='approve'&&abi.decodeFunctionResult('approve',output)[0],'SIMULATION')
  return {output,nonce,balance}
 }))])
 check(x[0].output===x[1].output&&x[0].nonce===x[1].nonce,'RPC_MISMATCH')
 const balance=min(...x.map(r=>BigInt(r.balance))),fees=projected(q,s)
 check(balance>=BigInt(fees.worstWei),'GAS_BALANCE')
 fresh(s)
 return {...p,fees,nonce:x[0].nonce,balance,time:s.time}
}
// Reviewed maxima belong to one exact action, nonce and account.
// Only the freshly simulated and bounded fee fields reach the provider.
function recheck(review,p){
 fresh(p)
 check(review.nonce===p.nonce&&review.name===p.name&&review.version===p.version&&
  encode(review.tx)===encode(p.tx)&&review.deadline===p.deadline&&p.time+20n<p.deadline,'CHANGED')
 Gas.within(review.fees.quote,p.fees.quote)
 check(p.balance>=BigInt(p.fees.worstWei),'GAS_BALANCE')
 return {...p,fees:{...p.fees,review:review.fees.quote}}
}
function journal(storage,c,account){
 const key=['lp2311',c.chain,c.controller,account].join('/')
 const rows=()=>{
  const data=JSON.parse(storage.getItem(key)||'[]')
  check(Array.isArray(data)&&data.every(r=>r.chain===c.chain&&r.controller===c.controller&&r.tx?.from===account&&
   (r.hash===null||L.validHash(r.hash))&&[c.controller,...V.tokens].includes(r.tx.to)),'HISTORY')
  return data
 }
 const put=list=>storage.setItem(key,encode(list))
 const pending=()=>rows().find(r=>!r.included)
 function save(r){put([r,...rows().filter(a=>a.nonce!==r.nonce&&(!r.hash||a.hash!==r.hash))])}
 function reserve(p){
  check(!pending()&&!rows().some(r=>BigInt(r.nonce)>=BigInt(p.nonce)),'PENDING')
  const row={nonce:p.nonce,tx:p.tx,hash:null,v:p.v,kind:p.name,fees:p.fees,created:Date.now(),chain:c.chain,controller:c.controller}
  save(row);return row
 }
 return {rows,pending,save,reserve,reject:r=>put(rows().filter(a=>a.nonce!==r.nonce||a.hash))}
}
async function submit({wallet,valid,j,review,p:latest,handoff}){
 check(valid()&&!j.pending(),'CHANGED')
 const p=recheck(review,latest)
 const tx=Gas.apply(p.tx,p.fees.quote)
 check(['from','to','value','data'].every(k=>tx[k]===p.tx[k]),'SCOPE')
 const r=j.reserve(p)
 try{
  const h=await handoff(wallet,{method:'eth_sendTransaction',params:[{...tx,chainId:E.toQuantity(99901),nonce:p.nonce}]})
  check(L.validHash(h),'UNKNOWN')
  j.save({...r,hash:h})
  return h
 }catch(e){
  if(+e.code===4001)j.reject(r)
  throw e
 }
}
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase()
function receiptEvent(row,r){
 const {tx,hash,controller,kind}=row
 const events=(to,event)=>r.logs.filter(l=>!l.removed&&same(l.address,to)&&same(l.transactionHash,hash)&&same(l.blockHash,r.blockHash)
  &&l.topics[0]===abi.getEvent(event).topicHash).map(l=>abi.parseLog(l).args)
 if(kind==='approve'){
  const [spender,amount]=abi.decodeFunctionData('approve',tx.data)
  const list=events(tx.to,'Approval')
  check(V.tokens.includes(tx.to)&&spender===controller&&list.length===1&&list[0][0]===tx.from&&list[0][1]===controller&&list[0][2]===amount,'APPROVAL')
  return {token:tx.to,amount:String(amount)}
 }
 const join=kind==='join'
 check((join||kind==='exit')&&tx.to===controller,'SCOPE')
 const list=events(controller,join?'Joined':'Exited')
 check(list.length===1&&list[0].user===tx.from,'EVENT')
 const [user,n,b,q,fee=0n]=list[0]
 const args=abi.decodeFunctionData(kind,tx.data)
 check(join?args[0]===b&&args[1]===q&&args[2]===n:args[0]===n&&args[1]===b&&args[2]===q,'TERMS')
 for(const [i,token] of V.tokens.entries()){
  const amount=events(token,'Transfer').reduce((sum,[from,to,value])=>sum+(to===user?value:0n)-(from===user?value:0n),0n)
  check(amount===(join?-1n:1n)*(i?q+fee:b),'DELTA')
 }
 return {shares:String(n),amount0:String(b),amount1:String(q),fee:String(fee)}
}
async function receipt(rs,row,hash=row.hash,eventReader=receiptEvent){
 check(L.validHash(hash),'HASH')
 const proof=await Promise.all(rs.map(async raw=>{
  const [chain,tx,r]=await Promise.all([raw('eth_chainId'),raw('eth_getTransactionByHash',[hash]),raw('eth_getTransactionReceipt',[hash])])
  check(BigInt(chain)===99901n,'NETWORK')
  if(!tx&&!r&&row.hash===hash)return null
  L.match(row,tx,hash)
  if(!r)return null
  check(['0x1','0x0'].includes(r.status)&&same(r.from,row.tx.from)&&same(r.to,row.tx.to)&&same(r.transactionHash,hash)&&
   L.validHash(r.blockHash)&&r.blockHash===tx.blockHash&&r.blockNumber===tx.blockNumber,'RECEIPT')
  const [h,f]=await Promise.all([header(raw,r.blockNumber),header(raw,'finalized').catch(()=>null)])
  check(h.hash===r.blockHash&&same(h.transactions[Number(r.transactionIndex)],hash),'REORG')
  const event=r.status==='0x1'?eventReader({...row,hash},r):null
  const cost=await Fees.verify(raw,{...row,hash},tx,r,h).catch(()=>null)
  const gas=cost&&{
   ...cost,estimated:row.fees.estimated,projected:row.fees.expectedWei,ceiling:row.fees.worstWei,
   reviewed:row.fees.review?.ceiling||row.fees.worstWei,
   deltaWei:String(BigInt(cost.chargedWei)-BigInt(row.fees.expectedWei)),
   deviation:cost.deviation||BigInt(cost.chargedWei)>BigInt(row.fees.worstWei)||
    BigInt(tx.maxPriorityFeePerGas||0)>BigInt(row.fees.fields.maxPriorityFeePerGas||0)
  }
  const final=!!f&&BigInt(f.number)>=BigInt(r.blockNumber)&&L.validHash(f.hash)&&(await header(raw,f.number)).hash===f.hash
  check((await header(raw,r.blockNumber)).hash===r.blockHash,'REORG')
  return {event,block:h.number,blockHash:h.hash,time:Number(h.timestamp)*1000,reverted:r.status==='0x0',final,gas}
 }))
 const [a,b]=proof
 if(!a&&!b)return {...row,hash,included:false,finalized:false,block:null,event:null,gas:null,cost:null}
 check(a&&b&&a.blockHash===b.blockHash&&a.block===b.block&&a.reverted===b.reverted&&a.time===b.time&&encode(a.event)===encode(b.event),'RPC_MISMATCH')
 const gas=encode(a.gas)===encode(b.gas)?a.gas:null
 return {...row,...a,hash,gas,cost:gas?.chargedWei||null,included:true,finalized:a.final&&b.final}
}
module.exports={C,V,projected,abi,check,enabled,input,join,maximum,exit,plan,encode,readers,snapshot,preview,simulate,recheck,journal,submit,receiptEvent,receipt}
