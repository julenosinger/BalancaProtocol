'use strict'
// Offline transformation only. The input is the exact protected Worker
// module, supplied locally by its maintainer. Never export it in CI.
const fs=require('node:fs')
const {createHash}=require('node:crypto')
const {resolve}=require('node:path')
const digest=s=>createHash('sha256').update(s).digest('hex')
const expected='a130dac3dc048972c94433fba18c6f28b2a6688cd2293964a5054758eda072a2'
const changes=[
  [
    " const readFrame=require('./market-frame.cjs').makeReader()",
    " const optimized=policy2311a.activate(env,live&&measured&&observed)\n let admitting2311a=false\n const allocation=optimized?policy2311a.attach({get,put,one,net,rpcs,expenses,recent,time,enabled:active}):null\n const readFrame=require('./market-frame.cjs').makeReader()"
  ],
  [
    "  const forecast=fee.schedule({measured,units,tape:t,at:time(),base:b.base})\n  const q=live&&measured?fee.liveFees(forecast,units):forecast",
    "  const forecast=allocation?null:fee.schedule({measured,units,tape:t,at:time(),base:b.base})\n  const q=allocation?await allocation.offer(b,t.frame,balance):live&&measured?fee.liveFees(forecast,units):forecast\n  if(allocation)check(active()&&q.until>time()+500,'OFFER_WINDOW')"
  ],
  [
    "q.executorFees.join('/'),...q.executorFees,q.at,q.at+600000",
    "(allocation?'2311a/':'')+q.executorFees.join('/'),...q.executorFees,q.at,q.at+600000"
  ],
  [
    " const relay=create({storage:db,file:'durable'",
    " const relay=create({allocation,storage:db,file:'durable'"
  ],
  [
    "protect:async({intent:i,id,estimate,head,fees,evidence,balance})",
    "protect:async({intent:i,id,estimate,head,fees,evidence,balance,metered})"
  ],
  [
    "    const payout=fee.remuneration(i.buy,estimate,fees.maxFeePerGas,size,measured)\n    check(payout<=BigInt(i.executorFee),'UNDERFUNDED_FEE')",
    "    if(allocation)await allocation.protect(i,freshMarket.frame,metered,balance,id)\n    else{\n     const payout=fee.remuneration(i.buy,estimate,fees.maxFeePerGas,size,measured)\n     check(payout<=BigInt(i.executorFee),'UNDERFUNDED_FEE')\n    }"
  ],
  [
    " async function advance(){\n  if(running)return",
    " async function advance(){\n  if(running||admitting2311a)return"
  ],
  [
    "    if(tasks().some(x=>x.stage!=='INCLUDED'))return",
    "    if(allocation?tasks().length:tasks().some(x=>x.stage!=='INCLUDED'))return"
  ],
  [
    "   return relay.add(packet)\n  }}",
    "   if(!allocation)return relay.add(packet)\n   const id=encode(c,packet.intent).digest\n   const prior=relay.status(id)\n   if(prior)return prior\n   check(!running&&!admitting2311a,'GAS_RESERVED')\n   admitting2311a=true\n   try{\n    allocation.reserve()\n    check(admitted(packet.intent),'FEE_POLICY')\n    await allocation.precheck(packet.intent)\n    return await relay.add(packet)\n   }finally{admitting2311a=false}\n  }}"
  ],
  [
    "function create({file,config:c,primary,audit,signer,proof,abi,price,storage,admit,tip,protect,submitOnce,",
    "function create({allocation,file,config:c,primary,audit,signer,proof,abi,price,storage,admit,tip,protect,submitOnce,"
  ],
  [
    "  db.prepare('INSERT OR IGNORE INTO queue VALUES(?,?,?,?,?,?,NULL,0,?,?)')",
    "  if(allocation)allocation.reserve()\n  db.prepare('INSERT OR IGNORE INTO queue VALUES(?,?,?,?,?,?,NULL,0,?,?)')"
  ],
  [
    "   const fees=tip?tip(head.baseFeePerGas):feeData",
    "   let fees=allocation?{maxFeePerGas:head.baseFeePerGas,maxPriorityFeePerGas:0n}:tip?tip(head.baseFeePerGas):feeData"
  ],
  [
    "   const [left,right]=await Promise.all([primary.estimateGas(call),audit.estimateGas(call)])",
    "   const metered=allocation?await allocation.meter(call,nonce):null\n   const pricedAt2311a=clock()\n   if(metered)fees=allocation.terms(metered)\n   const [left,right]=metered?metered.observations.map(v=>BigInt(v.estimate)):await Promise.all([primary.estimateGas(call),audit.estimateGas(call)])"
  ],
  [
    "if(protect)await protect({intent:i,id:x.id,estimate,gasLimit,head,fees,evidence:b,call,balance})",
    "if(protect)await protect({intent:i,id:x.id,estimate,gasLimit,head,fees,evidence:b,call,balance,metered})\n   if(allocation)check(gasLimit===BigInt(metered.limit),'GAS_REVIEW')"
  ],
  [
    "   const raw=await signer.signTransaction({type:2,chainId:c.chain,nonce,gasLimit,",
    "   if(allocation)check(clock()-pricedAt2311a<=2500&&timeLeft()&&clock()+3000<Number(i.expires)*1000,'EXPIRED_PROOF')\n   const raw=await signer.signTransaction({type:2,chainId:c.chain,nonce,gasLimit,"
  ],
  [
    "   check(signed.unsignedHash===tx.unsignedHash&&signed.from===addr,'SIGNER')",
    "   check(signed.unsignedHash===tx.unsignedHash&&signed.from===addr,'SIGNER')\n   if(allocation)await allocation.meter(call,nonce,metered)"
  ],
  [
    "   const fees=fee.gas(b.base)\n   const tx={type:2,chainId:99901,nonce,to,value,data,gasLimit:100000n,...fees}",
    "   const aux2311a=allocation&&isExecutor\n   const request2311a={from:owner,to,data,value}\n   const measured2311a=aux2311a?await allocation.meter(request2311a,nonce):null\n   const checked2311a=time()\n   const fees=aux2311a?allocation.terms(measured2311a):fee.gas(b.base)\n   const tx={type:2,chainId:99901,nonce,to,value,data,gasLimit:100000n,...fees}"
  ],
  [
    "    const [res,units]=await Promise.all([r.call(request),r.estimateGas(request)])",
    "    const [res,units]=await Promise.all([r.call(request),aux2311a?BigInt(measured2311a.estimate):r.estimateGas(request)])"
  ],
  [
    "   const record={hash:signed.hash,owner,kind,amount:String(amount),nonce,at:time(),before:s,final:false}",
    "   if(aux2311a)await allocation.meter(request2311a,nonce,measured2311a)\n   const record={hash:signed.hash,owner,kind,amount:String(amount),nonce,at:time(),before:s,final:false,...(aux2311a?{metered:measured2311a}:{})}"
  ],
  [
    "   const raw=isExecutor?await signer.signTransaction(tx):await client.setup(kind,String(fees.maxFeePerGas))",
    "   if(aux2311a)check(active()&&time()-checked2311a<=2500,'GAS_REVIEW')\n   const raw=isExecutor?await signer.signTransaction(tx):await client.setup(kind,String(fees.maxFeePerGas))"
  ]
]

