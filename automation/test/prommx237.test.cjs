'use strict'
const test=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs')
const R=require('../activation21/route237.cjs'),{calibrate}=require('../activation21/risk237.cjs')
const T=require('../../vault/margin-transfer237.cjs'),UI=require('../../vault/margin-ui237.cjs')
const Op=require('../v5/operator237.cjs'),P=require('../v5/runtime234.cjs').plans()
const {permit}=require('../v5/permit234a.cjs')
const {valuation}=require('../../vault/valuation237.cjs')
const now=1800000000000,h='0x'+'ab'.repeat(32),other='0x'+'12'.repeat(32)
const u=10n**18n,amt=10000000n
test('PROMMX identities keep the original V5 plan, chain and EIP712 domain',()=>{
 for(const network of ['mainnet','testnet']){
  const p=P[network],r=R.scope(network)
  A.equal(r.plan,p.planHash);A.equal(r.user,p.roles.account);A.equal(r.amm,p.amm)
  A.deepEqual(permit(p,{},{}).domain,{name:'Balanca.Operations',version:'5',chainId:r.chain,verifyingContract:p.amm})
  A.equal(r.source,p.source.chain)
 }
 A.notEqual(R.scope('testnet').token.address,R.scope('mainnet').token.address)
 A.throws(()=>R.scope('other'),/WRONG_NETWORK/)
})
test('Hosted branding and margin UI do not introduce D1 or authority on the Preview',()=>{
 const b=fs.readFileSync('worker/build.cjs','utf8')
 A.match(b,/PUBLIC_PROOFS_ONLY/);A.match(b,/ISOLATED_PREVIEW_NO_ADMIN_WRITES/)
 A.match(fs.readFileSync('worker/about237.html','utf8'),/Intelligent Liquidity\. Autonomous Execution\./)
 A.match(fs.readFileSync('index.html','utf8'),/Add Hedge Margin/)
 A.doesNotMatch(fs.readFileSync('worker/margin237.mjs','utf8'),/PRIVATE_KEY|INSERT INTO|\.signTypedData/)
})
test('6 decimal USDC amount uses integer units',()=>{
 A.equal(R.quantity('10,000001'),amt+1n);A.equal(R.quantity('0.000001'),1n)
 for(const n of ['-1','0','1.','0.0000001','1e6','1,234.56',' 1',''])A.throws(()=>R.quantity(n))
})
function sample(network){
 const r=R.scope(network)
 const a={chain:r.chain,account:r.user,plan:r.plan,hyper:r.source,verified:true,mode:'default',registered:true,
  at:now,l1At:now,free:'0',perp:'0',maintenance:'0',equity:'0',used:'0'}
 const v={block:{timestamp:now/1000},balance:amt,native:1n,exists:true,allowance:0n}
 const intent=(op={},b={},control=true,from=r.treasury)=>R.intent(r,from,amt,{...a,...op},{...v,...b},control,now)
 const state={account:r.user,treasury:r.treasury,amm:r.amm,mandate:r.mandate,operator:'0',minMargin:r.min}
 return {a,v,r,state,intent}
}
for(const network of ['mainnet','testnet']){
 const {a,r,state,intent}=sample(network)
 test(network+' funding addresses and projected margin stay independent',()=>{
  A.equal(UI.view(r,state,a).gap,amt)
  A.equal(UI.view(r,state,{...a,free:String(amt+1n)}).gap,0n)
  A.equal(UI.view(r,{...state,amm:r.user},a).floor,undefined)
  A.equal(UI.view(r,state,{...a,verified:false}).gap,undefined)
  A.equal(UI.fresh({...a,at:Date.now()-15001,l1At:Date.now()}),false)
  const approval=intent(),deposit=intent({},{allowance:amt})
  A.equal(approval.tx.to,r.token.address);A.equal(approval.kind,'approve')
  A.deepEqual([...R.abi.decodeFunctionData('approve',approval.tx.data)],[r.wallet.address,amt])
  A.equal(deposit.kind,'deposit');A.equal(deposit.net,String(amt));A.equal(deposit.tx.to,r.wallet.address)
  A.deepEqual([...R.abi.decodeFunctionData('depositFor',deposit.tx.data)],[r.user,amt,0n])
  A.equal(intent({},{},false,r.user).account,r.user)
 })
 for(const [code,x,y,z] of [
  ['ACCOUNT_NOT_READY',{registered:false}],['ACCOUNT_NOT_READY',{mode:'unifiedAccount'}],
  ['ACCOUNT_NOT_READY',{},{exists:false}],['UNVERIFIED_MARGIN',{account:r.treasury}],
  ['UNVERIFIED_MARGIN',{hyper:r.chain}],['UNVERIFIED_MARGIN',{plan:other}],
  ['STALE_SOURCE',{at:now-15000}],['STALE_SOURCE',{l1At:now+1501}],
  ['VERIFY_ACCOUNT_CONTROL',{},{},false],['INSUFFICIENT_BALANCE',{},{balance:amt-1n}],
  ['INSUFFICIENT_GAS',{},{native:0n}],['RESET_PARTIAL_ALLOWANCE',{},{allowance:1n}]
 ])test(network+' '+code+' '+JSON.stringify([x,y],(_,v)=>typeof v==='bigint'?String(v):v),()=>{
  A.throws(()=>intent(x,y,z),new RegExp(code))
 })
 const item={...intent({},{allowance:amt}),hash:h,nonce:1,at:now,id:other,includedAt:now-5000,finalized:true,confirmed:true}
 test(network+' reorg, wrong token, wrong method, failed transfer and Spot fallback cannot prove Perps',()=>{
  const log=(address,event,values)=>({address,transactionHash:h,blockHash:other,...R.abi.encodeEventLog(event,values)})
  const logs=[log(r.token.address,'Transfer',[r.treasury,r.wallet.address,amt]),
   log(r.wallet.address,'Transfer',[r.wallet.address,r.token.address,amt]),log(r.wallet.address,'SendAsset',[r.user,amt*100n,0])]
  const block={hash:other,number:'0x1',transactions:[h]}
  const tx={hash:h,blockHash:other,blockNumber:'0x1',chainId:r.source,nonce:1,...item.tx,input:item.tx.data}
  const receipt={transactionHash:h,from:tx.from,to:tx.to,blockHash:other,blockNumber:'0x1',transactionIndex:'0x0',status:'0x1',logs}
  const verify=(t={},q={},b={})=>R.checkReceipt(r,item,{...tx,...t},{...receipt,...q},{...block,...b})
  A.equal(verify(),true)
  A.equal(verify({},{status:'0x0'}),false)
  for(const t of [{chainId:r.chain},{input:'0x'},{nonce:5},{from:r.user},{value:'0x1'}])A.throws(()=>verify(t),/MISMATCH/)
  A.throws(()=>verify({},{},{transactions:[other]}),/MISMATCH/)
  A.throws(()=>verify({},{logs:[{...logs[0],address:r.amm},...logs.slice(1)]}),/TOKEN_EVENT/)
  A.throws(()=>verify({},{logs:logs.slice(0,2)}),/PERPS_COMMAND/)
  A.throws(()=>verify({},{logs:[logs[0],{...logs[1],removed:true},logs[2]]}),/FORWARDING/)
 })
 test(network+' origin finality, destination credit and position reconciliation are three different checks',()=>{
  const d={...a,free:String(amt)},row={kind:'Perps credit',time:now-1000,hash:h,user:r.user,amount:String(amt)}
  const l={...state,marginFresh:true,positionFresh:true,marginAt:now/1000,positionAt:now/1000,position:'0',margin:String(amt)}
  const check=(i={},events=[row],ledger=l,data=d)=>R.credit(r,{...item,...i},data,events,ledger)
  A.equal(check(), 'Reconciled')
  for(const i of [{finalized:false},{confirmed:false},{kind:'approve'},{plan:other}])A.equal(check(i),'Pending Confirmation')
  for(const rows of [[],[row,row],[{...row,user:r.treasury}],[{...row,hash:other}]])A.equal(check({},rows),'Recovery Required')
  A.equal(check({},[row],l,a),'Recovery Required')
  A.equal(check({},[row],{...l,position:'1'}),'Credited')
  A.equal(check({},[row],{...l,marginFresh:false}),'Credited')
 })
 test(network+' reload after connection loss never grants a second submission',()=>{
  const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}
  const j=T.journal(store,r,r.treasury)
  A.match(j.key,/^prommx\.margin\.1:/)
  j.save({...item,hash:null,state:'Awaiting Wallet'},true)
  const reload=T.journal(store,r,r.treasury)
  A.throws(()=>reload.save(item,true),/already reserved/)
  reload.save({...item,state:'Finality Pending'})
  A.equal(j.open().hash,h)
  A.throws(()=>j.save({...item,hash:other}),/another tab/)
  A.equal(T.journal(store,r,r.user).open(),undefined)
  j.save({...item,state:'Reconciled'});A.equal(j.open(),undefined)
  A.throws(()=>j.save(item,true),/already reserved/)
 })
 test(network+' Rabby and MetaMask EIP1193 account and network revalidation',async()=>{
  const old=global.window
  try{for(const key of ['isRabby','isMetaMask']){
   let addr=r.user,chain=r.source
   const provider={[key]:true,request:async({method})=>method==='eth_chainId'?'0x'+chain.toString(16):[addr]}
   global.window={ethereum:provider}
   A.equal(await T.identity(provider,r),r.user)
   addr=r.operator;await A.rejects(T.identity(provider,r),/dedicated/)
   addr=r.treasury;chain=r.chain;await A.rejects(T.identity(provider,r),/HyperEVM/)
  }}finally{global.window=old}
 })
}
test('Re-review on changes to financial or network conditions',()=>{
 for(const k of ['amount','before','net','revision','account','nonce','allowance','sequence','balance','chain'])
  A.throws(()=>T.unchanged({[k]:1},{[k]:2}),/changed/)
})
const risk={stock:u/100n,position:0n,price:70163n*u/1000n,lot:u/100n,positionCap:u/10n,daily:u/50n,usedDay:0n,
 grossCap:u/5n,residualCap:u/20n,floor:amt,free:0n,maintenance:0n,equity:0n,
 feeBps:5n,slippageBps:10n,gasUsd:0n,funding18:-1n,orderCap:u/50n,active:false,pending:false}
