'use strict'
// Public browser assets only. No Worker handlers, credentials or deployments.
// The runner and the content publisher must produce the same two digests.
function displayBuild(name,source,inputs){
 function once(body,before,after){
  if(!before||body.split(before).length!==2)throw Error('DISPLAY_DRIFT '+before.slice(0,32))
  return body.replace(before,()=>after)
 }
 function section(body,begin,end){
  const i=body.indexOf(begin),j=body.indexOf(end,i+begin.length)
  if(i<0||j<=i||i!==body.lastIndexOf(begin))throw Error('DISPLAY_SECTION '+begin)
  return body.slice(i,j)
 }
 if(name==='vault/quote-start2311.js'){
  const marker='if((operational&&wantsMainnet||'
  let next=once(source,"cache:'no-store',signal:AbortSignal.timeout(7000)","cache:'no-store',priority:'high',signal:AbortSignal.timeout(7000)")
  const boot=[
   "if(operational&&tab==='overview'&&!document.hidden&&['testnet','mainnet'].includes(selected)){",
   " const link=document.createElement('link')",
   " link.rel='preconnect';link.crossOrigin='anonymous'",
   " link.href=selected==='mainnet'?'https://elysium-rpc.publicnode.com':'https://testnet-rpc.elysium.kinetiq.xyz'",
   " document.head.appendChild(link)",
   " if(selected==='testnet'){",
   "  const requests=new Map()",
   "  for(const part of ['pool','live']){",
   "   const path='/api/v5/'+part+'?network=testnet'",
   "   const ctrl=new AbortController(),at=performance.now()",
   "   const task=fetch(path,{cache:'no-store',redirect:'error',credentials:'omit',priority:'high',",
   "     signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(16500)])}).catch(()=>null)",
   "   requests.set(path,{ctrl,at,task})",
   "  }",
   "  Object.defineProperty(window,'prommxMarket2311a',{value:requests,configurable:true})",
   " }",
   "}"
  ]
  return once(next,marker,boot.join('\n')+'\n'+marker)
 }
 if(name!=='vault/forge-reader.js')throw Error('ASSET_SCOPE')
 const part=(key,first)=>section(inputs[key],first,'module.exports=')
 const publicReads=section(inputs.market,'const blackout=new Map()','// The legacy live endpoint')
 const gap=part('liquidity','function gap(')
 const book=part('bounds','function bounds(')
 const gestures=part('intent','function watchAmount(')
 const depth=part('depth','function reference(')
 let desk=part('desk','function mount(')
 // Resolve only the already installed browser dependencies. Do not link
 // a different transaction handler, price model or review implementation.
 const imports={
  './atomic232.cjs':'vo()', './draft2312.cjs':'z_()', './sale2311.cjs':'S4()',
  './liquidity2312a.cjs':'displayLiquidity2312A', './book-bound.cjs':'displayBounds2312A',
  '../automation/dynamic2312a/display-depth.cjs':'displayDepth2312A',
  '../automation/dynamic2312a/shipping/fee-intent.cjs':'displayInterest2312A'
 }
 for(const [id,value] of Object.entries(imports)){
  const key="require('"+id+"')"
  if(!desk.includes(key))throw Error('DISPLAY_IMPORT')
  desk=desk.split(key).join(value)
 }
 if(desk.includes('require('))throw Error('DISPLAY_LINK')
 desk=once(desk,"[say('Max swap','Swap máximo')","[say('Dynamic PropAMM','PropAMM dinâmica'),say('Inactive','Inativa')],\n   [say('Max swap','Swap máximo')")
 // This view never constructs a transaction. It may suppress review on
 // Testnet until a current V5 market and a usable two-sided book exist.
 const watch=[
  "const selected=$('netSelect').value",
  "if(selected==='testnet'){",
  " const view=state().projection,now=Date.now(),m=view?.market",
  " const reason=!view?.atomic||view.chain!==99801||!m||m.historical?",
  "  say('Testnet pool not verified · retrying','Pool Testnet não verificada · tentando novamente'):displayLiquidity2312A.gap(view,now,pt())",
  " if(reason){",
  "  if(key)reset()",
  "  button.dataset.testnetHold='1';button.dataset.quoteGuard='1';button.disabled=true",
  "  put(out,'—');out.removeAttribute('title');cost.replaceChildren()",
  "  if(view?.chain===99801&&view.atomic&&m&&!m.historical&&typeof m.fee==='bigint'&&m1().valid(m.stamp,now)){",
  "   const dt=document.createElement('dt'),dd=document.createElement('dd')",
  "   dt.textContent=say('Pool fee','Taxa da pool');dd.textContent=display(m.fee,2,2)+'%';cost.append(dt,dd)",
  "  }",
  "  status.dataset.quote='Unavailable';status.dataset.phase='Unavailable';put(status,reason)",
  "  put($('deskRiskText'),say('Dynamic PropAMM inactive','PropAMM dinâmica inativa'))",
  "  return true",
  " }",
  "}",
  "if(button.dataset.testnetHold==='1'){",
  " delete button.dataset.testnetHold;delete button.dataset.quoteGuard",
  " delete status.dataset.quote;delete status.dataset.phase",
  " button.disabled=button.dataset.walletBusy==='1'||!!phase",
  "}"
 ]
 desk=once(desk,'function render(){','function render(){\n'+watch.join('\n')+'\n')
 // Interface only. Keep the release's original data-to-order boundary.
 const ui=[
  'const displayLiquidity2312A=(()=>{',gap,'return {gap,information}})()',
  'const displayBounds2312A=(()=>{',book,'return {gap,bounds}})()',
  'const displayInterest2312A=(()=>{',gestures,'return {watchAmount,usable,due}})()',
  'const displayDepth2312A=(()=>{const indicative=(...args)=>m1().indicative(...args);',depth,'return {reference}})()',
  'const ct0=(()=>{const formatUnits=Z4,parseUnits=G_,route=os,estimate=W_,impact=st0,Depth=ot0;',
  desk,'return mount})();'
 ].join('\n')
 const old=section(source,'function ct0({$:t,state:e,display:n,price:a})','Y_.exports={mount:ct0}')
 for(const s of ['s.dataset.walletBusy','W_({...c,...W}', 'V5_BOOK_LIMIT','os.pricing(c,!0)','prommx-phase'])
  if(!old.includes(s))throw Error('WRONG_DISPLAY')
 let out=once(source,old,ui)
 // Consolidate preloads, valid time and cooldown for the public market.
 const get=section(out,'async function oC(t,e,n){','function cC(t,e){')
 out=once(out,get,'const oC=(()=>{const scope=dy,check=ur;\n'+publicReads+'\nreturn read})();')
 const tape=section(out,'async function KQ(t,e){','dC.exports={read:oC')
 out=once(out,tape,'async function KQ(t,e){try{return await oC(t,"live",e)}catch{return null}}')
 // Retain one balance read only while account and registry object match.
 const wallet=section(out,'function s10(t){','ZD.exports={mount:s10')
 let changed=wallet
 for(const [a,b] of [
  ['function E(){let S=g();if(!S||m!==S.key)return;',
   'let shownAccount,shownNetwork;const belongs=S=>!!S&&S.c===shownNetwork&&S.owner===shownAccount&&S.c===ChainRegistry.get(S.c.key);function E(){let S=g();if(!belongs(S)||m!==S.key)return;'],
  ['m!==S?.key&&(P(),m=S?.key)','!belongs(S)&&(P(),shownAccount=S?.owner,shownNetwork=S?.c),m!==S?.key&&(x=null,m=S?.key)'],
  ['if(!(L.aborted||S.key!==g()?.key))','if(!(L.aborted||!belongs(g())))'],
  ['L.aborted||S.key!==g()?.key||(h=null','L.aborted||!belongs(g())||(h=null'],
  ['!L?.owner||m!==L.key||L.busy','!L?.owner||!belongs(L)||m!==L.key||L.busy'],
  ['!T||T.key!==m||S.w.from!==T.owner','!belongs(T)||T.key!==m||S.w.from!==T.owner']
 ])changed=once(changed,a,b)
 out=once(out,wallet,changed)
 return out
}
function inputs(){
 const fs=require('node:fs'),path=require('node:path')
 const names={market:'market',liquidity:'liquidity',bounds:'book-bound',intent:'fee-intent',depth:'../display-depth',desk:'desk'}
 return Object.fromEntries(Object.entries(names).map(([k,v])=>[k,fs.readFileSync(path.join(__dirname,v+'.cjs'),'utf8')]))
}
module.exports={displayBuild,inputs}
