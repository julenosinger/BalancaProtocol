'use strict'
// Run after overlay.cjs only in the disposable 2.3.12A build tree.
// Keep previous apps, test fixtures, risk scenarios and eth_call checks intact.
const fs=require('node:fs')
function edit(path,transform){
 const current=fs.readFileSync(path,'utf8')
 const replace=(marker,body='')=>{
  const next=currentVersion.replace(marker,()=>body)
  if(next===currentVersion||currentVersion.split(marker).length!==2)throw Error('NETWORK_SOURCE_DRIFT '+path+' '+String(marker).slice(0,44))
  currentVersion=next
 }
 let currentVersion=current
 transform(replace)
 fs.writeFileSync(path,currentVersion)
}
// The preload path and actual navigation must agree before any V5 requests.
// A pasted link can override a saved destination once. Only a selector change
// persists the preference. Never share account or market data across networks.
function destination(){
 const query=new URLSearchParams(location.search)
 const allowed=/^(?:(?:arc|hyperevm)-)?(?:testnet|mainnet)$/
 const match=/^#\/?((?:(?:arc|hyperevm)-)?(?:testnet|mainnet))(?:\/(overview|balance|liquidity|trading|risk|activity))?\/?$/i.exec(location.hash)
 if(match)return [match[1].toLowerCase(),match[2]?.toLowerCase()||'overview']
 const mode=query.get('v5')
 if(mode==='99901'||mode==='99801')return [mode==='99901'?'mainnet':'testnet','overview']
 for(const key of ['network','env','environment']){
  const name=query.get(key)?.toLowerCase()
  if(allowed.test(name))return [name,'overview']
 }
 try{
  for(const key of ['prommx.2312a.network','prommx-network','balanca-network','balanca-env']){
   const saved=localStorage.getItem(key)?.toLowerCase()
   if(allowed.test(saved))return [saved,'overview']
  }
 }catch{}
 return ['mainnet','overview']
}
if(!fs.readFileSync('monitor.js','utf8').includes('prommx-2312a-preview.julenosinger.workers.dev')||fs.existsSync('.git'))throw Error('DISPOSABLE_2312A_ONLY')
edit('vault/quote-start2311.js',r=>{
 r(/const wantsMainnet=[^\n]+/,destination.toString()+"\nconst [selected,tab]=destination()\nconst wantsMainnet=selected==='mainnet'&&tab==='overview'")
})
edit('index.html',r=>{
 r('PROMMX Protocol · Market simulator','PROMMX Protocol')
 r(/<span id="mode" class="tag">SIMULATION<\/span><\/div><div class="links">.*?<\/div>/,'</div>')
 r('<option value="simulation">Simulation</option>')
 r(/<div id="environments"[^>]*>[\s\S]*?<\/div><div id="theme"/,'<div id="theme"')
 r('Simulation uses separate data. ')
 r(/<main id="overview">[\s\S]*?<\/main>/)
 r('<button id="openRouter" class="plain">Simulate routes ↗</button>')
 r(/<details id="paperMode".*?<\/footer>/,'<footer>Read-only market data · Switching environments clears balances.</footer>')
 r(/,fmt=n=>n\.toFixed\(m\.spec\.base==='BTC'\?4:2\)\nlet m,playing=[^\n]+/)
 r(/function plot\(\)\{[\s\S]*?<\/script>/,"for(const spec of Pricing.markets)el('feedPair').add(new Option(spec.base+' perpetual',spec.base))\n</script>")
 for(const file of ['engine','strategy','multi/protocol','execution/replay','execution/inventory','execution/strategy','execution/orders','execution/reserves','execution/center']){
  r('<script src="'+file+'.js"></script>')
 }
})
edit('multi/view.js',r=>{
 r(', L=ProtocolLab')
 r(' · Other routes in the simulator')
 r(/ const lab=document\.createElement\('section'\)[\s\S]*? return \{select,account,tab,resetMarket\}/,[
  ' function select(key){',
  '  resetMarket()',
  '  chain=C.get(key)',
  '  account(null,null)',
  "  $('includeArc').checked=chain.family==='Arc'",
  "  put('capitalNetwork',chain.family+' '+chain.name)",
  ' }',
  " function tab(key){if(key!=='readTab')resetMarket()}",
  ' return {select,account,tab,resetMarket}'
 ].join('\n'))
})
edit('balances/routes.js',r=>{
 r('Bridge · Simulation','Bridge unavailable')
 r('Funding · Simulation','Funding unavailable')
})
edit('pricing.js',r=>{
 // Preserve real book sizing, tick sizes and the existing walk calculation.
 r(/  \/\/ Illustrative prices[\s\S]*?  function asset\(base\)/,[
  '  const markets=Object.freeze(Object.entries({ETH:1,BTC:0.05,HYPE:60,SOL:30}).map(([base,unit])=>',
  "    Object.freeze({base,unit,min:base==='BTC'?0.0001:0.01})))",
  '  function asset(base)'
 ].join('\n'))
 r(/  function synthetic\([\s\S]*?  \/\/ Signed base amount/,'  // Signed base amount')
 r(/  function quote\(m,book,size,side\)[\s\S]*?return \{asset,markets,synthetic,valid,walk,quote\}/,'  return {asset,markets,walk}')
})
edit('monitor.js',r=>{
 r(" const controls=document.querySelectorAll('#environments button')"," // Do not start a Testnet request for the first option before restoring location.\n $('netSelect').selectedIndex=-1")
 r("const next=selected==='simulation'?null:Networks[selected]","if(!Object.hasOwn(Networks,selected))return\n   const next=Networks[selected]")
 r("['simulation','testnet','mainnet']","['testnet','mainnet']")
 r('   pause()\n')
 r("   controls.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.env===key)))\n")
 r("   $('environments').hidden=active\n")
 r("   $('overview').hidden=active\n")
 r("   document.querySelector('.links').hidden=active\n")
 r("   put('mode',key.toUpperCase())\n")
 r("   if(!active){document.title='PROMMX Protocol · Market simulator';plot();return}\n")
 r("   $('paperMode').open=false\n")
 r("selectFeed(/^https?:$/.test(location.protocol)&&el?'HYPE':m.spec.base)","selectFeed(el?'HYPE':'ETH')")
 r(/ \/\/ The isolated 2311B app[\s\S]*? function remember\(key,replace=false\)/,' '+destination.toString()+'\n function remember(key,replace=false)')
 r("!['mainnet','testnet'].includes(network)","!Object.hasOwn(Networks,network)")
 r("   url.hash=network+'/'+page",[
  "   for(const k of ['env','network','environment','v5']){",
  "    if(/^(simulation|simulator)$/i.test(url.searchParams.get(k)))url.searchParams.delete(k)",
  "   }",
  "   url.hash=network+'/'+page"
 ].join('\n'))
 r("url.searchParams.set('v5',String(adapter.chain))","url.searchParams.set('v5',ChainRegistry.get(network).env==='testnet'?'99801':'99901')")
 r(/   const route=\/\^#.*\n   if\(!route\)return\n   const key=pages\[route\[2\]\][\s\S]*?   remember\(key,true\)/,[
  '   const [network,page]=destination()',
  '   const key=pages[page]',
  "   if(active&&adapter?.key===network&&$('netSelect').value===network&&$(key).getAttribute('aria-pressed')==='true'){remember(key,true);return}",
  '   enter(network)',
  '   view(key)',
  '   remember(key,true)'
 ].join('\n'))
 r(' function selectNetwork(next){',[
  ' function selectNetwork(next){',
  "   if(!Object.hasOwn(Networks,next)){$('netSelect').value=adapter?.key||'mainnet';return}",
  "   try{localStorage.setItem('prommx.2312a.network',next)}catch{}"
 ].join('\n'))
 r(' controls.forEach(btn=>btn.onclick=()=>selectNetwork(btn.dataset.env))\n')
})
edit('worker/build.cjs',r=>{
 r("'index.html','vault/sample.json',","'index.html',")
 // The old page was a hash-only destination. Canonicalize legacy bookmarks
 // using a same-origin redirect that drops obsolete demo state.
 r(' const path=new URL(req.url).pathname',[
  ' const path=new URL(req.url).pathname',
  " if(['GET','HEAD'].includes(req.method)&&/^[/](simulation|simulator)([/](overview|activity|risk|pricing|index[.]html))?[/]?$/i.test(path)){",
  "  const target=new URL(req.url)",
  "  target.pathname='/'",
  "  return Response.redirect(target.href,302)",
  " }"
 ].join('\n'))
})