test('risk manager never enlarges a hedge to reach the ten dollar opening minimum',()=>{
 const x=calibrate(risk)
 A.equal(x.openingMin,15n*u/100n);A.equal(x.minimumViablePrice,500n*u);A.equal(x.deficit,amt)
 A.equal(x.proposed,risk.stock);A.equal(x.candidateDelta,0n);A.equal(x.residual,risk.stock)
 A.equal(x.stress[0].poolMove,-210489n)
 A(x.reasons.includes('MINIMUM_EXCEEDS_CAP'));A(x.reasons.includes('OPERATOR_REVOKED'))
 for(const price of [1n,50n,70n,99n,500n,999n])A.equal(calibrate({...risk,active:true,free:2n*amt,price:price*u}).candidateDelta,0n)
})
test('stress, pending fills, costs and emergency scope limit even a viable candidate',()=>{
 const good={...risk,active:true,free:amt*2n,price:1000n*u}
 A.equal(calibrate(good).candidateDelta,-risk.stock)
 for(const diff of [{maintenance:1n},{pending:true},{orderCap:null},{feeBps:null},{active:false},{free:amt},{usedDay:risk.daily}])
  A.equal(calibrate({...good,...diff}).candidateDelta,0n)
})
test('IOC operator uses exact SDK order encoding, separate agent and no arbitrary payload',async()=>{
 const p=P.mainnet, f={...p,limits:{...p.limits,dailyLimit:String(u/10n)}}
 const o={a:159,b:false,p:'101',s:'0.1',r:false,t:{limit:{tif:'Ioc'}},c:h.slice(0,34)}
 const a={type:'order',orders:[o],grouping:'na'}
 A.throws(()=>Op.encoded(p,a,h),/FINANCIAL_LIMIT/)
 A.equal(Op.encoded(f,a,h),'0x83a474797065a56f72646572a66f72646572739187a161cc9fa162c2a170a3313031a173a3302e31a172c2a17481a56c696d697481a3746966a3496f63a163d92230786162616261626162616261626162616261626162616261626162616261626162a867726f7570696e67a26e61')
 A.throws(()=>Op.encoded(f,{...a,orders:[o,o]},h),/PAYLOAD/)
 A.throws(()=>Op.encoded(f,{...a,withdraw:true},h),/PAYLOAD/)
 A.throws(()=>Op.message(f,a,h,now,now),/EXPIRED/)
 A.notEqual(Op.message(f,a,h,now,now+1).connectionId,Op.message(f,a,h,now,now+2).connectionId)
 A.throws(()=>Op.scope(p,998,p.roles.account),/SCOPE/)
 await A.rejects(Op.pair(p,99801,h,'unused'),/SCOPE/)
 await A.rejects(Op.pair(p,p.chain,h,'unused',async()=>({ok:false})),/FINALITY_RPC/)
})
test('mark-only estimate is never executable, even on agreement, and disappears on stale data',()=>{
 const x={atomic:true,freshInfo:true,freshL1:true,external:{time:now},started:now,stamp:now,market:{fee:10n},sourceGap:false,mark:70n*u}
 const q=valuation(x,u/1000n,false,now)
 A.equal(q.executable,false);A.equal(q.markOnly,true);A.equal(q.value,69930n)
 A.equal(valuation(x,u/1000n,true,now).value,70070n)
 for(const diff of [{freshInfo:false},{atomic:false},{external:null},{sourceGap:true},{stamp:now-15000}])
  A.equal(valuation({...x,...diff},u/1000n,false,now),null)
})

