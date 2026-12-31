'use strict'
// Operates solely on the disposable browser build. Keep every stylesheet
// byte, its position in the cascade and the release's existing CSP.
const a=require('node:assert/strict')
const files=['strategy.css','balances/view.css','multi/view.css','dashboard.css','vault/liquidity.css','vault/margin237.css']
const link=name=>'<link rel="stylesheet" href="'+name+'">'

function walletScope(replace){
 // A quote belongs to the visible form. A verified balance belongs to
 // the V5 network object and the same owner, across the two swap tabs.
 replace('vault/swap-wallet.cjs',[
  [' let key,controller,reading,wallet,last,quote,due=0,failures=0',
   ` let key,controller,reading,wallet,last,quote,due=0,failures=0
 let account,config
 const belongs=x=>!!x&&x.c===config&&x.owner===account&&x.c===ChainRegistry.get(x.c.key)`],
  ['  if(key!==x?.key){clear();key=x?.key}',
   `  if(!belongs(x)){
   clear()
   config=x?.c
   account=x?.owner
  }
  if(key!==x?.key){quote=null;key=x?.key}`],
  ["    if(signal.aborted||x.key!==scope()?.key)return\n    if(last",
   "    if(signal.aborted||!belongs(scope()))return\n    if(last"],
  ["    if(signal.aborted||x.key!==scope()?.key)return\n    // Do not erase",
   "    if(signal.aborted||!belongs(scope()))return\n    // Do not erase"],
  ["  if(!x||key!==x.key)return","  if(!belongs(x)||key!==x.key)return"],
  ["  if(!x?.owner||key!==x.key||x.busy)return","  if(!x?.owner||!belongs(x)||key!==x.key||x.busy)return"],
  ["  if(!x||x.key!==key||q.w.from!==x.owner","  if(!belongs(x)||x.key!==key||q.w.from!==x.owner"]
 ])
}
function assemble(read,write,replace){
 const css=files.map(read)
 for(const sheet of css)a.ok(sheet.length>0&&!/@(import|namespace|charset|layer)\b|url\s*\(|<\/style|\uFEFF/i.test(sheet),'CSS dependency')
 const joined=css.join('\n')
 write('display2312a.css',joined,{flag:'wx'})
 a.equal(read('display2312a.css'),joined)
 replace('index.html',[[files.map(link).join(''),link('display2312a.css')]])
 // Prioritize just the already scheduled anonymous request, preserving its
 // network selection, timeout, one-shot consumption and all error paths.
 replace('vault/quote-start2311.js',[
  ["cache:'no-store',signal:AbortSignal.timeout(7000)","cache:'no-store',priority:'high',signal:AbortSignal.timeout(7000)"]
 ])
 replace('review.js',[['   t.timer=setInterval(tick,200)\n   tick()',
  '   t.timer=setInterval(tick,200)\n   watch?.onUpdate?.(tick)\n   tick()']])
 walletScope(replace)
 replace('monitor.js',[
  ['if(restore&&window.ethereum)wallet.connect(window.ethereum,false)',
   `if(restore&&window.ethereum){
    window.dispatchEvent(new Event('prommx-restore-display'))
    wallet.connect(window.ethereum,false)
   }`]
 ])
 replace('vault/swap-wallet.cjs',[
  ['if(x&&!x.owner&&!document.hidden&&!x.busy)require(',
   "if(x&&!x.owner&&!document.hidden&&!x.busy&&!$('txReview')?.open&&!$('accountMenu')?.classList.contains('wrong'))require("],
  [" connect.addEventListener('pointerenter',prepareHeader)\n connect.addEventListener('focus',prepareHeader)",
   " require('./wallet-head.cjs').listen([connect,$('connect')],prepareHeader)\n window.addEventListener('prommx-restore-display',()=>queueMicrotask(prepareHeader))"]
 ])
}
module.exports={assemble,files,walletScope}
