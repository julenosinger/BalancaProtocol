// Static funding receipts. No wallet, transaction entry or generic RPC proxy.
const items=[{"nonce":5,"hash":"0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d","block":32123649,"blockHash":"0x0e09287d4d6d922c3baf3c6b55d88e391d8c902be2092c4cb8240bc2e7fdf6e0","valid":true,"cost":"10500000000000","gasLimit":35000,"maxFee":715000000,"tip":0,"status":1,"to":"0xfb7dc6135b771ffa2f3a1825a6d5d377d7ddde66","final":false},{"nonce":6,"hash":"0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6","block":32123788,"blockHash":"0xf78c95e4de043e2d4e743b0fa90b4704cbfbb66513b6d7cf38f50ea830d819c9","valid":true,"cost":"10500000000000","gasLimit":35000,"maxFee":715000000,"tip":0,"status":1,"to":"0x6903eb5d8796f60554f8ad9cfd64c920f6230c57","final":false},{"nonce":7,"hash":"0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a","block":32123980,"blockHash":"0xc894904627556e10ba755385be0026a70536ccddd3e416da7aade7cdcc356c73","valid":true,"cost":"10501050000000","gasLimit":35000,"maxFee":715100000,"tip":0,"status":1,"to":"0x003337e5fc6e292518fe382f549ea3233e5cc98a","final":false},{"nonce":8,"hash":"0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec","block":32124142,"blockHash":"0xda904c19f07919f2af76c52fe0232d32c59cfe788fc9f2d74f658bc5d0225600","valid":true,"cost":"30772500000000","gasLimit":100000,"maxFee":715100000,"tip":0,"status":1,"to":"0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65","final":false}]
const labels=["Executor · 0,004 HYPE","Vendedora · 0,00292 HYPE","Compradora · 0,00006 HYPE","Compradora · 0,24 USDC"]
const recipients=["0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66","0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","0x003337e5FC6E292518Fe382F549ea3233e5Cc98a"]
const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PROMMX · Recibos Mainnet</title><style>body{font:16px/1.6 system-ui;color:#e7f0fa;background:#0c1217;margin:auto;max-width:760px;padding:4vw;overflow-wrap:anywhere}section{border-top:1px solid #24404f;padding:15px 0}b,a,header{color:#57dab4}code,small{color:#aec2ce;display:block}h1{line-height:1.15}</style><main><header>PROMMX · ELYSIUM MAINNET · 99901</header><h1>Financiamento recebido</h1><p>Os quatro envios foram incluídos com sucesso. <b>Não repita os envios.</b> A finalidade e os testes de swap são verificados separadamente.</p><p>Valor transferido de 0,00698 HYPE e 0,24 USDC. O gas da origem custou 0,00006227355 HYPE.</p>${items.map((x,k)=>`<section><b>${labels[k]}</b><code>${recipients[Math.min(k,2)]}</code><small>Nonce ${x.nonce} · Bloco ${x.block} · ${x.cost} wei de gas</small><a href="https://elysium.kinetiq.xyz/tx/${x.hash}" target="_blank" rel="noopener noreferrer">${x.hash}</a></section>`).join('')}<small>Nenhuma ação de carteira está disponível nesta página.</small></main></html>`
const headers={'cache-control':'no-store','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
async function probe(url){
 const start=Date.now()
 const call=async(method,params=[])=>{
  const r=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(7500)})
  if(!r.ok)throw Error(String(r.status))
  const v=await r.json()
  if(v.error)throw Error(String(v.error.code))
  return v.result
 }
 try{
  const chain=await call('eth_chainId')
  if(Number(chain)!==99901)throw Error('CHAIN')
  const b=await call('eth_getBlockByNumber',['finalized',false])
  const r=await call('eth_getTransactionReceipt',[items[3].hash])
  if(+r.status!==1||r.blockHash!==items[3].blockHash)throw Error('RECEIPT')
  const tx=await call('eth_getTransactionByHash',[items[3].hash])
  if(tx.hash!==r.transactionHash)throw Error('HASH')
  const n=await call('eth_getTransactionCount',[recipients[0],'latest'])
  const balance=await call('eth_getBalance',[recipients[0],'latest'])
  return {host:new URL(url).hostname,finalHeight:Number(b.number),finalHash:b.hash,latestNonce:Number(n),hypeWei:String(BigInt(balance)),ms:Date.now()-start}
 }catch(e){return {host:new URL(url).hostname,reason:e.message.slice(0,56),ms:Date.now()-start}}
}
export default {async fetch(req,env,ctx){
 const u=new URL(req.url)
 if(u.origin!=='https://prommx-239-funding.julenosinger.workers.dev'||req.method!=='GET'||u.search)return new Response(null,{status:404})
 if(u.pathname==='/')return new Response(html,{headers:{...headers,'content-type':'text/html; charset=utf-8'}})
 if(u.pathname==='/receipts.json')return Response.json(items.map(({final,...x})=>x),{headers})
 if(u.pathname==='/settlements.json'&&env.EVIDENCE){
  const r=await env.EVIDENCE.fetch('https://private.invalid/diagnostic')
  if(!r.ok)return responseError()
  const j=await r.json()
  const strip=x=>({hash:x?.hash,status:x?.stage,block:x?.block,gasCost:x?.gasCost,
   timings:x?.timings,paid:x?.paid,received:x?.received,final:x?.final,reason:x?.reason,blockHash:x?.blockHash})
  return Response.json({chain:99901,probe:j.probe,enabled:j.enabled,mode:j.mode,stop:j.stop?.reason,last:j.last?.reason,passed:j.passed?.manifest,
    actions:j.actions.map(([id,a])=>[id,strip(a)]),orders:j.orders.map(o=>strip(o.result)),at:j.at},{headers})
 }
 if(u.pathname==='/finality.json'){
  const cached=await caches.default.match(req)
  if(cached)return cached
  const sources=await Promise.all(['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org'].map(probe))
  const r=Response.json({at:Date.now(),sources},{headers:{...headers,'cache-control':'public,max-age=12'}})
  ctx.waitUntil(caches.default.put(req,r.clone()))
  return r
 }
 return new Response(null,{status:404})
}}
function responseError(){return Response.json({error:'UNAVAILABLE'},{status:503,headers})}
