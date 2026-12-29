'use strict'
// Applied only in build2312's disposable tree after the original 2311C patch.
const fs=require('node:fs')
function edit(file,from,to){
 const p='vault/'+file
 const v=fs.readFileSync(p,'utf8')
 if(v.split(from).length!==2)throw Error('SOURCE_DRIFT '+p)
 fs.writeFileSync(p,v.replace(from,()=>to))
}
function overlay(edit){
const ui='intent239-ui.cjs',route='intent-route239.cjs',rpc='rpc2311c.cjs'
edit(ui,'allowance,dp,gas]=await Promise.all([','allowance,dp,gas,executorNative,adapter]=await Promise.all([')
edit(ui,'t.decimals(opts),rpc.getBalance(owner,b.number)])','t.decimals(opts),rpc.getBalance(owner,b.number),rpc.getBalance(c.executor,b.number),c.policy==="2312A"?rpc.getCode(trader,b.number):null])')
edit(ui,'gas,timestamp:b.timestamp,block:b.number,anchor:b.hash,trader}', 'gas,executorNative,adapter,timestamp:b.timestamp,block:b.number,anchor:b.hash,trader}')
edit(rpc,"'allowance','gas','trader'","'allowance','gas','executorNative','adapter','trader'")
edit(ui,"  check(valid(),'ACCOUNT')\n  return s\n","  check(valid(),'ACCOUNT')\n  require('./preflight2312a.cjs').covered(c,s)\n  return s\n")
edit(rpc,' if(/^QUOTE_(THROTTLED|BUSY|UNAVAILABLE|STALE)$/.test(e?.message))',[
 " if(e?.message==='QUOTE_COVERAGE')return t('Executor gas coverage unavailable. Check Activity.','Cobertura de gas do executor indisponível. Confira a Atividade.')",
 " if(e?.message==='NO_PRIOR_TRADER')return t('This rate requires an existing trader. No approval requested.','Esta tarifa exige um trader existente. Nenhuma aprovação solicitada.')",
 " if(/^QUOTE_(THROTTLED|BUSY|UNAVAILABLE|STALE|TIMEOUT)$/.test(e?.message))"
].join('\n'))
edit(route,'return lastFee?.until>Date.now()+500?lastFee:null','return !failures&&lastFee?.until>Date.now()+500?lastFee:null')
edit(route,'lastFee={frame,gasEstimateWei:',"lastFee={frame,policy:r.policy==='2312A'?'2312A':'legacy',gasEstimateWei:")
edit(route,"lastFee={frame,policy:","lastFee={frame,renewal:r.policy==='2312A'&&r.renewal===1?1:0,policy:")
edit(route," const prices=await pricing(c)",` const entering=generation
 const prices=await require('./preflight2312a.cjs').fees({
  read:()=>inflight||pricing(c),valid:()=>entering===generation&&opts.valid(),
  cooldown:()=>Math.max(0,blockedUntil-performance.now()),
  stage:()=>opts.notify(opts.pt?'Conferindo a tarifa do executor…':'Checking the executor fee…')
 })`)
edit(route,'if(parallel)ctx.recheck=async intent=>{',`const epoch=generation
 const checked=require('./review2312a.cjs')
 const valid=()=>epoch===generation&&opts.valid()&&Date.now()+500<priced.feeExpiry
 const source={
  valid,policy:prices.policy,cached:()=>schedule(c),read:renew=>inflight||pricing(c,renew),
  cooldown:()=>Math.max(0,blockedUntil-performance.now()),
  stage:()=>opts.ui?.stage?.(opts.pt?'Conferindo tarifa e mercado…':'Checking current fee and market…')
 }
 const latest=()=>opts.latest?opts.latest():opts.view
 async function obtain(force,lead){
  if(!valid())throw Error('OBSOLETE')
  if(opts.refreshDepth&&require('./depth237a.cjs').stale(latest()))await opts.refreshDepth()
  const active=await checked.obtain(source,force,lead)
  if(opts.refreshDepth&&require('./depth237a.cjs').stale(latest()))await opts.refreshDepth()
  if(!valid()||failures||active!==lastFee||active.policy!==prices.policy)throw Error('QUOTE_STALE')
  return active
 }
 ctx.cooldown=source.cooldown
 ctx.plan=async(force=false)=>{
  const active=await obtain(force,force?2200:2600)
  const next=client.estimate({...c,...active},opts.order,latest())
  return {active,next}
 }
 if(parallel)ctx.recheck=async(intent,force=false,frame=null,reviewed=null)=>{`)
edit(route,'  const active=await pricing(c),k=+intent.buy',`  let active=frame||await obtain(true,3000)
  if(!force){
   const unchanged=slot=>reviewed&&checked.same(reviewed,client.estimate({...c,...slot},opts.order,latest()),intent)
   if(!unchanged(active))throw Error('NEW_REVIEW')
   const renewed=await checked.independent(priced,active,intent,{...source,next:()=>obtain(false,3200)})
   if(renewed!==active)ctx.repeatChecks=true
   active=renewed
   if(ctx.repeatChecks&&!unchanged(active))throw Error('NEW_REVIEW')
  }
  if(!valid()||failures||active!==lastFee||active.policy!==prices.policy||active.until<=Date.now()+(force?1500:2500))throw Error('QUOTE_STALE')
  if(!checked.allows(priced,active,intent,Date.now(),force?1500:2500))throw Error('NEW_REVIEW')
  const k=+intent.buy`)
edit(route,'  const run=()=>client.perform(ctx,client.estimate(priced,opts.order,opts.view),opts.ui,opts.pt)',`  const run=async()=>{
   const {active,next}=await ctx.plan()
   Object.assign(priced,active)
   return client.perform(ctx,next,opts.ui,opts.pt)
  }`)
edit(ui,'const until=await ctx.recheck(i)','const until=await ctx.recheck(i,true)')
edit(ui,"     await account()\n     check(Date.now()+500<until",[
 '     await account()',
 "     check(valid()&&Date.now()-next.timestamp*1000<15000&&Date.now()+500<c.feeExpiry,'STALE_BLOCK')",
 '     check(Date.now()+500<until'
].join('\n'))
edit(ui,'  const [,until]=await Promise.all([account(),ctx.recheck(i)])','  const until=await ctx.recheck(i,true)\n  await account()')
// Reuse simultaneous reads only at an explicit block. Canonical headers,
// latest/pending state, gas estimates and every post-wallet recheck stay fresh.
edit(rpc,'e?.code===-32005','[-32005,-32017,429].includes(e?.code)')
edit(rpc,"if('error' in row)throw fault(classify(r.status,row.error),url)","if('error' in row)throw Object.assign(fault(classify(r.status,row.error),url),{retry:r.headers?.get('retry-after')})")
edit(rpc,'function schedule(url,run){','function schedule(url,run,low){')
edit(rpc,'l.waiting.push(async()=>{',[
 "if(l.waiting.length>=64)return reject(fault('THROTTLED',url))",
 "  const first=l.waiting.findIndex(x=>x.low)",
 "  const task=async()=>{"
].join('\n'))
edit(rpc,'  })\n  pump()',[
 '  }',
 '  task.low=low',
 '  l.waiting.splice(low||first<0?l.waiting.length:first,0,task)',
 '  pump()'
].join('\n'))
edit(rpc,'  })}catch(e){',"  },q.method==='eth_getLogs')}catch(e){")
edit(rpc,'async function request(url,q){',[
 'const joined=new Map()',
 'async function request(url,q){',
 " if(!['eth_call','eth_getBalance','eth_getCode'].includes(q.method)||!/^0x[0-9a-f]+$/i.test(q.params?.[1])||!Number.isSafeInteger(q.id)||Array.isArray(q))return perform(url,q)",
 ' const key=JSON.stringify([url,q.method,q.params])',
 ' if(joined.has(key))return {...await joined.get(key),id:q.id}',
 ' const job=perform(url,q)',
 ' joined.set(key,job)',
 ' try{return await job}finally{joined.delete(key)}',
 '}',
 'async function perform(url,q){'
].join('\n'))

// First use never buys a different price automatically. Discard the
// indicative frame and require explicit review after the standard GET.
edit(route,'let lastCause=',"let standardOnly=false\nlet lastCause=")
edit(route,' if(!drop)return\n generation++',' if(!drop)return\n standardOnly=false\n generation++')
edit(route,'const pre=early&&!usedEarly','const pre=!standardOnly&&early&&!usedEarly')
edit(route,"...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})",
 "...(body?{headers:{'Content-Type':'application/json',...(c.policy==='legacy'?{'X-Standard-Price':'1'}:{})},body:JSON.stringify(body)}:standardOnly&&url==='/intent/fees'?{headers:{'X-Standard-Price':'1'}}:{})")
edit(route," if(parallel)ctx.recheck=",[
 " ctx.firstUse=()=>{",
 "  if(!opts.valid()||epoch!==generation)throw Error('OBSOLETE')",
 "  detach(true);standardOnly=true;usedEarly=true",
 "  pricing(c,true).catch(()=>{})",
 "  throw Error(opts.pt?'Primeira operação. Confira a tarifa padrão e revise novamente.':'First swap. Check the standard fee and review again.')",
 " }",
 " if(parallel)ctx.recheck="
].join('\n'))
edit(ui,"  require('./preflight2312a.cjs').covered(c,s)",[
 "  if(initial&&ctx.firstUse&&require('./preflight2312a.cjs').firstUse(c,s))ctx.firstUse()",
 "  require('./preflight2312a.cjs').covered(c,s)"
].join('\n'))
// Only one reader drives the fee service during a foreground review.
// Keep expiry invalidation and retained details behind the modal. The
// phase event resumes ordinary automatic renewal on exit, even on cancel.
edit('renew2311a.cjs',"  if(pending||!visible())return",`  if(pending||!visible())return
  if((phase==='Reviewing'||phase==='Awaiting wallet')&&$('txReview')?.open)return`)
require('./review-overlay.cjs')(edit,ui)
}
if(require.main===module)overlay(edit)
module.exports=overlay
