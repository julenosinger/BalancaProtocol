'use strict'
// Version-specific build inputs. Refuse to overwrite the checkout or to
// apply a patch to ambiguous or changed source. No publication or bindings.
const fs=require('node:fs'),{createHash}=require('node:crypto')
const read=p=>fs.readFileSync(p,'utf8')
const a=require('node:assert/strict')
a(!fs.existsSync('.git'))
const entry='worker/parallel2312a.mjs'
const source=read(entry),app=read(__dirname+'/app.mjs')
a.equal(createHash('sha256').update(source).digest('hex'),'9f10f67d6fd3109aea2c5cfb2a60a60b2c5e8ce1df5a2a115c80197baf7cf9f1')
for(const [begin,end] of [['function sanitize(','// Deliberately'],["if(u.pathname==='/api/public-pool/proofs')","if(!['GET','HEAD'].includes(req.method))"]]){
 const slice=s=>{
  const i=s.indexOf(begin),j=s.indexOf(end,i)
  a(i>=0&&j>i)
  return s.slice(i,j)
 }
 a.equal(slice(source),slice(app))
}
fs.writeFileSync(entry,app)
const modules={'book-bound':'book-bound','wallet-head':'wallet-head','renew2311a':'desk','market234':'market','rpc2311c':'rpc','modal2312a':'modal',
 'liquidity2312a':'liquidity','review2312a':'review','depth237a':'depth'}
for(const [to,from] of Object.entries(modules))
 fs.copyFileSync(__dirname+'/'+from+'.cjs','vault/'+to+'.cjs')
function replace(file,changes){
 let s=read(file)
 for(const [from,to] of changes){
  a.equal(s.split(from).length,2,file+' drift '+from.slice(0,42))
  s=s.replace(from,()=>to)
 }
 fs.writeFileSync(file,s)
}
replace('vault/intent-route239.cjs',[
 ['lastFee={frame,renewal:', 'lastFee={at:r.at,frame,renewal:'],
 ['r.at<lastFee.frame.at','r.at<lastFee.at||frame.at<lastFee.frame.at'],
 ['|paused|candles|capacity|','|paused|candles|liquidity|risk|coverage|capacity|'],
 ['STALE|UNAVAILABLE|NO_MARKET|TIMEOUT)$','STALE|UNAVAILABLE|NO_MARKET|LIMIT|CANDLES|NO_LIQUIDITY|INCONSISTENT|COVERAGE|TIMEOUT)$'],
 ["const active=await (inflight||pricing(c))","const active=await (inflight||pricing(c,(schedule(c)?.until??0)<=Date.now()+1500))"],
 ['Number.isFinite(ms)?Math.max(0,ms):0','Number.isSafeInteger(ms)?Math.max(0,ms):30000']
])
// Pool failures stay inside the budget. Retain the last dated projection
// for display. Existing freshness and independent review gates still apply.
replace('vault/forge-ui.cjs',[[`.then(raw=>V.projection(c,raw)).catch(async()=>{
    if(!selected())return
    const m=await Atomic.release(c,signal),s=await Atomic.open(ChainRegistry,c,signal,m)
    return {...await require('./operations.cjs').readProjection(s),deploymentEvents:m.events}
   }).then(row=>{`,'.then(raw=>V.projection(c,raw)).then(row=>{']])
