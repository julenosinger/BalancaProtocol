'use strict'
// Extend the original Chromium assertions in a throwaway checkout. No HTTP
// calls leave the runner. Keep price, fee, modal, layout and wallet checks.
const fs=require('node:fs'),path=require('node:path'),child=require('node:child_process')
const {edits}=require('../live2312a/stage.cjs')
const dir=path.dirname(require.resolve('../live2311/renewal2311b.browser.cjs'))
const source=fs.readFileSync(path.join(dir,'renewal2311b.browser.cjs'),'utf8')
const extra=edits(source,[
 ['prommx-2311b-preview','prommx-2312a-preview'],
 ['  const first=await snapshot()',`  const hasDepth=async()=>/VWAP 70\\.18 USD/.test((await page.getAttribute('#deskReceive','title'))||'')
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
