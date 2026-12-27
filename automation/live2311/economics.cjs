'use strict'
// Read-only job. Run after automation/live2310/check.cjs in the same workspace.
// No private service access, financial requests, calldata or wallet provider.
const fs=require('node:fs'),E=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual}=require('node:util')
const {erc,iface}=require('../../vault/intent239.cjs')
const c=require('../live239/release.json')
const evidence=require('../../reports/prommx-2310/evidence.json')
const {cap,unwrap,batch,floor,recycle,fmt,dec,check,offer,inventory,scenario,compare}=require('./cost-policy.cjs')
const onchain=JSON.parse(fs.readFileSync(process.argv[2]||'check2310.json','utf8'))
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const output=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2)
const providers=['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org']
let seq=0
async function read(url,method,params=[]){
 check(['eth_chainId','eth_getTransactionCount','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(method),'RPC_METHOD')
 for(let n=0;n<3;n++){
  const id=++seq
  try{
   const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',
    body:JSON.stringify({id,jsonrpc:'2.0',method,params}),signal:AbortSignal.timeout(5500)})
   if(res.ok){
    const r=await res.json()
    if(r?.jsonrpc==='2.0'&&r.id===id&&!r.error&&r.result!=null)return r.result
   }else await res.body?.cancel()
  }catch{}
  if(n<2)await delay(800*(n+1))
 }
 throw Error('PUBLIC_RPC_READ')
}
async function pair(fn){
 const [a,b]=await Promise.all(providers.map(fn))
 check(isDeepStrictEqual(a,b),'RPC_DISAGREEMENT')
 return a
}
async function reconcile(url){
 const cId=await read(url,'eth_chainId')
 check(BigInt(cId)===99901n,'CHAIN')
 const tx=onchain.tx
 const history=evidence.historical.concat([{hash:tx.hash,buyer:true,block:tx.block.number,blockHash:tx.block.hash,
   gas:tx.gas,cost:tx.feeWei,id:tx.events.authorization,executorFee:tx.executorFee}])
 const result=[]
 for(const [nonce,expected] of history.entries()){
  const r=await read(url,'eth_getTransactionReceipt',[expected.hash])
  const b=await read(url,'eth_getBlockByNumber',[E.toQuantity(expected.block),false])
  check(r.transactionHash===expected.hash&&BigInt(r.status)===1n&&Number(r.blockNumber)===expected.block&&
   E.getAddress(r.from)===c.executor&&E.getAddress(r.to)===c.router&&b.hash===expected.blockHash&&
   Number(b.number)===expected.block&&r.blockHash===b.hash&&b.transactions[Number(r.transactionIndex)]===expected.hash&&
   expected.block<=onchain.final.number,'RECEIPT')
  const gas=BigInt(r.gasUsed),cost=gas*BigInt(r.effectiveGasPrice)
  check(gas===BigInt(expected.gas)&&cost===BigInt(expected.cost),'GAS_DELTA')
  const logs=(address,abi,name)=>r.logs.filter(x=>E.getAddress(x.address)===address&&x.topics[0]===abi.getEvent(name).topicHash)
    .map(x=>{check(!x.removed&&x.blockHash===b.hash&&x.transactionHash===expected.hash,'LOG')
     return abi.parseLog(x).args})
  const events=logs(c.router,iface,'Settled')
  const event=events[0]
  check(events.length===1&&event.executor===c.executor&&event.authorization===expected.id&&
   event.executorFee===BigInt(expected.executorFee),'SETTLEMENT')
  for(const [i,token] of c.tokens.entries()){
   const delta=logs(token,erc,'Transfer').reduce((n,t)=>n+(t.to===c.executor?t.value:0n)-(t.from===c.executor?t.value:0n),0n)
   check(delta===(i===+expected.buyer?event.executorFee:0n),'FEE_TRANSFER')
  }
  result.push({hash:expected.hash,block:expected.block,nonce,buy:expected.buyer,
   fee:String(event.executorFee),gas:String(gas),cost:String(cost),confirmed:true})
  await delay(140)
 }
 const pending=BigInt(await read(url,'eth_getTransactionCount',[c.executor,'pending']))
 return {result,pending:String(pending)}
}
async function readQuote(){
 const url='https://prommx-2310-preview.julenosinger.workers.dev/intent/fees'
 for(let i=0;i<3;i++){
  try{
   const res=await fetch(url,{method:'GET',cache:'no-store',signal:AbortSignal.timeout(12000),redirect:'error'})
   if(!res.ok){
    const problem=await res.json().catch(()=>null)
    const label=String(problem?.error||'UNAVAILABLE')
    console.log('READ_OFFER2311',i+1,res.status,/^[A-Z_]{1,44}$/.test(label)?label:'UNAVAILABLE')
    if(['INCONSISTENT','COVERAGE'].includes(label))throw Error(label)
    throw Error('PUBLIC_FEE_'+res.status)
   }
   const q=await res.json()
   offer(q,Date.now())
   const hash=await pair(async url=>(await read(url,'eth_getBlockByNumber',[E.toQuantity(q.frame.height),false])).hash)
   check(hash===q.frame.hash,'FRAME_ANCHOR')
   offer(q,Date.now())
   const worker=fs.readFileSync('worker/parallel2311.mjs','utf8').replace("import app from './candidate.mjs'","const app=null")
   const {default:w}=await import('data:text/javascript;base64,'+Buffer.from(worker).toString('base64'))
   const resp=await w.fetch(new Request('https://prommx-2311-preview.julenosinger.workers.dev/intent/fees'),{EXECUTOR:{fetch:async()=>Response.json(q)}})
   check(resp.ok,'PUBLIC_FRAME_INCOMPATIBLE')
   console.log('READ_OFFER2311',i+1,resp.status,q.frame.height)
   return q
  }catch(e){
   const recoverable=/^(PUBLIC_FEE_(409|429|502|503|504)|OFFER_WINDOW|V5_FRAME|V5_FEED|PUBLIC_RPC_READ)$/.test(e.message)||e.name==='TimeoutError'
   if(i===2||!recoverable)throw e
   await delay(i===0?12000:30000)
  }
 }
}
function report(x){
 const values=['# Economia do Swap na Mainnet 99901','',
  'Amostra do bloco '+x.frame.height+' e auditoria independente do bloco '+x.auditBlock+'. Comparação de cenários de compra em unidades decimais. Nenhuma ordem foi enviada.',
  '',
  'Os três clientes usam o mesmo executor e a mesma oferta. Cada cenário compara a mesma quantidade de WHYPE e considera o orçamento como limite total. A taxa da pool já integra a entrada no AMM. A coluna condicional ilustra o custo com uma possível política futura e não é um valor disponível para assinatura.',
  '',
  '| Versão | Orçamento USDC | Líquido negociado | Taxa pool | Executor | Gas HYPE est. | Débito USDC | Executor % | WHYPE | Débito condicional | Estado |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|']
 for(const a of x.comparison.rows)values.push('| '+[a.version,fmt(a.budget),fmt(a.detail?.net),fmt(a.detail?.poolFee),
  fmt(a.fee),fmt(a.gas,18),fmt(a.debit),fmt(a.bps,2),fmt(a.detail?.received,18),fmt(a.conditionalDebit),a.status].join(' | ')+' |')
 values.push('',
  'BELOW_FEE_OR_DUST indica orçamento insuficiente. EXCEEDS_CAPACITY preserva o limite de '+fmt(x.comparison.available,18)+' WHYPE, sem inventar execução parcial. HIGH_FEE indica mais de 20% do débito. INDICATIVE ainda exige quatro provas, conta, liquidez, limites, margens e simulação válidos.',
  '',
  '## Cobertura observada',
  '',
  'O executor detinha '+fmt(x.balances.native,18)+' HYPE, '+fmt(x.balances.whype,18)+' WHYPE e '+fmt(x.balances.usdc)+' USDC. Ao teto de '+fmt(cap,18)+' HYPE cabem '+x.capacity+' liquidações, ou '+x.afterBatchReserve+' após reservar '+fmt(recycle,18)+' HYPE para um lote. A autorização de conversão exige '+fmt(batch)+' USDC e saída de pelo menos '+fmt(floor,18)+' WHYPE. A taxa de unwrap de WHYPE foi modelada pelo teto de '+fmt(unwrap,18)+' HYPE por conversão. Não houve conversão nesta análise.',
  '',
  'A projeção considera apenas taxas comprovadas por eventos e transferências, sem tratar saldo de tokens como gas. Protege o custo do histórico mais o teto integral de uma nova operação, descontando somente a receita já recebida na mesma moeda. Também exige uma estimativa calibrada pelo maior consumo observado e pelo maior preço efetivo por unidade nos recibos de cada direção. O limite de 8% sobre o histórico serve para comparar a estimativa com a política existente. O cálculo usa o maior entre o piso calibrado e a cobertura agregada. A conversão usa o piso líquido do lote já descontado o custo máximo de reciclagem. Para uma transação já montada, o modelo de admissão exige nova estimativa em dois RPCs, separa custo projetado e teto e recusa aumentos acima do consentimento. A viabilidade da compra do lote no V5 é verificada separadamente e pode mudar antes de uma conversão real.',
  '',
  '| Direção | Tarifa atual | Hipótese protegida | Redução condicional | Resultado |',
  '|---|---:|---:|---:|---|')
 for(const [i,name] of ['Venda WHYPE','Compra USDC'].entries()){
  const s=x.policy[i],p=i?6:18
  values.push('| '+[name,fmt(x.offer.executorFees[i],p),fmt(s.candidate,p),fmt(s.decrease,p),s.reason].join(' | ')+' |')
 }
 values.push('',
  'A proposta depende de autorização para alocar a margem do executor e de reserva persistente no único executor. A reserva precisa excluir ordens concorrentes sobre a mesma cobertura, sobreviver a reinícios e permanecer até a finalidade. Reversões, divergências de saldo ou nonces suspendem a redução. Não há promessa de solvência futura do lote. A amostra limitada não estabelece sustentabilidade. O contrato atual fixa a remuneração no intent. Uma devolução posterior exigiria outra operação, com autorização e custo próprios.',
  '','As linhas simuladas não constituem oferta executável e não alteram tarifas ou limites. As economias efetivamente cobradas nesta versão permanecem sem comprovação.','')
 return values.join('\n')
}
async function run(){
 const a=onchain
 check(a.chain===99901&&a.executor.address===c.executor&&a.identity.links.pool===c.amm&&
  a.tx.hash===evidence.observed.PURCHASE.hash&&a.tx.stage==='FINALIZED'&&a.providers.length===2&&
  new Set(a.providers.map(x=>x.name)).size===2&&a.identity.market.paused===false,'AUDIT')
 const {result,pending}=await pair(reconcile)
 const balances=a.executor.balance
 let ledger,reason
 try{ledger=inventory(result,balances,pending)}catch(e){reason=e.message}
 // Do not send a public quote into the burst used to reconcile the two archives.
 await delay(30000)
 const q=await readQuote(),now=Date.now(),f=q.frame,m=a.identity.market
 check(f.state.target===m.target&&dec(f.state.whype)<=dec(a.identity.reserves[0].reserves)&&
  dec(f.state.usdc)<=dec(a.identity.reserves[1].reserves),'RESERVE_CHANGE')
 const policy=[false,true].map(buy=>{
  if(ledger)try{return scenario(ledger,q,buy,now)}catch(e){return {reason:e.message,live:false}}
  return {reason,live:false}
 })
 const available=dec(a.identity.reserves[0].available)
 const daily=BigInt(m.volumeDay)===BigInt(a.head.timestamp)/86400n?dec(m.dailyVolumeLimit)-dec(m.dailyVolume):dec(m.dailyVolumeLimit)
 const limit=[available,daily,dec(f.state.economicExposure)-dec(m.minInventory),
  dec(f.state.economicExposure)-dec(m.target)+dec(m.maxSkew)].reduce((x,y)=>x<y?x:y)
 const comparison=compare(q,limit>0n?limit:0n,now,Array(3).fill(dec(q.executorFees[1])),
   policy[1].possible?policy[1].candidate:null)
 const native=dec(balances.native)
 const x={chain:99901,auditBlock:a.head.number,at:now,frame:f,offer:{at:q.at,until:q.until,executorFees:q.executorFees,
   gasEstimateWei:q.gasEstimateWei},balances,confirmedHistory:result,pending,ledger:ledger||null,
   capacity:native/cap,afterBatchReserve:native>recycle?(native-recycle)/cap:0n,policy,comparison}
 fs.writeFileSync('economics2311.json',output(x)+'\n')
 fs.writeFileSync('costs2311.md',report(x))
 console.log('COSTS2311',JSON.stringify({block:f.height,rows:comparison.rows.length,
  outcomes:comparison.rows.slice(0,21).filter(a=>a.version==='2.3.11').map(a=>a.status),
  ledger:!!ledger,fees:q.executorFees,proposal:policy.map(v=>String(v.candidate??v.reason))}))
}
run().catch(error=>{console.error('COSTS2311 FAILED',/^[A-Z0-9_]{1,55}$/.test(error.message)?error.message:'READ_FAILED');process.exitCode=1})
