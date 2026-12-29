'use strict'
// A single rejecting browser, public APIs, and the new candidate reader. Not a deployed sample.
const fs=require('node:fs')
const source=fs.readFileSync('automation/test/operations-clock2312a.cjs','utf8')
const parts=source.split('\n;(async()=>{\n mkdirSync')
if(parts.length!==2)throw Error('HARNESS')
let s=parts[0]
function edit(a,b){
 if(s.split(a).length!==2)throw Error('HARNESS_DRIFT')
 s=s.replace(a,()=>b)
}
edit("page.route('**/*',route=>","page.route('**/*',async route=>")
edit("  if(['GET','HEAD','OPTIONS'].includes(r.method()))",`  if(r.method()==='GET'&&u.origin===origin&&u.pathname==='/vault/forge-reader.js')
   return route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',path:process.env.CANDIDATE_READER,headers:{'cache-control':'no-store'}})
  if(r.method()==='GET'&&u.origin===origin&&u.pathname==='/intent/fees'){
   if((row.reads=(row.reads||0)+1)>16||!Number.isFinite(notBefore)){blocked++;row.safetyStop=true;return route.abort()}
   while(Date.now()<notBefore){
    const ms=notBefore-Date.now()
    if(!Number.isFinite(ms)){blocked++;return route.abort()}
    row.observerDelay=(row.observerDelay||0)+ms
    await delay(ms)
   }
  }
  if(['GET','HEAD','OPTIONS'].includes(r.method()))`)
edit("at(-1)?.ms!=null)","at(-1)?.ms!=null,null,{timeout:90000})")
edit('timeout:14000','timeout:30000')
edit("  reason+='_'+(['Waiting for the fee'", "  if(/Recovery stopped|Recuperação interrompida/.test(note))reason+='_RECOVERY_EXHAUSTED'\n  else reason+='_'+(['Waiting for the fee'")
s+=`
;(async()=>{
 mkdirSync('observed',{recursive:true})
 report.mode='candidate-reader/live-apis/reject-only'
 a.equal(createHash('sha256').update(readFileSync(process.env.CANDIDATE_READER)).digest('hex'),expected)
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  await delay(16000)
  await probe(browser,true,390,'0.09',16000)
  const row=report.browsers[0]
  a(row.passed&&row.verified>0&&row.calls.length===1)
 }finally{await browser.close()}
})().catch(()=>{report.failure='MIXED_MOBILE';process.exitCode=1})
.finally(()=>{
 report.end=new Date().toISOString()
 writeFileSync('observed/metrics.json',JSON.stringify(report,null,2))
})
`
fs.writeFileSync('automation/test/generated-mobile.cjs',s,{flag:'wx'})