function patch(source){
 if(digest(source)!==expected)throw Error('EXECUTOR_SOURCE_DRIFT')
 let out=source
 for(const [before,after] of changes){
  if(out.split(before).length!==2)throw Error('UNEXPECTED_EXECUTOR')
  out=out.replace(before,()=>after)
 }
 return "import policy2311a from './policy2311a.mjs'\n"+out
}
function build(){
 return require('../../vault/node_modules/esbuild').buildSync({
  entryPoints:[resolve(__dirname,'executor2311a.cjs')],platform:'browser',format:'esm',bundle:true,
  target:'es2022',legalComments:'inline',write:false,minify:true
 }).outputFiles[0].text
}
if(require.main===module){
 const [mode,input,output]=process.argv.slice(2)
 if(mode==='--build'&&input&&!output){
  const v=build()
  fs.writeFileSync(input,v,{flag:'wx',mode:0o600})
  console.log('POLICY2311A',digest(v))
 }else if(mode==='--stage'&&input&&output){
  const out=patch(fs.readFileSync(input,'utf8')),moduleCode=build()
  fs.mkdirSync(output,{mode:0o700})
  fs.writeFileSync(resolve(output,'policy2311a.mjs'),moduleCode,{flag:'wx',mode:0o600})
  fs.writeFileSync(resolve(output,'private.js'),out,{flag:'wx',mode:0o600})
  console.log('OFFLINE_CANDIDATE',digest(out),digest(moduleCode))
 }else throw Error('USE_BUILD_OR_STAGE')
}
module.exports={patch,expected,changes,build}