test('private IOC executor denies an unset or exhausted daily budget before asking for credentials',async()=>{
 const v=Op.transport(P.mainnet,{})
 await A.rejects(v.ready(999,P.mainnet.roles.account),/DAILY_LIMIT/)
})
test('finalized history restarts the complete read on a transport failure, same network only',async()=>{
 const {mandateLog}=await import('../../worker/margin237.mjs')
 const calls=[]
 const read=async(url,req)=>{
  const {id,method,params}=JSON.parse(req.body)
  calls.push([url,method])
  if(url.includes('publicnode')&&method==='eth_getLogs')return new Response('',{status:429})
  const result=method==='eth_chainId'?99901:method==='eth_getLogs'?[]:{hash:h,number:'0x1abc'}
  if(method==='eth_getLogs')A.equal(params[0].address,P.mainnet.mandate)
  return Response.json({id,jsonrpc:'2.0',result})
 }
 const result=await mandateLog(P.mainnet,read)
 A.equal(result.provider,'Kinetiq');A.equal(result.to,0x1abc);A.equal(result.hash,h)
 A.equal(calls.filter(a=>a[1]==='eth_chainId').length,2)
 A.equal(new Set(calls.map(a=>a[0])).size,2)
 await A.rejects(mandateLog({...P.mainnet,rpc:P.testnet.rpc},read),/SCOPE/)
})
test('a changed historical checkpoint fails closed without shopping for another answer',async()=>{
 const {mandateLog}=await import('../../worker/margin237.mjs')
 const endpoints=new Set()
 await A.rejects(mandateLog(P.mainnet,async(url,req)=>{
  endpoints.add(url)
  const {method,id,params}=JSON.parse(req.body)
  const result=method==='eth_chainId'?99901:method==='eth_getLogs'?[]:{hash:params[0]==='finalized'?h:other,number:'0x1abc'}
  return Response.json({id,jsonrpc:'2.0',result})
 }),/REORG/)
 A.equal(endpoints.size,1)
})
test('only actual HYPE fills and incoming ledger entries appear in funding history',async()=>{
 const {events}=await import('../../worker/margin237.mjs')
 const user=R.scope('mainnet').user
 const row={hash:h,time:now,delta:{type:'send',token:'USDC',amount:'10.2',destination:user,destinationDex:''}}
 const fill={hash:other,time:now,tid:42,coin:'HYPE',side:'B',sz:'0.01'}
 const entries=events([row,row,{...row,hash:other,delta:{...row.delta,destination:P.mainnet.amm}}],
  [fill,fill,{...fill,tid:70,coin:'BTC'}],user,now-5000,now)
 A.deepEqual(entries.map(x=>x.kind),['Perps credit','Buy fill'])
 A.equal(entries[0].amount,'10200000')
})
