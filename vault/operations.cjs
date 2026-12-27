'use strict'
// V4 manual operations. No account access or signing in this module.
const {Interface,ZeroAddress,getAddress,parseUnits,formatUnits,keccak256,toQuantity,toBeHex,id}=require('ethers')
const pin=require('./forge-build.json')
const {verify,prepare}=require('./manifest.cjs')
const {snapshot}=require('./snapshot.cjs')
const reserves=require('./reserve-preview.cjs')
const erc=new Interface(['function approve(address,uint256) returns(bool)','function balanceOf(address) view returns(uint256)',
 'function allowance(address,address) view returns(uint256)','event Approval(address indexed owner,address indexed spender,uint256 value)'])
const wrapper=new Interface(['function deposit() payable','function withdraw(uint256)','event Transfer(address indexed from,address indexed to,uint256 value)'])
const slot=toBeHex(BigInt(id('eip1967.proxy.implementation'))-1n,32)
async function verifyWrap(s,tag){
 const token=s.c.wrapped
 ensure(token===s.base.token&&s.c.family==='Elysium','Unverified wrapper.')
 const [proxy,word]=await Promise.all([s.raw('eth_getCode',[token,tag]),s.raw('eth_getStorageAt',[token,slot,tag])])
 ensure(keccak256(proxy)==='0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353'&&
  /^0x0{24}[a-f0-9]{40}$/i.test(word),'Unverified WHYPE proxy.')
 const implementation=getAddress('0x'+word.slice(-40))
 ensure(keccak256(await s.raw('eth_getCode',[implementation,tag]))==='0x5c8bd8778c99ee1d97fcf871bc2888edc3300657713f7f4fe608e05ce8e7b01f',
  'WHYPE implementation changed. Verify the new release.')
 return implementation
}
async function wrap(s,from,n){
 ensure((from===s.treasury||s.plan&&getAddress(from)!==ZeroAddress)&&n>0n&&n<=uint128,s.plan?'Connect a verified wallet and enter the HYPE amount.':'Connect the Treasury and enter the HYPE amount.')
 const implementation=await verifyWrap(s,s.b.tag)
 return {kind:'wrap',tx:{from,to:s.base.token,data:wrapper.encodeFunctionData('deposit'),value:toQuantity(n)},implementation,
  detail:{Effect:'Wrap native HYPE in this wallet only. No AMM deposit, token approval or market activation.',
   Receive:fmt(n)+' WHYPE',Recipient:from,Implementation:implementation}}
}
async function unwrap(s,from,n){
 ensure((from===s.treasury||s.plan&&getAddress(from)!==ZeroAddress)&&n>0n&&n<=uint128,s.plan?'Connect a verified wallet and enter the WHYPE amount.':'Connect the Treasury and enter the WHYPE amount.')
 const [implementation,w]=await Promise.all([verifyWrap(s,s.b.tag),wallet(s,'base',from,false)])
 ensure(w.balance>=n,'Insufficient wallet balance.')
 return {kind:'unwrap',tx:{from,to:s.base.token,data:wrapper.encodeFunctionData('withdraw',[n]),value:'0x0'},implementation,
  detail:{Effect:'Burn WHYPE in this wallet and release native HYPE. AMM reserves are unchanged.',
   Receive:fmt(n)+' HYPE',Recipient:from,Implementation:implementation}}
}
const abi=new Interface(pin.contracts[Object.keys(pin.contracts).find(k=>k.endsWith(':BalancaAMM'))].abi)
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}
const uint128=(1n<<128n)-1n
const min=(...xs)=>xs.reduce((a,b)=>a<b?a:b)
const abs=x=>x<0n?-x:x
const fmt=(n,d=18)=>formatUnits(n,d)
function amount(text,dp){
 const raw=String(text).trim().replace(',','.')
 ensure(raw.length<70&&/^\d+(?:\.\d+)?$/.test(raw)&&(raw.split('.')[1]?.length||0)<=dp,'Enter a positive amount with up to '+dp+' decimals.')
 const n=parseUnits(raw,dp)
 ensure(n>0n&&n<=uint128,'Amount must be positive and fit uint128.')
 return n
}
const Fees=require('./fees234.cjs')
const {fresh,readProjection,fields}=require('./verified-v5.cjs')
async function prefill(call,block,c,rows,build){
 const {address,codeHash}=require('../automation/group.cjs')
 const {aggregate}=require('../worker/aggregate.mjs')
 const code=await call('eth_getCode',[address,block.tag])
 if(code==='0x')return [] // direct pinned reads on a chain without Multicall3
 ensure(keccak256(code)===codeHash,'Unrecognized Multicall3')
 const entries=[]
 for(const row of rows){
  const i=new Interface(build.contracts[row.contract].abi)
  const add=(k,args=[])=>entries.push([row.address,i.encodeFunctionData(k,args)])
  if(row.contractName==='BalancaAMM'){
   for(const k of ['base','usd','treasury','guardian','reporter','verifier','target','maxSize','unit','hedgeMandate','dailyVolume',...fields])add(k)
   for(const t of [c.wrapped,c.usdc]){
    entries.push([t,'0x313ce567'])
    for(const k of ['ledger','available','reconcile'])add(k,[t])
   }
  }else for(const k of ['vault','account','reconciler','marketId','MAX_AGE',...riskFields])add(k)
 }
 const data=await aggregate((m,p)=>m==='eth_getCode'&&p[0]===address&&p[1]===block.tag?code:call(m,p),block,entries)
 return entries.map((e,i)=>[...e,data[i]])
}
async function open(registry,c,signal,manifest,progress=()=>{}){
 ensure(c.wrapped&&c.usdc,'Verify the token pair first.')
 if(manifest?.v5===true){
  const A=require('./atomic232.cjs')
  ensure(A.selected(c)&&manifest===await A.release(c,signal),'V5 deployment selection changed.')
  return A.open(registry,c,signal,manifest)
 }
 const session=await snapshot(registry,c,signal,manifest,pin,progress,prefill)
 const {block:b,call}=session
 try{
  const contracts=await verify(manifest,c,call,pin,b)
  const {BalancaAMM:a,HedgeMandate:h}=contracts
  ensure(h&&a.values.hedgeMandate===h.address,'Verify the bound V4 pair.')
  ensure((await a.read('unit'))[0]===10n**18n,'WHYPE decimals changed.')
  const s={c,contracts,a,h,b,call,raw:registry.rpc(c,signal,undefined,'verify'),...a.values}
  await Promise.all(fields.map(async k=>{s[k]=(await a.read(k))[0]}))
  await Promise.all(['base','quote'].map(async side=>{
   const token=side==='base'?c.wrapped:c.usdc
   const [[reserves,committed,hedge,fees],[available],[actual,tracked]]=await Promise.all(['ledger','available','reconcile'].map(k=>a.read(k,[token])))
   ensure(available===reserves-committed-hedge&&tracked===reserves+fees,'Invalid reserve accounting.')
   s[side]={token,reserves,available,committed,hedge,fees,actual,tracked,symbol:side==='base'?'WHYPE':'USDC',dp:side==='base'?18:6}
  }))
  await Promise.all(['position','positionAt','marginFresh','nativeAligned','marginDeficit','minMargin'].map(async k=>{s[k]=(await h.read(k))[0]}))
  session.accept()
  return s
 }catch(e){session.close();throw e}
}
// Memoize only identical, independently verified V5 block snapshots.
// Never share across RPC sessions, fallback/latest reads or accounts.
const pinnedReads=new WeakMap()
async function wallet(s,side,owner,allowanceNeeded=true){
 if(!s.plan||s.c?.chain!==99901||!/^0x[0-9a-f]{64}$/i.test(s.b?.hash)||!/^0x[0-9a-f]+$/i.test(s.b?.tag)||!s[side])return loadWallet(s,side,owner,allowanceNeeded)
 let cache=pinnedReads.get(s)
 if(!cache){cache=new Map();pinnedReads.set(s,cache)}
 const key=[s.b.hash,s.b.tag,s.a.address,side,s[side].token,getAddress(owner),allowanceNeeded].join(':')
 if(!cache.has(key))cache.set(key,loadWallet(s,side,owner,allowanceNeeded).catch(e=>{cache.delete(key);throw e}))
 return {...await cache.get(key)}
}
async function loadWallet(s,side,owner,allowanceNeeded){
 const from=getAddress(owner),v=s[side]
 ensure(from!==ZeroAddress&&['base','quote'].includes(side),'Choose an asset and connect your wallet.')
 const cached=s.pinnedFunds
 if(cached&&allowanceNeeded&&cached.from===from&&cached.side===side&&cached.token===v.token&&
   cached.hash===s.b.hash&&cached.tag===s.b.tag&&s.b.tag!=='latest')
  return {balance:cached.balance,allowance:cached.allowance,from}
 const read=async(k,args)=>erc.decodeFunctionResult(k,await s.call('eth_call',[{to:v.token,data:erc.encodeFunctionData(k,args)},s.b.tag]))[0]
 const [balance,allowance]=await Promise.all([read('balanceOf',[from]),allowanceNeeded?read('allowance',[from,s.a.address]):null])
 return {balance,allowance,from}
}
function maximum(s,side,action,balance){
 const v=s[side],base=side==='base'
 const n=action==='deposit'?min(balance,uint128-v.reserves,base?min(s.maxInventory,s.maxGrossExposure)-v.reserves:uint128):
  min(v.available,base?v.reserves-s.minInventory:v.available)
 return n>0n?n:0n
}
function permission(s,from,action){
 if(!from)return 'Connect a wallet on '+s.c.name+'.'
 if(action==='pause')return ![s.treasury,s.guardian].includes(from)?'Treasury or Guardian required.':s.paused?'Market is already paused.':''
 if(action!=='swap'&&from!==s.treasury)return 'Treasury wallet required.'
 if(action==='resume')return !s.paused?'Market is already open.':s.proposedTreasury!==ZeroAddress?'Pending Treasury rotation.':''
 if(action==='setLimits')return !s.paused?'Pause before changing configuration.':''
 return s.paused?'Paused · Treasury must resume the market first.':''
}
function preview(s,side,action,w,n){
 const v=s[side],sign=action==='deposit'?1n:-1n
 ensure(v&&['deposit','withdraw'].includes(action)&&n>0n&&n<=uint128,'Invalid reserve request.')
 const inventory=s.base.reserves+(side==='base'?sign*n:0n)
 const ceiling=maximum(s,side,action,w.balance)
 const reason=permission(s,w.from,action)||(v.actual<v.tracked?'Reserve deficit.':
  action==='deposit'&&w.balance<n?'Insufficient wallet balance.':
  n>ceiling?(action==='withdraw'&&n>v.available?'Committed or unavailable reserves.':'Inventory or reserve limit.'):'')
 return {reason,ceiling,inventory,delta:inventory-s.target,after:v.reserves+sign*n,walletAfter:w.balance-sign*n,
  residual:s.marginFresh&&s.nativeAligned&&s.positionAt>0n&&s.b.time/1000<=Number(s.positionAt+300n)?inventory+s.position:null,
  approval:action==='deposit'&&w.allowance<n}
}
function manual(s,from,action,params=[]){
 const reason=permission(s,from,action)
 ensure(!reason,reason)
 ensure(['resume','pause','setLimits'].includes(action),'Unsupported administration.')
 if(action==='setLimits'){
  const [floor,cap,gross,skew,daily]=params
  ensure(params.length===5&&params.every(x=>typeof x==='bigint'&&x>=0n)&&floor<=s.target&&s.target<=cap&&cap<=gross&&skew>0n&&daily>=s.maxSize,'Invalid market limits.')
  ensure(!s.base.reserves||(floor<=s.base.reserves&&s.base.reserves<=cap),'Current inventory outside proposed limits.')
 }
 const detail=action==='resume'?'Opens Treasury deposits, withdrawals and earmarking. Swaps still require a valid quote and risk checks. No change to automation or emergency stop.':
  action==='pause'?'Stops swaps, deposits, earmarking and withdrawals. Pending transactions can still execute before inclusion.':
  'Changes risk limits while paused. The market stays paused.'
 return {kind:action,detail:{Effect:detail,...(action==='setLimits'?{Current:[s.minInventory,s.maxInventory,s.maxGrossExposure,s.maxSkew,s.dailyVolumeLimit].map(x=>fmt(x)).join(' / '),
  'Floor / ceiling / gross / skew / daily · WHYPE':params.map(x=>fmt(x)).join(' / ')}:{})},
  tx:{from,to:s.a.address,data:s.a.iface.encodeFunctionData(action,params),value:'0x0'}}
}
function approval(s,from,v,allowance,required){
 ensure(allowance<required,'Allowance already sufficient.')
 const n=allowance===0n?required:0n
 return {kind:'approve',tx:{from,to:v.token,data:erc.encodeFunctionData('approve',[s.a.address,n]),value:'0x0'},
  detail:{Token:v.symbol,Spender:s.a.address,Allowance:fmt(n,v.dp),Effect:n?'Exact approval only. Review transfer separately.':'Reset allowance to zero. Approve separately.'}}
}
async function reserve(s,from,side,action,n,approve){
 const w=await wallet(s,side,from,action==='deposit'),p=preview(s,side,action,w,n),v=s[side]
 if(approve&&s.plan){
  ensure(from===s.treasury&&action==='deposit'&&p.approval&&n<=p.ceiling,'Review amount, wallet balance and Treasury permission.')
  return approval(s,from,v,w.allowance,n)
 }
 ensure(!p.reason,p.reason)
 if(approve){
  ensure(action==='deposit'&&p.approval,'Approval is only for an insufficient deposit allowance.')
  return approval(s,from,v,w.allowance,n)
 }
 ensure(!p.approval,'Approval required.')
 fresh(s)
 const q=await reserves.quote(s.a,s.b,s.call,{action,token:v.token,amount:n,from})
 return {kind:action,tx:q.request,detail:{Amount:fmt(n,v.dp)+' '+v.symbol,Asset:v.token,
  'Reserve before / after':fmt(v.reserves,v.dp)+' / '+fmt(p.after,v.dp),'Wallet after':fmt(p.walletAfter,v.dp),
  'Inventory after':fmt(p.inventory)+' WHYPE','Hedge trade':'None','Projected net HYPE':p.residual==null?'Unavailable':fmt(p.residual)}}
}
function cutoff(block,market,reference,prior=Infinity){
 const t=Math.min(Number(market)+30,Number(reference)+30,Math.floor(block.time/1000)+30,prior)
 ensure(Number.isSafeInteger(t)&&t*1000>block.time,'Quote expired. Waiting for fresh on-chain prices.')
 return t
}
async function trade(s,from,buy,size,prior){
 const reason=permission(s,from,'swap');ensure(!reason,reason)
 const side=buy?'quote':'base',v=s[side],out=buy?s.base:s.quote
 const [m,[rt],[ref]]=await Promise.all([s.a.read('market'),s.a.read('referenceTime'),s.a.read('referencePrice')])
 const deadline=cutoff(s.b,m.time,rt,prior)
 const [q,w]=await Promise.all([prepare(s.contracts,s.b,buy,String(size),from,deadline),wallet(s,side,from)])
 const until=deadline*1000
 const args=s.a.iface.decodeFunctionData('swap',q.data)
 const [price]=await s.a.read('quote',[buy,size])
 const mid=(m.oracle+m.mark)/2n
 ensure(mid>0n&&price.input===q.maxInput&&price.output===q.minOutput&&args.version===s.revision,'Quote changed.')
 const detail={Direction:v.symbol+' → '+out.symbol,Input:fmt(q.maxInput,v.dp)+' '+v.symbol,
  'Reference price':fmt(ref,6)+' USDC','Available reserve':fmt(out.available,out.dp)+' '+out.symbol,
  'Market status':'Open · V4','Estimated receive':fmt(q.minOutput,out.dp)+' '+out.symbol,
  'Min received':fmt(q.minOutput,out.dp)+' '+out.symbol,'Pool fee':fmt(price.fee,6)+' USDC',
  'Contract price':fmt(price.price,6)+' USDC','Price impact vs mid':fmt(abs(price.price-mid)*1000000n/mid,4)+'%','Slippage':'0% · exact V4 quote',
  Balance:fmt(w.balance,v.dp),Allowance:fmt(w.allowance,v.dp),'Swap nonce':args.nonce,
  'Market / reference UTC':[m.time,rt].map(t=>new Date(Number(t)*1000).toISOString().slice(11,19)).join(' / '),
  Deadline:new Date(q.deadline*1000).toISOString(),'Quote valid until':new Date(until).toISOString()}
 return {kind:'swap',until,tx:{from,to:q.to,data:q.data,value:q.value},detail,required:q.maxInput,v,w}
}
async function simulate(s,plan){
 fresh(s)
 const {tx,kind}=plan
 const [out,gas,price,balance,nonce,header]=await Promise.all([
  s.raw('eth_call',[tx,'latest']),s.raw('eth_estimateGas',[tx]),s.raw('eth_gasPrice'),
  s.raw('eth_getBalance',[tx.from,'latest']),s.raw('eth_getTransactionCount',[tx.from,'pending']),
  s.raw('eth_getBlockByNumber',[s.b.tag,false])])
 ensure(header?.hash===s.b.hash&&header.number===s.b.tag,'Checkpoint changed.')
 ensure(kind==='approve'?out==='0x'||erc.decodeFunctionResult('approve',out)[0]:
  kind==='swap'?/^0x[0-9a-f]{64}$/i.test(out):out==='0x','Unexpected simulation result.')
 ensure(kind==='wrap'||BigInt(tx.value)===0n,'Unexpected native value.')
 ensure(BigInt(gas)>0n&&BigInt(price)>0n&&BigInt(balance)>=BigInt(gas)*BigInt(price)+BigInt(tx.value),'Insufficient native gas balance.')
 ensure(/^0x[0-9a-f]+$/i.test(nonce),'Invalid pending nonce.')
 fresh(s)
 const fees=s.plan?Fees.estimate(gas,price,header,balance,tx.value):null
 return {...plan,...(fees?{fees}:{}),gas,price,balance,nonce,simulation:out,chain:s.c.chain,amm:s.a.address,revision:String(s.revision),block:s.b}
}
// Recompute the public reserve projection after inclusion while the finalized index catches up.
function project(x,m,now=Date.now()){
 if(!x||!m||m.chain!==x.chain||!x.market||m.address!==x.market.address||m.account!==x.market.account||
  m.height<=x.market.height||m.stamp>now+2000)return x
 const market={...m,historical:now-m.stamp>=30000}
 const nav=!m.base.reserves?m.quote.reserves:x.freshInfo&&x.mark?m.base.reserves*x.mark/10n**30n+m.quote.reserves:null
 const risk=require('../automation/exposure.cjs').explain(m.base.reserves,m.target,x.position,x.free,m.minimum,m.paused)
 return {...x,market,risk,nav,finalityLag:null}
}
module.exports={cutoff,unwrap,wrap,verifyWrap,wrapper,slot,project,readProjection,open,wallet,amount,maximum,preview,permission,manual,reserve,trade,approval,simulate,fresh,erc,abi,ensure,fmt}
