'use strict'
// Navigation only. Preserve the user's market selection, the existing
// V5 route, the transaction guards and every source of financial state.
function testnetBuild(name,source){
 if(name!=='vault/forge-reader.js')throw Error('ASSET_SCOPE')
 const anchor=" const reason=!view?.atomic||view.chain!==99801||!m||m.historical?"
 const risk="  put($('deskRiskText'),say('Dynamic PropAMM inactive','PropAMM dinâmica inativa'))"
 function replaceOnce(body,marker,change){
  if(body.split(marker).length!==2)throw Error('DISPLAY_SECTION')
  return body.replace(marker,()=>change)
 }
 const next=replaceOnce(source,anchor,[
  " const needsV5=operational&&!vo().selected(ChainRegistry.get('testnet'))",
  " const reason=needsV5?say('Testnet V5 not selected','Testnet V5 não selecionada'):",
  "  !view?.atomic||view.chain!==99801||!m||m.historical?"
 ].join('\n'))
 // Reuse the existing status line. No silent market change. A deliberate
 // user navigation starts a new public read, never carrying an amount,
 // cached offer, pending consent, wallet address or URL parameters.
 const line="status.dataset.phase='Unavailable';put(status,reason)"
 const paint=replaceOnce(next,line,"status.dataset.phase='Unavailable';if(!needsV5||!status.querySelector('a'))put(status,reason)")
 return replaceOnce(paint,risk,[
  risk,
  "  if(needsV5&&!status.querySelector('a')){",
  "   const jump=document.createElement('a')",
  "   jump.href='/?v5=99801#testnet/overview'",
  "   jump.textContent=say('Open Testnet V5','Abrir Testnet V5')",
  "   status.replaceChildren(document.createTextNode(reason+' · '),jump)",
  '  }'
 ].join('\n'))
}
module.exports={testnetBuild}
