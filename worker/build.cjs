// Run from repo root after npm ci --prefix vault. Bundle to stdout only.
const {buildSync}=require('../vault/node_modules/esbuild')
const fs=require('node:fs'),crypto=require('node:crypto')
// The offline V4 simulator retains its historical artwork. All hosted routes share the new lockup.
let page=fs.readFileSync('index.html','utf8').replaceAll('Balança','PROMMX')
 .replace(/<p>Sign in with an EVM account for 15 minutes\.[^<]*<\/p>/, '<p>Private journal sync stays on the original site. This isolated preview keeps wallet submissions on this device.</p>')
 .replace('<div class="row"><button id="journalAuth"', '<div hidden inert><button id="journalAuth"')
 .replace('<p id="syncState"', '<p hidden id="syncState"')
 .replace(/M17 4v25M10 29[^"]+/, 'M5 29V5h10a7 7 0 0 1 0 14H5M16 15l13 14M29 15L16 29')
if(process.env.PROMMX_PARALLEL2311A==='99901'){
 const script='<script src="vault/quote-start2311.js"></script>'
 const hint='<link rel="preload" href="vault/quote-start2311.js" as="script">'
 if(page.split(script).length!==2||page.split(hint).length!==2)throw Error('Ambiguous start script')
 // Start the three existing public reads before the parser reaches the UI.
 page=page.replace(script,'').replace(hint,script)
}
const names=['index.html','vault/sample.json',...Array.from(page.matchAll(/(?:href|src)="([a-z0-9./-]+\.(?:js|css))"/g),m=>m[1])]
const files=Object.fromEntries(names.map(f=>['/'+f,fs.readFileSync(f,'utf8')]))
if(process.env.PROMMX_SETTLEMENT_BUILD==='239'){
 files['/review.js']=require('../vault/bundle-settlement239.cjs').review(files['/review.js'])
}
files['/index.html']=page
files['/about']=fs.readFileSync('worker/about237.html','utf8').replace('<!--tokens-->',page.split('<style>')[1].split('html{scroll-behavior')[0])
const ui=fs.readFileSync('worker/identities.html','utf8')
files['/mainnet/setup']=ui.replace('/* BASE21 */',page.split('<style>')[1].split('html{scroll-behavior')[0])
 .replace('<!-- LOGO21 -->',page.match(/<header>.*?(<svg.*?<\/svg>)/)[1])
files['/mainnet/identities.js']=buildSync({entryPoints:['worker/identities.cjs'],bundle:true,platform:'browser',
 target:'es2022',minify:true,write:false,legalComments:'inline'}).outputFiles[0].text
// Treasury-only V5 ceremony on its own URL. Never inject its code into the V4 app.
files['/v5/testnet']=files['/mainnet/setup'].split('<main class="setup">')[0]
 .replace('/mainnet/identities.js','/v5/deploy.js').replace('Mainnet setup','Experimental V5')
 .replace('/#mainnet/overview','/#testnet/overview').replace('Elysium Mainnet · 99901','Elysium Testnet · 99801')
 +'<main class="setup">'+fs.readFileSync('worker/deploy23.html','utf8')
files['/v5/mainnet']=files['/v5/testnet'].replaceAll('Testnet','Mainnet').replaceAll('99801','99901')
 .replace('/#testnet/overview','/#mainnet/overview').replace('V4 remains active.', 'No Testnet assets are used.')
 .replace('<a href="/v5/manifest.json">Review deployment manifest ↗</a>','<a href="/mainnet/setup">Set up nine identities ↗</a>')
 .replace('<div id="scope"',`<label>Public roles.json from Mainnet setup<input id="rolesFile" type="file" accept=".json"></label>
 <label>Maximum gas price (gwei)<input id="priceCap" inputmode="decimal" placeholder="Enter your ceiling"></label>
 <div class="buttons"><button id="usePlan">Load &amp; check plan</button><button disabled id="downloadPlan">Export manifest</button></div><div id="scope"`)
files['/v5/compiler.json']=fs.readFileSync('automation/v5/compiler232.json','utf8')
require('../automation/v5/portable232.cjs').compiler(files['/v5/compiler.json'])
files['/v5/manifest.json']=fs.readFileSync('automation/v5/manifest23.json','utf8')
files['/v5/deploy.js']=buildSync({entryPoints:['worker/deploy23.cjs'],bundle:true,platform:'browser',
 target:'es2022',minify:true,write:false,legalComments:'inline'}).outputFiles[0].text
const hash=crypto.createHash('sha256').update(page.split('<script>')[1].split('</script>')[0]).digest('base64')
const headers={
 'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self' 'sha256-"+hash+"'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://testnet-rpc.elysium.kinetiq.xyz https://rpc.elysium.kinetiq.xyz https://elysium-rpc.publicnode.com https://api.hyperliquid.xyz https://api.hyperliquid-testnet.xyz https://gateway-api.circle.com https://gateway-api-testnet.circle.com https://rpc.hyperliquid.xyz https://rpc.hyperliquid-testnet.xyz https://rpc.mainnet.arc.io https://rpc.testnet.arc.io; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'
}
const style=page.split('<style>')[1].split('html{scroll-behavior')[0]
const define={BASE_CSS:JSON.stringify(style),LIGHT_TOKENS:JSON.stringify(style.match(/body\.light\{([^}]+)\}/)[1]),
 LOGO:JSON.stringify(page.match(/<header>.*?(<svg.*?<\/svg>)/)[1])}
const runtime=require('../automation/v5/runtime234.cjs').reader()
// Inactive, old and historical builds cannot call a private LP binding.
const pool2311a=process.env.PROMMX_PARALLEL2311A==='99901'&&require('../vault/public-lp2311.json').active===true
const code=buildSync({stdin:{contents:`import mainnetRelease from './automation/v5/mainnet-history234.json'
import {observe as monitor238} from './worker/observe238.mjs'
import {margin} from './worker/margin237.mjs'
import {center} from './worker/center234.mjs'
import {serve} from './automation/status.mjs'
import {archive236,v5market} from './worker/market234.mjs'
const verifiedMarkets=${JSON.stringify(runtime)}
import testnetRelease from './automation/v5/testnet-history233.json'
import {guardianReceipt,feeReceipt} from './worker/guardian-receipt.cjs'
import {quote as atomicQuote} from './worker/v5quote232.mjs'
import {pilot} from './worker/pilot23.mjs'
import {quorum} from './worker/quorum234a.mjs'
import {journal} from './worker/journal.mjs'
import {protocol,tick} from './worker/protocol.mjs'
import {wallet} from './worker/wallet.mjs'
import {activation} from './worker/activation.mjs'
import {atomic} from './worker/atomic.mjs'
import {live,market} from './worker/live.mjs'
const files=${JSON.stringify(files)}
export default {
 ${pool2311a?"publicPoolProofs:require('./worker/pool-proofs2311a.cjs').serve,":""}
 async scheduled(event,env,ctx){ctx.waitUntil(monitor238(event,env,verifiedMarkets))},
 async fetch(req,env,ctx){
 const path=new URL(req.url).pathname
 // Dedicated release. Scheduled reads only. No SQL binding, private journal or policy writes.
 if(env?.PROMMX_SCOPE==='PUBLIC_PROOFS_ONLY'||new URL(req.url).hostname==='prommx-237-preview.julenosinger.workers.dev'){
  const read=['GET','HEAD'].includes(req.method)
  if(path==='/api/v5/permit'||path==='/api/journal'||!read&&
     !['/api/wallet','/api/v5/quote','/api/v5/reconcile','/api/v5/preflight'].includes(path))
   return Response.json({error:'ISOLATED_PREVIEW_NO_ADMIN_WRITES'},{status:403})
  if(['/api/protocol/health','/api/protocol','/api/live'].includes(path)){
   const target=new URL(path,'https://balanca-automation-preview.julenosinger.workers.dev')
   target.search=new URL(req.url).search
   try{
    const reply=await fetch(target.href,{method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(15500)})
    if(reply.headers.get('content-type')?.includes('application/json'))
     return new Response(reply.body,{status:reply.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
   }catch{}
   return Response.json({error:'READ_UNAVAILABLE'},{status:503})
  }
 }
 if(path==='/theme.js')return serve(req,env)
 if(path==='/automation'||path==='/operations')return center(req,env,ctx,verifiedMarkets)
 if(['/api/v5/margin','/api/v5/mandate-log','/api/v5/funding','/api/v5/native'].includes(path))return margin(req,verifiedMarkets)
 if(path==='/api/v5/guardian-receipt')return guardianReceipt(req)
 if(path==='/api/v5/fee-receipt')return feeReceipt(req)
 if(['/api/v5/quorum','/api/v5/quorum/check','/api/v5/preflight','/api/v5/permit'].includes(path))return quorum(req,env,verifiedMarkets)
 if(path==='/api/v5/quote'||path==='/api/v5/reconcile')return atomicQuote(req,env,verifiedMarkets)
 if(path==='/api/v5/history')return archive236(req,ctx,verifiedMarkets,env)
 if(path==='/api/v5/live'||path==='/api/v5/pool')return v5market(req,ctx,verifiedMarkets,env)
 if(path==='/api/v5/release'&&req.method==='GET'){
  const network=new URL(req.url).searchParams.get('network')
  const id=network==='mainnet'?99901:network==='testnet'?99801:null
  const record=id===99901?JSON.stringify(mainnetRelease):id===99801?JSON.stringify(testnetRelease):null
  if(id&&record){
   const {input,hashes,price,planHash,history,gas,finalized}=JSON.parse(record)
   if(input.chain===id&&hashes?.length===8)return Response.json({input,hashes,price,planHash,history,gas,finalized},{headers:{'Cache-Control':'no-store'}})
  }
  return Response.json({error:'NO_VERIFIED_RELEASE'},{status:404})
 }
 if(path==='/api/v5/pilot')return pilot(req,env,ctx)
 if(path==='/api/wallet')return wallet(req)
 if(path==='/api/atomic')return atomic(req,env)
 if(path==='/api/activation')return activation(req,env)
 if(path==='/api/market')return market(req,env)
 if(path==='/api/live')return live(req,env)
 if(path==='/api/protocol'||path==='/api/protocol/health')return protocol(req,env)
 if(path==='/api/journal')return journal(req,env)
 const key=path==='/'?'/index.html':path
 if(!['GET','HEAD'].includes(req.method)||!Object.hasOwn(files,key))return new Response(null,{status:404})
 return new Response(req.method==='HEAD'?null:files[key],{headers:{...${JSON.stringify(headers)},
 'Content-Type':(key.endsWith('.json')?'application/json':key.endsWith('.js')?'application/javascript':key.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8'}})
}}`,resolveDir:process.cwd()},define,bundle:true,platform:'browser',format:'esm',target:'es2022',minify:true,write:false,legalComments:'inline'})
process.stdout.write(code.outputFiles[0].contents)
