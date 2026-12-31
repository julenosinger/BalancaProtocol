'use strict'
// Preview v6 -> v7. Change public browser assets only, pinned by the release test.
// No changes to the quote engine, signing, calldata, approval or wallet providers.
function balanceBuild(name,source,inputs){
 function once(body,before,after){
  if(!before||body.split(before).length!==2)throw Error('DISPLAY_DRIFT '+before.slice(0,42))
  return body.replace(before,()=>after)
 }
 function section(body,begin,end){
  const i=body.indexOf(begin),j=body.indexOf(end,i+begin.length)
  if(i<0||j<=i||i!==body.lastIndexOf(begin))throw Error('DISPLAY_SECTION '+begin)
  return body.slice(i,j)
 }
 if(name==='multi/reads.js'){
  // The cooldown between batches with calls is not a server rate-limit.
  // Only the exact trailing header of a successful display packet may
  // overlap that cooldown. Retry-After, breaker, slow mode and capacity
  // are still enforced for every read including the trailing header.
  let out=once(source,'capacity=2,spacing=650','capacity=2,spacing=650,walletDisplay=false')
  out=once(out,'const remaining=Math.max(lane.until,lane.breaker[category]||0)-now()',[
   "const headerOnly=walletDisplay&&capacity===1&&category==='index'&&jobs.length===1&&",
   "       !(lane.slowUntil>now())&&jobs[0].body.method==='eth_getBlockByNumber'&&",
   "       jobs[0].body.params.length===2&&jobs[0].body.params[1]===false&&",
   "       lane.provenTag!==undefined&&lane.provenTag===jobs[0].body.params[0]",
   "      const remaining=Math.max(lane.until,lane.breaker[category]||0,headerOnly?0:lane.callUntil||0)-now()"
  ].join('\n'))
  out=once(out,"if(batch&&jobs.some(j=>j.body.method==='eth_call'))lane.until=now()+",
   "if(walletDisplay)lane.provenTag=undefined\n       if(batch&&jobs.some(j=>j.body.method==='eth_call'))lane[walletDisplay?'callUntil':'until']=now()+")
  out=once(out,'if(failed.length){jobs=failed;throw retryError}',[
   'if(failed.length){jobs=failed;throw retryError}',
   "       if(walletDisplay&&jobs.length===3&&rows.every(r=>r.error===undefined)){",
   "        const tag=jobs[0].body.params[1],kinds=new Set(jobs.map(j=>j.body.method))",
   "        if(/^0x[0-9a-f]+$/i.test(tag)&&jobs.every(j=>j.body.params[1]===tag)&&",
   "         ['eth_call','eth_getCode','eth_getBalance'].every(method=>kinds.has(method)))lane.provenTag=tag",
   "       }"
  ].join('\n'))
  return out
 }
 if(name==='multi/registry.js')return once(source,'balancesOnly=reads.create(post,{capacity:1,spacing:260,timeout:2900})',
   'balancesOnly=reads.create(post,{capacity:1,spacing:260,timeout:2900,walletDisplay:true})')
 if(name!=='vault/forge-reader.js')throw Error('ASSET_SCOPE')
 const wallet=section(source,'async function KD(t,e,n,a,r=Date.now','function JD(t,e,n,a,r)')
 const warm=section(inputs.header,'const slots=','module.exports=')
 const grouped=section(inputs.packet,'function guard(ok)','return results.slice(0,entries.length)')+'return results.slice(0,entries.length)\n}'
 const display=[
  'const displayHeader2312=(()=>{',warm,
  'const packet=(call,b,entries)=>{Eg();const address=y4,abi=ns,keccak256=Ie,codeHash=hX;',
  once(grouped,'export async function aggregate','async function aggregate'),
  'return aggregate(call,b,entries)};',
  'return {warm,take,sources,listen,packet}})();'
 ].join('\n')
 // Retain the closing header and every owner, token and runtime check.
 let w=once(wallet,'f=await t.block(e,u)','f=await displayHeader2312.take(t,e,u,i,a)')
 w=once(w,'await(Eg(),Pt(Ag)).aggregate(u,f,x)','await displayHeader2312.packet(u,f,x)')
 w=once(w,'let i=e.chain===99901?', 'let i=r===KD&&t.groupWallet?displayHeader2312.sources(e):e.chain===99901?')
 w=once(w,'Wrong |Invalid token|Invalid native|Unknown network','Wrong |Invalid token|Invalid native|Unknown network|checkpoint changed|Invalid grouped|Invalid RPC|stale block')
 let out=once(source,wallet,display+'\n'+w)
 const ui=section(out,'function s10(t){','ZD.exports={mount:s10')
 const prepare=[
  'function prepareHeader(){const S=g();',
  ' if(S&&!S.owner&&!S.busy&&!document.hidden&&!e("txReview")?.open&&!e("accountMenu")?.classList.contains("wrong"))displayHeader2312.warm(ChainRegistry,S.c)}',
  'displayHeader2312.listen([i,e("lpConnect"),e("connect")],prepareHeader);',
  'function onRestore(){try{const S=g();if(S&&window.ethereum&&sessionStorage.getItem("balanca-wallet-"+S.c.chain)==="yes")prepareHeader()}catch{}}',
  'queueMicrotask(onRestore);window.addEventListener("balanca-network",()=>queueMicrotask(onRestore));',
  'i.onclick=()=>e("lpConnect").click();'
 ].join('\n')
 out=once(out,ui,once(ui,'i.onclick=()=>e("lpConnect").click();',prepare))
 // Listen only to a change in public evidence already received. A veto
 // cannot trigger additional reads, change size or invoke wallet review.
 let desk=section(out,'const ct0=(()=>{const formatUnits=Z4','Y_.exports={mount:ct0}')
 const original=desk
 desk=once(desk,'function render(){',[
  'let revisit',
  'function onChange(x,prices){',
  ' const id=seq,amount=key,book=x.book?.time,stamp=x.stamp,until=prices.until',
  ' const frame=prices.frame?.hash',
  ' function check(){',
  '  if(id!==seq||key!==amount||same()!==amount||!active()||!visible()||phase||pending||',
  "     $('txReview')?.open||button.dataset.walletBusy==='1'||menu?.classList.contains('wrong'))return",
  '  const t=Date.now(),slot=route.schedule(config),v=state().projection',
  '  if(!slot||t>=deadline||slot.until-t<1500)return',
  '  if(v?.book?.time!==book||v?.stamp!==stamp||slot.until!==until||slot.frame?.hash!==frame){render();return}',
  '  revisit=setTimeout(check,300)',
  ' }',
  ' revisit=setTimeout(check,300)',
  '}',
  'function render(){',
  ' clearTimeout(revisit)',
  ' delete status.dataset.constraint'
 ].join('\n'))
 desk=once(desk,"if(low||net.size>m.cap||m.paused)throw Error('LIMIT')",
  "if(low)throw Error('REDUCTION_ONLY')\n    if(net.size>m.cap||m.paused)throw Error('LIMIT')")
 desk=once(desk,"   const why=net?.overBudget||veto||(",[
  "   if(reason==='REDUCTION_ONLY')veto=say('Margin only permits exposure reduction','Margem permite apenas reduzir exposição')",
  "   if(reason==='V5_BOOK_LIMIT'||reason==='REDUCTION_ONLY'){",
  "    status.dataset.constraint=reason",
  "    if(!pending&&!near&&deadline>now)onChange(x,prices)",
  "    if(veto)veto+=' · '+say('Auto-check','Reavaliação automática')",
  "   }",
  '   const why=net?.overBudget||veto||('
 ].join('\n'))
 desk=once(desk,"||reason==='V5_BOOK_LIMIT'?'Unavailable':'Updating',why)","||reason==='V5_BOOK_LIMIT'||reason==='REDUCTION_ONLY'?'Unavailable':'Updating',why)")
 // Show both values at the original precision only for the blocked sale.
 // This is never used to set or modify a minimum, a fee or a quote.
 desk=once(desk,"    if(diff.shortfallUSDC!=='0')veto=",[
  '    const bound=bounds(net.book,net.size,false)',
  '    const details=[',
  "     [say('External sale floor','Piso externo da venda'),bound.minimum],",
  "     [say('V5 net output','Saída líquida V5'),net.pool.value],",
  "     [say('Pool fee limit','Limite da taxa da pool'),bound.maxPoolFee]]",
  '    for(const [label,value] of details){',
  "     const k=document.createElement('dt'),v=document.createElement('dd')",
  "     put(k,label);put(v,formatUnits(value,6)+' USDC');cost.append(k,v)",
  '    }',
  "    if(diff.shortfallUSDC!=='0')veto="
 ].join('\n'))
 // Without an account there is no journal. Keep the quote on screen and
 // tell the user how to proceed before the underlying handler needs one.
 desk=once(desk,"  return key===same()&&deadline>Date.now()&&!button.disabled&&status.dataset.quote==='Ready'",[
  "  const ready=key===same()&&deadline>Date.now()&&!button.disabled&&status.dataset.quote==='Ready'",
  "  if(ready&&operational&&!/^0x[0-9a-f]{40}$/i.test($('address')?.textContent?.trim()||'')){",
  "   const hint=say('Connect wallet to review','Conecte a carteira para revisar')",
  "   put(status,hint);put($('deskRiskText'),hint)",
  "   return false",
  "  }",
  "  return ready"
 ].join('\n'))
 return once(out,original,desk)
}
function inputs(){
 const fs=require('node:fs'),path=require('node:path')
 const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8')
 return {header:read('wallet-head.cjs'),packet:read('balances.mjs')}
}
module.exports={balanceBuild,inputs}
