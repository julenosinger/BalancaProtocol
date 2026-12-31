'use strict'
// Operates solely on the disposable browser build. Keep every stylesheet
// byte, its position in the cascade and the release's existing CSP.
const a=require('node:assert/strict')
const files=['strategy.css','balances/view.css','multi/view.css','dashboard.css','vault/liquidity.css','vault/margin237.css']
const link=name=>'<link rel="stylesheet" href="'+name+'">'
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
 replace('vault/swap-wallet.cjs',[
  ['if(x&&!x.owner&&!document.hidden&&!x.busy)require(',
   "if(x&&!x.owner&&!document.hidden&&!x.busy&&!$('txReview')?.open&&!$('accountMenu')?.classList.contains('wrong'))require("],
  [" connect.addEventListener('pointerenter',prepareHeader)\n connect.addEventListener('focus',prepareHeader)",
   " require('./wallet-head.cjs').listen([connect,$('connect')],prepareHeader)"]
 ])
}
module.exports={assemble,files}
