import {p} from './envelope.mjs'
import {inspect} from './read.mjs'
import client from './client.txt'
const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PROMMX · Criação na Mainnet</title><style>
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
<article><h1>Criar IntentSettlement239</h1><p>Uma transação cria o contrato imutável com ECDSA e ERC-1271 e sua implementação Trader239. O AMM V5 permanece no endereço atual.</p>
<dl><dt>Carteira</dt><dd>${p.from}</dd><dt>Nonce</dt><dd>20</dd><dt>Contrato previsto</dt><dd>${p.address}</dd><dt>Trader239 interno</dt><dd>${p.implementation}</dd>
<dt>AMM V5</dt><dd>${p.pool}</dd><dt>Hash da criação</dt><dd>${p.creationHash}</dd>
<dt>Valor enviado</dt><dd>0 HYPE</dd><dt>Limites</dt><dd>3.760.862 gas × 1 gwei · prioridade 0</dd><dt>Custo máximo</dt><dd><strong>0,003760862 HYPE</strong></dd></dl>
<hr><p>Na extensão, confira a criação sem endereço de destino, o valor zero, o nonce e o teto. Recuse se houver qualquer diferença. Uma reversão pode consumir gas.</p>
<section><select id="choice" aria-label="Extensão de carteira"></select><button id="connect">Conectar e conferir</button><button id="send" disabled>Revisar na extensão</button></section>
<aside id="status" role="status">Conecte a carteira de implantação na rede 99901.</aside>
<h2>Conferir uma transação enviada</h2><section><input aria-label="Hash da transação" id="hash" placeholder="Hash da transação 0x…" autocomplete="off" maxlength="66"><button id="verify">Conferir recibo</button></section>
</article><footer>Somente criação · Sem aprovação de tokens, depósito ou swap. O executor permanece desativado.</footer></main></body></html>`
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
  const hash=/^\/receipt\/(0x[a-f0-9]{64})$/.exec(path)?.[1]
  if(!hash&&path!=='/check')return response('Not found','text/plain',404)
  try{return response(JSON.stringify(await inspect(hash)),'application/json')}
  catch(e){return response(JSON.stringify({error:/^[A-Za-z_0-9]{1,45}$/.test(e.message)?e.message:'RPC'}),'application/json',409)}
 }
}