replace('vault/live-model.cjs',[
 ["error:raw.lastError||raw.indexError,errors:t?.errors||{}", "error:raw.lastError||raw.indexError,errors:t?.errors||{},riskWindow:c.chain===99801?raw.riskWindow:undefined"]
])
replace('vault/dashboard.cjs',[
 ['  let q,invalid=false,n,net',`  const gate=$('deskReview')
  const issue=x.chain===99801&&x.atomic?require('./liquidity2312a.cjs').gap(x,Date.now(),br):''
  if(issue){
   gate.dataset.emptyBook='1'
   gate.disabled=true
   put('deskReceive',dash)
   output.removeAttribute('title')
   const fees=$('deskCosts')
   fees.replaceChildren()
   // Keep the verified fee visible even during a real liquidity veto. No
   // receive amount, review or execution control comes from the rate alone.
   if(s&&s.chain===99801&&!s.historical&&MarketView.valid(s.stamp,Date.now())&&typeof s.fee==='bigint'){
    const dt=document.createElement('dt'),dd=document.createElement('dd')
    dt.textContent=br?'Taxa da pool':'Pool fee'
    dd.textContent=display(s.fee,2,2)+'%'
    fees.append(dt,dd)
   }
   put('liveQuoteStatus',issue)
   put('deskRiskText',require('./liquidity2312a.cjs').information(x,Date.now(),br)||issue)
   return
  }
  if(gate.dataset.emptyBook){
   delete gate.dataset.emptyBook
   gate.disabled=gate.dataset.walletBusy==='1'||gate.dataset.quoteGuard==='1'
  }
  let q,invalid=false,n,net`],
 ['  if(steady&&!steady.canReview())return',`  if(projection?.chain===99801&&projection.atomic&&require('./liquidity2312a.cjs').gap(projection,Date.now()))return
  if(steady&&!steady.canReview())return`]
])
// The eight known *historical* Testnet transactions use verifyDebit,
// including signed envelope, before/after state, finality and parent checks.
// No receipt is fabricated. Any other transaction still uses feeProof.
const archived=require('../../v5/testnet-history233.json')
a.equal(new Set(archived.hashes).size,8)
a(archived.hashes.every((h,i)=>h===archived.history[i].tx))
replace('worker/deploy23.cjs',[
 [" check(key.chain===p.chain&&hash(key.hash),'WRONG_SCOPE')",` check(key.chain===p.chain&&hash(key.hash),'WRONG_SCOPE')
 if(key.chain===99801&&${JSON.stringify(archived.hashes)}.includes(key.hash))return null`],
 ["'/api/activation?network='+p.network,{cache:'no-store',signal:", "'/api/activation?network='+p.network,{cache:'no-store',credentials:'omit',redirect:'error',signal:"]
])
const tag='<script src="vault/forge-reader.js"></script>'
const head='<link rel="preload" href="vault/quote-start2311.js" as="script">'
replace('index.html',[[head,'<link rel="preload" href="vault/forge-reader.js" as="script" fetchpriority="high"><link rel="preload" href="review.js" as="script">'+head],[tag,tag+'<script src="vault/dynamic2312a.js"></script>']])
require('../../../vault/node_modules/esbuild').buildSync({entryPoints:[__dirname+'/economy-panel.cjs'],
 bundle:true,minify:true,platform:'browser',globalName:'DynamicPanel',outfile:'vault/dynamic2312a.js'})
