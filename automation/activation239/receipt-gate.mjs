import {p} from './envelope.mjs'
import {read,hash} from './receipt-read.mjs'
import client from './client.txt'
const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PROMMX · Recibo na Mainnet</title><style>
*{box-sizing:border-box}body{margin:0;background:#0a1116;color:#eff5fa;font:15px/1.5 system-ui,sans-serif}
main{margin:0 auto;padding:26px 16px 50px;max-width:810px}header,section,footer{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header{justify-content:space-between;padding:0 2px 20px}b{font-size:19px;letter-spacing:.08em}small{font-size:12px;color:#71e1bf;letter-spacing:.05em}
article{background:#101c24;border:1px solid #233842;border-radius:16px;padding:clamp(16px,4vw,28px)}
h1{font-weight:600;letter-spacing:-.03em;line-height:1.2;margin:0;font-size:clamp(21px,4vw,28px)}
h2{font-size:16px;margin:20px 0 8px}p{color:#abbcc7;margin:9px 0 14px}dl{margin:0;display:grid;grid-template-columns:minmax(115px,auto) minmax(0,1fr);gap:9px 16px}
dt{color:#9db1bd}dd{margin:0;font:13px/1.7 ui-monospace,monospace;overflow-wrap:anywhere}
strong{color:#77e9c1}hr{margin:20px 0;border:0;border-top:1px solid #2a3a45}aside{background:#172832;padding:12px 14px;border-radius:9px}
aside.error{color:#ffb09f}aside.ok{color:#79ebc0}button,input,select{min-width:0;background:#192b36;color:inherit;padding:11px 13px;border:1px solid #35505d;border-radius:9px;font-size:14px}
select,input{flex:1;max-width:100%}button{cursor:pointer;font-weight:600}button:hover{border-color:#77e9c1}button:disabled{opacity:.48;cursor:default}
#send{background:#75e6c1;color:#0b2221}section{margin:10px 0 14px}footer{font-size:13px;color:#9eb3c0;margin:12px 0 0}
@media(max-width:570px){dl{display:block}dd{margin-bottom:8px}input,select,button{width:100%;flex-basis:100%}}
</style><script defer src="/deploy.js"></script></head><body><main><header><b>PROMMX</b><small>ELYSIUM MAINNET · 99901</small></header>
<article><h1>IntentSettlement239 · recibo</h1>
<p>A criação entrou na Elysium Mainnet. Não reenvie a transação. Esta página acompanha o recibo sem solicitar conexão, assinatura ou fundos.</p>
<aside id="status" role="status">Conferindo a finalidade nas duas fontes…</aside>
<h2>Criação incluída no bloco 32.100.020</h2>
<dl><dt>Transação</dt><dd><a style="color:#77e9c1" href="https://elysium.kinetiq.xyz/tx/${hash}" rel="noreferrer">${hash}</a></dd>
<dt>Contrato</dt><dd>${p.address}</dd><dt>Trader239</dt><dd>${p.implementation}</dd>
<dt>AMM V5</dt><dd>${p.pool}</dd><dt>Hash de criação</dt><dd>${p.creationHash}</dd>
<dt>Valor e nonce</dt><dd>0 HYPE · nonce 20</dd><dt>Gas utilizado</dt><dd>3.243.400 × 0,5012 gwei</dd>
<dt>Custo efetivo</dt><dd><strong>0,00162559208 HYPE</strong></dd></dl>
<hr><h2>A transação assinada teve três campos diferentes</h2>
<p>O limite de gas passou de 3.760.862 para 4.905.467. A taxa máxima passou de 1 para 0,7161 gwei e a prioridade de 0 para 0,001 gwei.</p>
<dl><dt>Máximo assinado</dt><dd>0,0035128049187 HYPE</dd><dt>Teto original</dt><dd>0,003760862 HYPE</dd></dl>
<section><button id="verify" type="button">Atualizar recibo</button></section></article>
<footer>A inclusão e a finalidade são verificadas separadamente. A criação não financia o executor.</footer></main></body></html>`
function response(body,type,status=200){
 return new Response(body,{status,headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' https://rpc.elysium.kinetiq.xyz https://elysium-rpc.publicnode.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow'}})
}
export default {
 async fetch(req){
  const url=new URL(req.url)
  if(url.hostname!=='prommx-239-deploy-mainnet.julenosinger.workers.dev'||url.protocol!=='https:'||url.search||req.method!=='GET')return response('Forbidden','text/plain',403)
  const path=url.pathname
  if(path==='/')return response(html,'text/html')
  if(path==='/deploy.js')return response(client,'text/javascript')
  if(path!=='/receipt/'+hash)return response('Not found','text/plain',404)
  try{return response(JSON.stringify(await read()),'application/json')}
  catch(e){return response(JSON.stringify({error:/^[A-Za-z_0-9]{1,45}$/.test(e.message)?e.message:'RPC'}),'application/json',409)}
 }
}
