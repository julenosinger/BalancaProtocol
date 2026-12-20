const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const read=f=>fs.readFileSync(f,'utf8')
const page=read('index.html')
const files=[...page.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])

test('review loads before its callers and the worker includes it via the asset list',()=>{
 assert.equal(files[0],'review.js')
 assert.equal(files.filter(f=>f==='review.js').length,1)
 assert.match(read('worker/build.cjs'),/page.matchAll/)
})
test('no app-native alert, confirm or prompt in source, including inline scripts',()=>{
 for(const f of ['index.html',...files.filter(f=>f!=='vault/forge-reader.js'),'vault/forge-ui.cjs']){
  assert.doesNotMatch(read(f).replace("async function confirm(","async function reviewAction("),/(?:\b(?:window|globalThis)\.|(?<![.\w]))(?:alert|confirm|prompt)\s*\(/g,f)
 }
})
test('financial sends cross the handoff boundary after review',()=>{
 for(const f of ['vault/forge-ui.cjs','trading.js','execution/cloud.js','multi/view.js']){
  const code=read(f)
  assert.ok(code.includes('TxReview.ask(')&&code.indexOf('TxReview.ask(')<code.indexOf('TxReview.handoff'),f)
  assert.doesNotMatch(code,/\.request\(\{method:'(?:eth_sendTransaction|personal_sign|eth_signTypedData_v4)'/)
 }
})
