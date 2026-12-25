import config from './config.cjs'
import cycle from './cycle.cjs'
const {pins,validate}=config
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; connect-src 'self'; base-uri 'none'; form-action 'none'"}
const display=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function units(raw,decimals){
 if(raw==null)return '—'
 const v=BigInt(raw),amount=(v<0n?-v:v).toString().padStart(decimals+1,'0')
 return (v<0n?'-':'')+amount.slice(0,-decimals)+(('.'+amount.slice(-decimals)).replace(/0+$/,'').replace(/\.$/,''))
}
const time=x=>Number.isFinite(x)?new Date(x).toISOString().replace('T',' ').replace(/\.\d+Z$/,' UTC'):'—'
function summary(row){
 const data=JSON.parse(row.details)
 return {at:row.finished,status:row.status,stage:data.stage,state:data.steps?.at(-1)?.state,reason:data.reason,action:data.decision?.action,block:data.block?.number,
  paused:data.paused,current:data.decision?.current,validUntil:data.decision?.validUntil,firstUntil:data.decision?.firstUntil,gas:data.gas,
  available:data.available,position:data.position,belowMinimum:data.belowMinimum,infoAt:data.info?.at,nativeAt:data.native?.at,
  sequence:data.sequence,nonce:data.simulation?.nonce,pendingNonce:data.simulation?.pendingNonce,
  simulationBlock:data.simulation?.block?.number,infoPosition:data.info?.position,nativePosition:data.native?.position,
  estimatedGas:data.simulation?.gas,method:data.simulation?.method,firstTime:data.first?.observedAt}
}
export async function inspect(env){
 validate(env)
 const [state,control,rows,history]=await Promise.all([
  env.CYCLES.getByName(cycle.key).state(),
  env.DB.prepare('SELECT stopped,emergency_stop,generation FROM controls WHERE market=?').bind(pins.market).first(),
  env.DB.prepare('SELECT finished,status,details FROM cycles WHERE market=? ORDER BY finished DESC LIMIT 12').bind(pins.market).all(),
  env.DB.prepare('SELECT tx,finality FROM checkpoints WHERE market=? ORDER BY observed DESC LIMIT 2').bind(pins.market).all()
 ])
 return {network:99801,enabled:false,dryRun:true,autoHedge:false,signing:false,emergency:control?.emergency_stop!==0||control?.stopped!==1,
  ...state,cycles:rows.results.map(summary),receipts:history.results.map(r=>({tx:r.tx,finality:r.finality}))}
}
function page(s){
 const pins=s.pins??(s.grant?config.postRotation:config.pins)
 const dedicated=pins.guardian!==pins.witness
 const mode=s.dryRun?'Dry run only':s.enabled?'One pair':'Stopped'
 const explorer=pins.chain===99801?'https://testnet.elysium.kinetiq.xyz':'https://elysium.kinetiq.xyz'
 const x=s.cycles[0]||{},now=Date.now()
 const line=(k,v)=>'<div class="row item"><span class="dim">'+display(k)+'</span><span>'+display(v)+'</span></div>'
 const card=(title,val,sub)=>'<article><small>'+title+'</small><b>'+display(val)+'</b><small>'+display(sub)+'</small></article>'
 const validity=x.validUntil?x.validUntil*1000<now?'Expired':x.current?'Within window':'No credit':x.block?'No credit':'Unavailable'
 const addr=a=>'<a href="'+explorer+'/address/'+a+'">'+a.slice(0,6)+'…'+a.slice(-4)+'</a>'
 const history=s.cycles.map(c=>'<tr><td>'+time(c.at)+'</td><td>'+display(c.method||c.action)+'</td><td>'+display(c.status)+'</td><td>'+display(c.reason||c.estimatedGas)+'</td></tr>').join('')
 const gas=k=>x.gas?.[k]==null?'—':units(x.gas[k],18)+' HYPE'
 const roleRows=['witness','reconciler','reporter','verifier','operator'].map(k=>{
  const role=s.identities?.[k]?display(s.identities[k]):k==='witness'&&!dedicated?'Guardian · blocked':['witness','reconciler'].includes(k)?mode:k==='operator'&&dedicated?'Revoked':'Manual'
  return '<tr><td>'+k[0].toUpperCase()+k.slice(1)+'<br>'+addr(pins[k])+'</td><td>'+role+'</td><td>'+gas(k)+'</td></tr>'
 }).join('')
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta name="application-name" content="PROMMX Protocol"><meta property="og:title" content="PROMMX Protocol"><meta name="description" content="Intelligent Liquidity. Autonomous Execution. Explore live reserves, permissionless quotes and hedge risk on Elysium. Trading depends on verified market conditions."><link rel="icon" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzNCAzNCI+PHJlY3Qgd2lkdGg9IjM0IiBoZWlnaHQ9IjM0IiByeD0iOCIgZmlsbD0iIzAwN2Y2YiIvPjxwYXRoIGQ9Ik01IDI5VjVoMTBhNyA3IDAgMCAxIDAgMTRINU0xNiAxNWwxMyAxNE0yOSAxNUwxNiAyOSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjIuOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+"><title>PROMMX Protocol · Automation Control Center</title><style>${BASE_CSS}
 .item{border-bottom:1px solid var(--line);padding:12px 0}.item span:last-child{max-width:100%;overflow-wrap:anywhere}
 a{color:var(--green)}.scroll{overflow-x:auto}td,th{padding:10px 5px}td{overflow-wrap:anywhere}
 main>section{margin-top:15px}summary{cursor:pointer;color:var(--green)}.row h1{overflow-wrap:anywhere}
 @media(prefers-color-scheme:light){body:not(.dark):not(.light){${LIGHT_TOKENS}}}
 @media(max-width:580px){.item{display:grid;gap:5px}table{table-layout:fixed}h1{font-size:24px}b{font-size:19px}}
 </style><script defer src="/theme.js"></script></head><body>
 <header><div class="row">${LOGO}<strong>PROMMX</strong><span class="tag">Elysium ${pins.chain===99801?'Testnet':'Mainnet'}</span></div>
 <div class="row"><select aria-label="Theme" id="theme"><option>System</option><option>Dark</option><option>Light</option></select><button id="reload">Refresh</button></div></header>
 <main><div class="row"><h1>Automation Control Center</h1><a href="/${s.pins?'?v5='+pins.chain+'#'+(pins.chain===99901?'mainnet':'testnet')+'/liquidity':''}">Open manual preview</a></div>
 <div class="metrics">${card('Automation',s.enabled?'One pair':'Disabled',s.dryRun?'Dry run · No signing':mode)}${card('Market',x.paused?'Paused':x.paused===false?'Open':'Unverified',x.block?'Block '+Number(x.block):'Awaiting a verified read')}
 ${card('Protection',validity,time(x.validUntil?x.validUntil*1000:null))}${card('Free margin',x.available!=null?units(x.available,6)+' USDC':'—',s.pins?'Minimum '+units(x.minMargin,6)+' USDC':'Minimum 10 USDC')}</div>
 <div class="grid"><section><h2>Signer policies</h2><div class="scroll"><table><thead><tr><th>Role</th><th>Mode</th><th>Gas at last check</th></tr></thead>
 <tbody>${roleRows}</tbody></table></div><p class="dim">${dedicated?'Dedicated Witness.':'The pinned Witness is also the Guardian.'} ${s.manualProofs?(s.publicProofs!=null?(s.publicProofs?'Public swap proofs online. Trader confirms in wallet.':'Public swap proofs stopped.'):s.permitActive?'One-operation permit recorded.':'Private quorum connected. Treasury permit required.')+' Review in Liquidity → Market management. Automatic broadcasts are disabled.':s.enabled?'Single observation pair.':'Signing and broadcasting are disabled.'}</p></section>
 <section><h2>Read-only monitoring</h2>${line('Last successful cycle',time(s.lastOK))}${line('Next check',time(s.next))}
 ${line('Last read state',x.state)}${line('Circuit breaker',s.breaker||'Not evaluated')}${line('Last error',s.lastError?s.lastError.code+' · '+time(s.lastError.at):'—')}
 ${line('Local audit',s.auditPending?'Waiting for D1':s.busy?'Reading':'Idle')}${line('Emergency stop',s.emergency==null?'Unverified':s.emergency?'Stopped':'Monitoring permitted')}</section></div>
 <div class="grid"><section><h2>Position evidence</h2>${line('Contract sequence',x.sequence)}${line('Recorded position',x.position==null?'—':units(x.position,18)+' HYPE')}
 ${line('Hyperliquid Info',time(x.infoAt))}${line('External HyperEVM L1Read',time(x.nativeAt))}${line('Pending Witness deadline',time(x.firstUntil?x.firstUntil*1000:null))}
 ${line('Info position',x.infoPosition==null?'—':units(x.infoPosition,18)+' HYPE')}${line('L1Read position',x.nativePosition==null?'—':units(x.nativePosition,18)+' HYPE')}
 ${line('Simulation block',x.simulationBlock?Number(x.simulationBlock):'—')}${line('Confirmed / pending nonce',x.nonce==null?'—':x.nonce+' / '+x.pendingNonce)}
 ${s.pins?line('Accounted WHYPE',units(x.inventory,18))+line('Accounted USDC',units(x.usd,6))+line('Net HYPE at last cycle',units(x.net,18))+line('Proposed hedge change · no order',units(x.proposal,18)):line('Gas ceiling per simulation','500,000')}${line('Daily write allowance',s.enabled?'1 per role':'0')}${line('Engine submissions',s.dryRun?'None · dry run only':s.receipts.length+' recorded hashes')}
 <p>AMM ${addr(pins.amm)} · HedgeMandate ${addr(pins.mandate)}</p></section>
 <section><h2>Historical receipts</h2>${s.receipts.map(r=>/^0x[0-9a-f]{64}$/.test(r.tx)?'<p><a href="'+explorer+'/tx/'+r.tx+'">'+r.tx.slice(0,12)+'…</a> · '+display(r.finality)+'</p>':'').join('')||'<p>Awaiting verification</p>'}
 <hr><details><summary>Emergency stop procedure</summary><p>Only an authorized Cloudflare administrator can stop monitoring. Use the dedicated D1 control in the rollback guide, then check this page. No public control can enable signing.</p></details></section></div>
 <section><h2>Recent decisions</h2><div class="scroll"><table><thead><tr><th>Checked</th><th>Action</th><th>Result</th><th>Reason or gas</th></tr></thead><tbody>${history}</tbody></table></div>
 ${history?'':'<p class="dim">No completed cycles yet.</p>'}</section></main></body></html>`
}
export async function serve(req,env,active){
 const url=new URL(req.url),path=url.pathname
 if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers})
 if(url.search||!['/','/automation','/status','/theme.js'].includes(path))return new Response(null,{status:404,headers})
 const result=(data,type)=>new Response(req.method==='HEAD'?null:data,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}})
 if(path==='/theme.js')return result("const t=document.querySelector('#theme');t.onchange=()=>{document.body.className=t.value.toLowerCase()};document.querySelector('#reload').onclick=()=>location.reload()",'text/javascript')
 const state=active||await inspect(env)
 return path==='/status'?result(JSON.stringify(state),'application/json'):result(page(state),'text/html')
}
