'use strict'
// Installed smoke. Check isolation before opening either wallet flow.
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
edit("'observed/'+width+'.png'", "'observed/'+width+(buy?'-buy':'-sell')+'.png'")
edit("let notBefore=0","const held=new Map()\nlet notBefore=0")
edit("  const u=new URL(r.url())",`  const u=new URL(r.url())
  const raw=r.headers()['retry-after']
  if(raw!=null){
   const ms=/^[0-9]+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-Date.now()
   const until=Number.isFinite(ms)&&ms<=60000?Date.now()+Math.max(0,ms)+100:Infinity
   held.set(u.origin,Math.max(held.get(u.origin)||0,until))
   if(u.origin===origin&&u.pathname==='/intent/fees')notBefore=Math.max(notBefore,until)
  }`)
edit("  const r=route.request(),u=new URL(r.url())",`  const r=route.request(),u=new URL(r.url())
  while((held.get(u.origin)||0)>Date.now()){
   const wait=held.get(u.origin)-Date.now()
   if(!Number.isFinite(wait)){blocked++;row.safetyStop=true;return route.abort()}
   row.observerDelay=(row.observerDelay||0)+wait
   await delay(wait)
  }`)
s+=`
;(async()=>{
 mkdirSync('observed',{recursive:true})
 report.mode='installed-smoke/reject-only'
 const live=await fetch(origin+'/vault/forge-reader.js',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
 a(live.ok)
 a.equal(createHash('sha256').update(Buffer.from(await live.arrayBuffer())).digest('hex'),expected)
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  const cases=[[true,390,'0.09',16000],[false,1440,'0.001',16000],[true,1440,'0.09',16000],[false,390,'0.001',16000]]
  report.planned=cases
  for(const args of cases){
   if(!Number.isFinite(notBefore))throw Error('STOP_RETRY_AFTER')
   await delay(Math.max(20000,notBefore-Date.now()))
   await probe(browser,...args)
   const v=report.browsers.at(-1)
   if(v.safetyStop||v.blocked||v.visual?.unsafe||v.calls?.length>1||v.calls?.includes('OTHER'))throw Error('SAFETY_STOP')
  }
  a.equal(report.browsers.length,4)
  for(const v of report.browsers)a(v.passed&&v.verified===1&&v.calls.length===1&&v.renewal&&!v.visual.incompleteGas&&v.visual.modalMin>0&&v.visual.modalMin===v.visual.modalMax)
 }finally{await browser.close()}
})().catch(()=>{report.failure='PUBLISHED_READS';process.exitCode=1})
.finally(()=>{
 report.end=new Date().toISOString()
 writeFileSync('observed/metrics.json',JSON.stringify(report,null,2))
})
`
fs.writeFileSync('automation/test/generated-installed.cjs',s,{flag:'wx'})

const nav=fs.readFileSync('automation/test/installed-audit2312a.cjs','utf8').split('async function compare(){')
if(nav.length!==2)throw Error('NAV_HARNESS')
fs.writeFileSync('automation/test/generated-isolation.cjs',nav[0].replace("const pin='7924e337bc8fcead1ad98fe9d9f02c215287180de8d5ea0ea78e1f741f8da18d'","const pin=process.env.READER_SHA256")+
 "\nnavigation().then(()=>{a(data.nav.length===3&&data.nav.every(x=>x.ok));console.log('ISOLATION_OK',data.actualReader)}).catch(e=>{console.log('ISOLATION_FAILED',failure(e));process.exitCode=1})\n",{flag:'wx'})
