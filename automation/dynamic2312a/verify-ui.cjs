'use strict'
// Extend the original Chromium assertions in a throwaway checkout. No HTTP
// calls leave the runner. Keep price, fee, modal, layout and wallet checks.
const fs=require('node:fs'),path=require('node:path'),child=require('node:child_process')
const {edits}=require('../live2312a/stage.cjs')
const dir=path.dirname(require.resolve('../live2311/renewal2311b.browser.cjs'))
const source=fs.readFileSync(path.join(dir,'renewal2311b.browser.cjs'),'utf8')
const extra=edits(source,[
 ['prommx-2311b-preview','prommx-2312a-preview'],
 ["state:$('liveQuoteStatus').dataset.quote,message:", "state:$('liveQuoteStatus').dataset.quote,renewing:$('liveQuoteStatus').dataset.renewing==='1',message:"],
 ["a(count>=3);a(traces.some(x=>x.state==='Updating'))",`a(count>=3)
  a(traces.some(x=>x.renewing),'a real renewal was observed')
  a(traces.every(x=>x.state==='Ready'&&!x.disabled),'no review flicker during successful renewals')
  console.log('REVIEW_RENEWAL_STABLE',width,count)`],
 ['  const first=await snapshot()',`  const hasDepth=async()=>/VWAP 70\\.18 USD/.test((await page.getAttribute('#deskReceive','title'))||'')
  // A late terminal event is possible when history navigation changes
  // the selection before an open review finishes. Keep walletBusy distinct.
  const locked=await page.evaluate(()=>{
   const select=document.getElementById('netSelect'),button=document.getElementById('deskReview')
   const phase=detail=>window.dispatchEvent(new CustomEvent('prommx-phase',{detail}))
   phase('Reviewing')
   const held=button.disabled
   select.value='testnet'
   phase('')
   select.value='mainnet'
   // Tab navigation synchronizes the real wallet state on every render.
   window.dispatchEvent(new CustomEvent('balanca-tab',{detail:'homeTab'}))
   return held
  })
  a.equal(locked,true)
  // The terminal event while inactive must be sufficient by itself.
  await ready()
  const guarded=await page.evaluate(()=>{
   const button=document.getElementById('deskReview'),prior=button.dataset.walletBusy
   const done=()=>window.dispatchEvent(new CustomEvent('prommx-phase',{detail:''}))
   button.dataset.walletBusy='1'
   done()
   const held=button.disabled
   if(prior===undefined)delete button.dataset.walletBusy
   else button.dataset.walletBusy=prior
   done()
   return held
  })
  a.equal(guarded,true)
  await ready()
  a.equal((await snapshot()).attempts.length,0)
  console.log('REVIEW_NAVIGATION_PASS',width)
  const first=await snapshot()
  a.ok(await hasDepth(),'external book quote must label VWAP')`],
 ["  await save('expired');await sample()",`  await save('expired');await sample()
  a.equal(await hasDepth(),false,'an expired VWAP cannot accompany a retained estimate')`],
 ["  await ready();await sample();await save('recovered')",`  await ready();await sample();await save('recovered')
  a.ok(await hasDepth(),'fresh quote must restore VWAP')`]
])
const file=path.join(dir,'recovery-2312a-'+process.pid+'.cjs')
const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'vw-'))
fs.writeFileSync(file,extra,{flag:'wx'})
try{
 child.execFileSync(process.execPath,[file,path.resolve(process.argv[2])],{cwd,stdio:'inherit',timeout:130000})
}finally{fs.unlinkSync(file)}