// Three round trips for the display. Preserve the trailing canonical
// header, independent wallet-time verification and the full rate backoff.
// No balance, native amount, nonce or allowance is cached across accounts.
fs.copyFileSync(__dirname+'/balances.mjs','vault/fast-balances.mjs')
replace('vault/quote-start2311.js',[
 ["if((operational&&wantsMainnet||","// Resolve network before any speculative access. Do not contact an executor\n// or send wallet data on Testnet. Reuse each anonymous response only once.\nif(operational&&tab==='overview'&&!document.hidden&&['mainnet','testnet'].includes(selected)){\n const link=document.createElement('link')\n link.rel='preconnect'\n link.crossOrigin='anonymous'\n link.href=selected==='mainnet'?'https://elysium-rpc.publicnode.com':'https://testnet-rpc.elysium.kinetiq.xyz'\n document.head.appendChild(link)\n if(selected==='testnet'){\n  const requests=new Map()\n  for(const part of ['pool','live']){\n   const path='/api/v5/'+part+'?network=testnet'\n   const ctrl=new AbortController()\n   const at=performance.now()\n   const task=fetch(path,{cache:'no-store',redirect:'error',credentials:'omit',priority:'high',\n    signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(16500)])}).catch(()=>null)\n   requests.set(path,{ctrl,at,task})\n  }\n  Object.defineProperty(window,'prommxMarket2311a',{value:requests,configurable:true})\n }\n}\n"+"if((operational&&wantsMainnet||"]
])
replace('vault/swap-wallet.cjs',[
 ["const sources=c.chain===99901?['wallet','wallet-backup']:['wallet']",
  "const sources=registry.groupWallet&&read===snapshot?require('./wallet-head.cjs').sources(c):c.chain===99901?['wallet','wallet-backup']:['wallet']"],
 ["b=await registry.block(c,raw)","b=await require('./wallet-head.cjs').take(registry,c,raw,provider,signal)"],
 [" connect.onclick=()=>$('lpConnect').click()",` const prepareHeader=()=>{
  const x=scope()
  if(x&&!x.owner&&!document.hidden&&!x.busy)require('./wallet-head.cjs').warm(ChainRegistry,x.c)
 }
 connect.addEventListener('pointerenter',prepareHeader)
 connect.addEventListener('focus',prepareHeader)
 connect.onclick=()=>{prepareHeader();$('lpConnect').click()}`],
 ["require('../worker/aggregate.mjs').aggregate(raw,b,entries)","require('./fast-balances.mjs').aggregate(raw,b,entries)"],
 ["if(signal.aborted||source===sources.at(-1)||/Wrong |Invalid token|Invalid native|Unknown network/",
  "if(signal.aborted||source===sources.at(-1)||/Wrong |Invalid token|Invalid native|Unknown network|checkpoint changed|Invalid grouped|Invalid RPC|stale block/"]
])
replace('multi/registry.js',[
 ['{capacity:1,spacing:260,timeout:2900}', '{capacity:1,spacing:260,timeout:2900,display:true}']
])
replace('balances/common.js',[
 ["if(!res.ok)throw Object.assign(Error('Source unavailable · HTTP '+res.status),",
  "if(res.ok&&res.headers?.has?.('Retry-After'))throw Object.assign(Error('RPC rate limit'),{status:429,retryAfter:res.headers.get('Retry-After')})\n   if(!res.ok)throw Object.assign(Error('Source unavailable · HTTP '+res.status),"]
])
replace('multi/reads.js',[
 ["if(attempt>=2||delay>6000){","if(attempt>=(display?1:2)||delay>6000||display&&delay>=timeout){"],
 ["const delay=Math.max(retry||0,500*2**attempt)", "const delay=Math.max(Number.isSafeInteger(retry)?Math.max(0,retry):header?30000:0,500*2**attempt)"],
 ['capacity=2,spacing=650}', 'capacity=2,spacing=650,display=false}'],
 ['const remaining=Math.max(lane.until,lane.breaker[category]||0)-now()',`// Spacing after a successful grouped call governs subsequent calls.
      // The final header may proceed. Server backoff still applies to all reads.
      const header=display&&jobs.length===1&&jobs[0].body.method==='eth_getBlockByNumber'&&
       /^0x[0-9a-f]+$/i.test(jobs[0].body.params[0])
      const remaining=Math.max(lane.until,lane.breaker[category]||0,header?0:lane.callsUntil||0)-now()`],
 ["if(batch&&jobs.some(j=>j.body.method==='eth_call'))lane.until=",
  "if(batch&&jobs.some(j=>j.body.method==='eth_call'))lane[display?'callsUntil':'until']="],
 ["if(jobs.length>1&&e.status===400){","if(jobs.length>1&&e.status===400&&!e.retryAfter){"],
 ["if(!transient(e))throw unavailable(e,methods)",`if(!transient(e)){
        if(e.retryAfter||e.status===409){
         const h=e.retryAfter,d=h&&(/^\\d+$/.test(h)?Number(h)*1000:Date.parse(h)-now())
         lane.until=Math.max(lane.until,now()+Math.max(1000,Number.isSafeInteger(d)?d:h?30000:0))
        }
        throw unavailable(e,methods)
       }`]
])

require('./startup.cjs').assemble(read,fs.writeFileSync,replace)
