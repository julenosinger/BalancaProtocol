'use strict'
// Applied only in build2312's disposable tree after the original 2311C patch.
const fs=require('node:fs')
function edit(file,from,to){
 const p='vault/'+file
 const v=fs.readFileSync(p,'utf8')
 if(v.split(from).length!==2)throw Error('SOURCE_DRIFT '+p)
 fs.writeFileSync(p,v.replace(from,()=>to))
}
const route='intent-route239.cjs'
edit(route,'if(c&&!document.hidden)pricing(c)','if(c&&!document.hidden&&early&&!usedEarly)pricing(c)')
edit(route,'const initial=pre?await early.start:null',[
 'const initial=pre?await early.start:null',
 " if(signal?.aborted)throw Error('OBSOLETE')",
 " if(pre&&!initial)throw Error('QUOTE_TIMEOUT')"
].join('\n'))
// A plan can still use the exact C approval, gas, nonce, review and journal path.
edit('renew2311a.cjs',"put($('deskRiskText'),say('Check V5 quote','Confira a cotação V5'))",[
 "require('./draft2312.cjs').attach({$,state,config,say,route,estimate,canReview})",
 "   put($('deskRiskText'),say('Combine drafts','Unir rascunhos'))"
].join('\n'))
edit('public-lp2311.json','prommx-2311-preview','prommx-2312-preview')
edit('rpc2311c.cjs',"'eth_feeHistory','eth_maxPriorityFeePerGas'","'eth_getTransactionCount','eth_getStorageAt','eth_feeHistory','eth_maxPriorityFeePerGas'")
const lp='lp2311-model.cjs'
const source=fs.readFileSync('vault/'+lp,'utf8')
const old=source.match(/function readers\(\)\{[^]*?\n\}/)[0]
if(!old.includes('return V.rpc.map')||!old.includes('return json.result'))throw Error('LP_READERS')
edit(lp,old,[
 'function readers(){',
 " const rpc=require('./rpc2311c.cjs')",
 ' let id=0',
 " return ['https://elysium.drpc.org',V.rpc[0]].map(url=>async(method,params=[])=>",
 "  (await rpc.request(url,{jsonrpc:'2.0',id:++id,method,params})).result)",
 '}'
].join('\n'))

edit(route,'  const scan=async()=>{',[
 "  const panel=require('./finalized2312.cjs').view(box,[profile.chain,profile.router,dest,pt].join('/'),seen,isCurrent)",
 '  const scan=async()=>{'
].join('\n'))
edit(route,'     if(!isCurrent()||!box.isConnected)return\n     if(!E.isHexString(hint.hash,32)||seen.has(hint.id))continue',
 '     if(!panel.live())return\n     if(!E.isHexString(hint.hash,32)||seen.has(hint.id))continue')
edit(route,'const entry=await finalReceipt(profile,sources,hint.hash).catch(()=>null)',[
 'let entry',
 '     try{entry=await finalReceipt(profile,sources,hint.hash)}catch(e){',
 "      if(!/^RPC_(THROTTLED|UNAVAILABLE|LAG|ARCHIVE)$/.test(e.message))panel.drop(hint.id)",
 '      continue',
 '     }',
 '     if(!entry)panel.drop(hint.id)'
].join('\n'))
edit(route,'box.append(d);box.hidden=false;seen.add(e.authorization)','panel.retain(e.authorization,hint.hash,d);seen.add(e.authorization)')
edit(route,'  scan().catch(()=>{})','  panel.refresh(scan)')

// Preserve AUTHORIZED as pending in the journal until a paired scan has
// proved settlement, cancellation or finalized expiry. Refusal is a display
// fact, never a permission to free a nonce or transmit another order.
const ui='intent239-ui.cjs'
edit(ui,'    row.reason=result.reason||result.stage',[
 "    if(!valid())return row",
 "    check(row.intent.owner===ctx.owner&&encode(c,row.intent).digest===row.id,'OWNER')",
 "    const before=row.reason,detail=row.refusalCode",
 "    if(result.stage==='REFUSED'){",
 "     row.reason='REFUSED'",
 "     row.refusalCode=typeof result.reason==='string'&&/^[A-Z0-9_]{2,40}$/.test(result.reason)?result.reason:'UNCLASSIFIED'",
 "    }else if(row.reason!=='REFUSED')row.reason=result.stage",
 "    if(row.reason!==before||row.refusalCode!==detail)save(row)"
].join('\n'))
for(const code of ['row.hash=a.rows[0][0]', 'row.hash=result.hash',"Object.assign(row,{stage:'CANCELLED'"])
 edit(ui,code,'delete row.reason;delete row.refusalCode;'+code)
edit(route,"const message=[stage,result.reason,result.hash||result.id].filter(Boolean).join(' · ')",[
 "const refused=require('./refusal2312.cjs').describe(result,opts.pt)",
 "   const message=refused?refused+' · '+result.id:[stage,result.reason,result.hash||result.id].filter(Boolean).join(' · ')"
].join('\n'))
edit(route,'name[x.stage]?.[+!!pt]||x.stage,x.paid', "require('./refusal2312.cjs').describe(x,pt)||name[x.stage]?.[+!!pt]||x.stage,x.paid")
edit(route,'result.reason!==x.reason','result.reason!==x.reason||result.refusalCode!==x.refusalCode')

edit(ui,'  try{await remote.add(packet);',[
 "  require('./priority2312.cjs').start(row.id)",
 "  try{await remote.add(packet);"
].join('\n'))
const relayCheck="  check(result.id===row.id&&result.chain===c.chain&&result.router===c.router,'RELAY')"
edit(ui,relayCheck,relayCheck+"\n  require('./priority2312.cjs').observe(result)")
// nextRead is used only by the automatic display renewal. Pricing, account,
// review, pre-submit revalidation and status checks remain independent.
edit(route,'function nextRead(){return Math.max(0,blockedUntil-performance.now())}',
 "function nextRead(){return Math.max(require('./priority2312.cjs').delay(99901),blockedUntil-performance.now())}")
edit('live-view.cjs','  if(!c||pending)return pending',[
 '  if(!c||pending)return pending',
 "  const gap=latest&&priority===false?require('./priority2312.cjs').delay(c.chain):0",
 "  if(gap>0){cancel(timer);timer=delay(refresh,Math.ceil(gap)+1);return}"
].join('\n'))
