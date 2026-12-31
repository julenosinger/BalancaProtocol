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
const modules={'renew2311a':'desk','market234':'market','rpc2311c':'rpc','modal2312a':'modal',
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
replace('vault/dashboard.cjs',[
 ['  let q,invalid=false,n,net',`  const gate=$('deskReview')
  const issue=x.chain===99801&&x.atomic?require('./liquidity2312a.cjs').gap(x,Date.now(),br):''
  if(issue){
   gate.dataset.emptyBook='1'
   gate.disabled=true
   put('deskReceive',dash)
   output.removeAttribute('title')
   $('deskCosts').replaceChildren()
   put('liveQuoteStatus',issue)
   put('deskRiskText',issue)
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
