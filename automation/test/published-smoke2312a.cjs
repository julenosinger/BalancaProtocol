'use strict'
// Pre-installation baseline or installed smoke, with the same rejecting browser adapter. No substitutions.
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
edit("  if(['GET','HEAD','OPTIONS'].includes(r.method()))",`  if(r.method()==='GET'&&u.origin===origin&&u.pathname==='/intent/fees'){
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
 report.mode='published/reject-only'
 const live=await fetch(origin+'/vault/forge-reader.js',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
 a(live.ok)
 a.equal(createHash('sha256').update(Buffer.from(await live.arrayBuffer())).digest('hex'),expected)
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  await delay(16000)
  await probe(browser,true,390,'0.09',16000)
  if(process.env.SMOKE_BOTH==='1'){
   if(!Number.isFinite(notBefore))throw Error('STOP_RETRY_AFTER')
   await delay(Math.max(20000,notBefore-Date.now()))
   await probe(browser,false,1440,'0.001',16000)
  }
  a.equal(report.browsers.length,process.env.SMOKE_BOTH==='1'?2:1)
  for(const row of report.browsers)a(row.passed&&row.verified>0&&row.calls.length===1)
 }finally{await browser.close()}
})().catch(()=>{report.failure='PUBLISHED_READS';process.exitCode=1})
.finally(()=>{
 report.end=new Date().toISOString()
 writeFileSync('observed/metrics.json',JSON.stringify(report,null,2))
})
`
fs.writeFileSync('automation/test/generated-mobile.cjs',s,{flag:'wx'})
