'use strict'
// Transform the pinned Preview 8 in memory. This does not rebuild or replace
// historical applications, contracts, private readers or the price service.
function mainnetBuild(name,source){
 function once(body,marker,change){
  if(!marker||body.split(marker).length!==2)throw Error('ASSET_DRIFT '+name+' '+marker.slice(0,36))
  return body.replace(marker,()=>change)
 }
 function cut(body,start,end,change='',include=false){
  const i=body.indexOf(start),j=body.indexOf(end,i+start.length)
  if(i<0||j<i)throw Error('BOUNDARY '+name+' '+start)
  return once(body,body.slice(i,j+(include?end.length:0)),change)
 }
 let out=source
 const edit=(a,b)=>{out=once(out,a,b)}
 const remove=(a,b,replacement='',inclusive=false)=>{out=cut(out,a,b,replacement,inclusive)}
 const navigation=[
  'function destination(){',
  ' const hash=location.hash.toLowerCase(),last=hash.replace(/\\/$/,"").split("/").pop()',
  ' const page=["overview","balance","liquidity","trading","risk","activity"].includes(last)?last:"overview"',
  ' const url=new URL(location.href)',
  ' for(const key of ["network","environment","env","v5","chain","chainId"])url.searchParams.delete(key)',
  ' url.hash="mainnet/"+page',
  ' if(url.href!==location.href)history.replaceState(history.state,"",url)',
  ' try{localStorage.setItem("prommx.2312a.network","mainnet")}catch{}',
  ' return ["mainnet",page]',
  '}'
 ].join('\n')
 if(name==='index.html'){
  remove('<select id="netSelect"','</select>','<select id="netSelect" aria-label="Elysium Mainnet" hidden><option value="mainnet" selected>●  Elysium Mainnet</option></select>',true)
  remove('<details><summary>Owner checklist · Testnet','</details>','',true)
  remove('<div id="trading" hidden>','<div id="riskBoard" hidden>')
  edit('<script src="trading.js"></script>','')
  edit('body[data-env="testnet"]{--accent:var(--blue)}','')
  out=out.replace('Testnet and Mainnet accounts, balances and order history are separate.','Elysium Mainnet · Chain ID 99901.')
  remove('<small id="gasHint" hidden>','</small>','',true)
  return out
 }
 if(name==='about'){
  edit(' &nbsp; <a href="/?v5=99801#testnet/overview">Explore Testnet ↗</a>','')
  return out
 }
 if(name==='mainnet/setup'){
  edit(' No Testnet values are preselected.','')
  return out
 }
 if(name==='balances/common.js'){
  remove('  testnet:Object.freeze({chain:99801,','  mainnet:Object.freeze({chain:99901,')
  return out
 }
 if(name==='multi/registry.js'){
  remove('  testnet:[','  mainnet:[')
  edit("const test=env==='testnet', name=test?'Testnet':'Mainnet'","check(env==='mainnet'&&c.chain===99901,'Unknown network');const name='Mainnet'")
  edit("book:key==='testnet'","book:false")
  edit("+(test?'testnet-':'')+",'+')
  edit("test?'https://testnet.purrsec.com':",'')
  edit("test?5042002:5042","5042")
  edit("test?'https://explorer.testnet.arc.io':",'')
  edit('async function switchChain(c,p){',"async function switchChain(c,p){\n  check(c===get('mainnet')&&c.chain===99901,'Elysium Mainnet only')")
  return out
 }
 if(name==='networks.js'){
  edit('Object.entries(registry.chains).map','Object.entries(registry.chains).filter(([k,c])=>k==="mainnet"&&c.chain===99901).map')
  return out
 }
 if(name==='unified-balance.js'){
  edit("s?.env==='mainnet'?'Mainnet · Real balances':'Testnet · Test tokens'","'Mainnet · Real balances'")
  return out
 }
 if(name==='market/sources.js'||name==='market/analysis.js'){
  edit("['testnet','mainnet']","['mainnet']")
  return out
 }
 if(name==='vault/quote-start2311.js'){
  remove('function destination(){','const [selected,tab]=destination()',navigation+'\n')
  remove('if(operational&&tab===','if((operational&&wantsMainnet||',[
   "if(operational&&wantsMainnet&&!document.hidden){",
   " const link=document.createElement('link')",
   " link.rel='preconnect';link.crossOrigin='anonymous';link.href='https://elysium-rpc.publicnode.com'",
   " document.head.appendChild(link)",
   "}",''
  ].join('\n'))
  return out
 }
 if(name==='monitor.js'){
  out=out.replace(/\/\/[^\n]*Testnet request[^\n]*/, '')
  edit('const trading=Trading.mount(Networks.testnet)','')
  edit("onTrade=key==='tradeTab'&&adapter===Networks.testnet","onTrade=false")
  edit("$('trading').hidden=!onTrade",'')
  edit("$('gasHint').hidden=!onTrade",'')
  edit("onTrade?'Test tokens':'Balance reads'","'Balance reads'")
  remove("put('walletHint',onTrade?","':walletHint)","put('walletHint',walletHint)",true)
  remove('if(onTrade!==wasTrade){','if(wasBalance&&!onBalance')
  edit('if(onTrade)trading.session(true,address)','')
  edit('if(onTrade)trading.session(false,null)','')
  edit("tradeTab:onTrade?'trading':'swapPreview'","tradeTab:'swapPreview'")
  edit("!['testnet','mainnet'].includes(key)","key!=='mainnet'||next.chain!==99901")
  edit("key==='mainnet'?'Mainnet · Real balances':'Testnet · Test balances'","'Mainnet · Real balances'")
  edit("key==='mainnet'?'Real balances · Wallet actions require separate confirmation.':'Test tokens only. This environment does not access mainnet balances.'","'Real balances · Wallet actions require separate confirmation.'")
  remove('function destination(){','function remember(',navigation+'\n ')
  remove("for(const k of ['env','network','environment','v5'])","if(url.href!==location.href)history[","url.hash='mainnet/'+page\n   ")
  remove('function selectNetwork(next){',"$('autoRead').checked=false\n setInterval(",[
   "$('netSelect').onchange=()=>{$('netSelect').value='mainnet'}",
   " const guarded=new Set(['deskReview','forgeQuote','approveSwap','sendSwap','lpSubmit','lpWrap','lpUnwrap','opReview'])",
   " document.addEventListener('click',event=>{",
   "  const id=event.target?.closest?.('button')?.id",
   "  if(!guarded.has(id))return",
   "  if(adapter?.chain!==99901||$('netSelect').value!=='mainnet'||$('accountMenu').classList.contains('wrong')){",
   "   event.preventDefault();event.stopImmediatePropagation();menu(true)",
   "  }",
   " },true)",' '
  ].join('\n'))
  edit("const c=ChainRegistry.get(original.key),provider=window.ethereum","const c=ChainRegistry.get('mainnet'),provider=window.ethereum")
  edit("const valid=()=>original===adapter&&provider===window.ethereum","const valid=()=>original===adapter&&original?.key==='mainnet'&&c.chain===99901&&provider===window.ethereum&&$('netSelect').value==='mainnet'")
  edit('await ChainRegistry.switchChain(c,provider)',"await ChainRegistry.switchChain(c,provider)\n    if(valid()&&$('accountMenu').classList.contains('wrong'))await wallet.connect(provider,false)")
  return out
 }
 if(name!=='vault/forge-reader.js')throw Error('ASSET_SCOPE')
 remove("const selected=$('netSelect').value\nif(selected==='testnet'){","  if(!active()){if(key)reset();delete card.dataset.steady;return false}")
 edit("if(!active())return !operational||$('netSelect').value!=='mainnet'","if(!active())return false")
 edit('function n00(t){if(!t||t.family!=="Elysium")return!1;','function n00(t){if(!t||t.family!=="Elysium"||t.key!=="mainnet"||t.chain!==99901)return!1;')
 edit('!S.enabled||!["homeTab","tradeTab"].includes(S.tab)','!S.enabled||S.c?.chain!==99901||!["homeTab","tradeTab"].includes(S.tab)')
 edit('t.get(e.key)===e&&e.family==="Elysium"&&[99901,99801].includes(e.chain),"Wrong wallet network."','t.get(e.key)===e&&e.family==="Elysium"&&e.chain===99901,"Wrong wallet network."')
 // The previous fixed history timer could start an RPC-heavy query in
 // the middle of a fee read, a renewal or upstream quota backoff. History
 // is optional for the overview. It must never delay public fee requests.
 const deferral=[
  'async function historySlot2312(chain,signal){',
  ' const end=performance.now()+15000,route=ca(),config=route.available(chain.chain);',
  ' for(;;){',
  '  signal.throwIfAborted();',
  '  if(!config||chain.key!==v0("netSelect").value||document.hidden)throw Error("Inactive history");',
  '  const active=v0("homeTab").getAttribute("aria-pressed")==="true";',
  '  const wait=route.nextRead(),slot=route.schedule(config);',
  '  const room=slot?slot.until-Date.now():0;',
  '  if(wait<=0&&!v0("txReview")?.open&&(!active||room>=4500))return;',
  '  const left=end-performance.now();',
  '  if(left<=0)throw Error("History deferred");',
  '  await new Promise(done=>setTimeout(done,Math.min(left,Math.max(300,Math.ceil(wait)))))',
  ' }',
  '}'
 ].join('\n')
 out=once(out,'hs=AL.connect({read:async(t,e,n)=>{if(z1.selected(t)){ca().anticipate(t.chain);',
   'historyPermit2312=('+deferral+'),hs=AL.connect({read:async(t,e,n)=>{if(z1.selected(t)){ca().anticipate(t.chain);')
 out=once(out,'new Promise(l=>setTimeout(l,u)).then(()=>(e.throwIfAborted(),i.read(t,"history",e)))',
   'new Promise(l=>setTimeout(l,u)).then(()=>historyPermit2312(t,e)).then(()=>(e.throwIfAborted(),i.read(t,"history",e)))')

 return out
}
// Only the existing Preview uses this filter. The legacy services retain
// their original routes. Nothing here rewrites a packet for another chain.
function allowPublic(url){
 const p=url.pathname
 if(['/trading.js','/v5/manifest.json','/vault/sample.json','/api/wallet'].includes(p)||
    /(^|\/)(?:testnet|99801)(?:\/|$)/i.test(p)||/%/.test(p))return false
 if(p==='/api/public-pool/proofs'||p==='/api/protocol/health'||p==='/api/v5/guardian-receipt'||p==='/api/intent/status')return !url.search
 if(p.startsWith('/api/')||['/operations','/automation'].includes(p)){
  const targets=url.searchParams.getAll('network')
  if(targets.length!==1||targets[0]!=='mainnet')return false
  for(const [k] of url.searchParams)if(/^(?:env|environment|chain|chainId|v5)$/i.test(k))return false
 }
 return true
}
function publicEntry(source){
 const at="  if(u.pathname==='/api/public-pool/proofs'){"
 if(source.split(at).length!==2)throw Error('ENTRY_SCOPE')
 return source.replace(at,()=>"  if(!("+allowPublic.toString()+")(u))return new Response(null,{status:404,headers})\n"+at)
}
module.exports={mainnetBuild,allowPublic,publicEntry}
