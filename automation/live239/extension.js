function envelope(f,k){
 if(!Number.isInteger(k)||k<0||k>=4)throw Error('STEP')
 const q=n=>'0x'+BigInt(n).toString(16)
 return {type:'0x2',chainId:q(f.chain),from:f.from,nonce:q(f.first+k),
  to:k===3?f.usd:f.to[k],gas:q(k===3?100000:35000),maxFeePerGas:q(1000000000),maxPriorityFeePerGas:q(1000000),
  value:k===3?'0x0':q(f.amount[k]),
  data:k===3?'0xa9059cbb'+f.to[2].toLowerCase().slice(2).padStart(64,'0')+BigInt(f.amount[3]).toString(16).padStart(64,'0'):'0x'}
}
const f={"url":"https://prommx-239-funding.julenosinger.workers.dev","from":"0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d","first":5,"credit":"0x00513538cd80900d0639c38d0d03bfdd4b83ae63fa187d9e4b217a6b3f95a54b","chain":99901,"usd":"0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65","to":["0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66","0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","0x003337e5FC6E292518Fe382F549ea3233e5Cc98a"],"amount":["4000000000000000","2920000000000000","60000000000000","240000"],"labels":["Executor · 0,004 HYPE","Vendedora · 0,00292 HYPE","Compradora · 0,00006 HYPE","Compradora · 0,24 USDC"]}
function check(ok,message='Divergência entre as fontes.'){if(!ok)throw Error(message)}
const urls=['https://rpc.elysium.kinetiq.xyz','https://elysium-rpc.publicnode.com']
// Serialize requests per endpoint. This gateway throttles individual batch members.
function client(url){
 let seq=0,queued=[],scheduled=false,tail=Promise.resolve(),next=0
 const label=url===urls[0]?'KINETIQ':'PUBLICNODE'
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 async function send(rows){
  for(let attempt=0;attempt<2;attempt++){
   if(next>Date.now())await wait(next-Date.now())
   next=Date.now()+(label==='KINETIQ'?245:115)
   const batch=rows.map(x=>x.body)
   const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(batch.length===1?batch[0]:batch),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000)})
   if(!attempt&&[429,502,503,504].includes(response.status)){
    await response.body?.cancel()
    await wait(1250)
    continue
   }
   check(response.ok,'RPC_'+label+'_'+response.status)
   const results=[].concat(await response.json())
   check(results.length===rows.length,'RPC_'+label+'_COUNT')
   const first=results[0]
   if(first?.error&&([-32005,-32016,429].includes(first.error.code)||/rate limit|too many requests/i.test(first.error.message))){
    if(!attempt){await wait(1500);continue}
    throw Error('RPC_'+label+'_429')
   }
   const values=batch.map(({id,method})=>{
    const row=results.find(item=>item.id===id)
    check(row?.jsonrpc==='2.0'&&!row.error&&'result' in row,'RPC_'+label+'_'+method+(row?.error?.code?'_'+Math.abs(row.error.code):''))
    return row.result
   })
   rows.forEach((r,i)=>r.resolve(values[i]))
   return
  }
 }
 return (method,...params)=>new Promise((resolve,reject)=>{
  queued.push({body:{jsonrpc:'2.0',method,id:++seq,params},resolve,reject})
  if(!scheduled){
   scheduled=true
   queueMicrotask(()=>{
    scheduled=false
    while(queued.length){
     const group=queued.splice(0,1)
     tail=tail.then(()=>send(group)).catch(err=>group.forEach(q=>q.reject(err)))
    }
   })
  }
 })
}

const low=a=>String(a).toLowerCase(),same=(a,b)=>low(a)===low(b)
const balanceOf=addr=>'0x70a08231'+low(addr).slice(2).padStart(64,'0')
const move='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
async function snapshot(call,height,hashes){
 const step=hashes.length,tag='0x'+height.toString(16)
 const block=await call('eth_getBlockByNumber',tag,false)
 check(+block.number===height&&Math.abs(Date.now()-Number(block.timestamp)*1000)<35000,'Bloco desatualizado.')
 const result={chain:f.chain,step,height,hash:block.hash}
 check(Number(await call('eth_chainId'))===f.chain&&Number(block.baseFeePerGas)<=999000000,'Rede ou gas.')
 const nonce=await call('eth_getTransactionCount',f.from,tag)
 const pending=await call('eth_getTransactionCount',f.from,'pending')
 check(+nonce===f.first+step&&+pending===+nonce,'Há um envio pendente ou o nonce mudou.')
 const [native,usdc]=await Promise.all([call('eth_getBalance',f.from,tag),call('eth_call',{to:f.usd,data:balanceOf(f.from)},tag)])
 const needed=f.amount.slice(step,3).reduce((a,n)=>a+BigInt(n)+35000000000000n,step<4?100000000000000n:0n)
 check(BigInt(native)>=needed&&BigInt(usdc)>=(step<4?240000n:0n),'Saldo insuficiente.')
 const code=a=>call('eth_getCode',a,tag)
 const beacon='0x659f40EFD07d70224B7Ac61E4721F6f3E11B625E'
 const impl='0xbD080eeF044a3E6226757487C5cef33568AfEfD6'
 const b=await call('eth_getStorageAt',f.usd,'0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50',tag)
 const i=await call('eth_call',{to:beacon,data:'0x5c60da1b'},tag)
 check(BigInt(b)===BigInt(beacon)&&BigInt(i)===BigInt(impl),'Implementação do USDC alterada.')
 for(const [addr,pin] of [[f.usd,'0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694'],[beacon,'0xc56839de3666971ce2ca986d3b5b7e43baf1049b79e51d5180bad2ff542afc3c'],[impl,'0xec38c2f07c2af086825cdfc7baa4d23d57fc0e802fca6b56073ecd8d87a56acd']])
  check(keccak256(await code(addr))===pin,'Código do USDC alterado.')
 for(const addr of [f.from,...f.to])check(await code(addr)==='0x','Conta não corresponde ao plano.')
 for(let k=0;k<3;k++)check(BigInt(await call('eth_getBalance',f.to[k],tag))===(k<step?BigInt(f.amount[k]):0n),'Saldo de destino divergente.')
 check(BigInt(await call('eth_call',{to:f.usd,data:balanceOf(f.to[2])},tag))===(step===4?240000n:0n),'USDC de destino divergente.')
 const seen=[]
 for(const [k,h] of hashes.entries()){
  const e=envelope(f,k),t=await call('eth_getTransactionByHash',h),r=await call('eth_getTransactionReceipt',h)
  check(t&&r&&+r.status===1&&+r.blockNumber<=height&&r.transactionHash===h&&t.hash===h,'Aguardando o recibo ou envio revertido.')
  const header=await call('eth_getBlockByNumber',r.blockNumber,false)
  check(header?.hash===t.blockHash&&t.blockHash===r.blockHash&&header.transactions[Number(r.transactionIndex)]===h,'Bloco divergente.')
  check(same(t.from,e.from)&&same(t.to,e.to)&&same(t.input,e.data)&&BigInt(t.value)===BigInt(e.value)&&+t.nonce===+e.nonce&&
   +t.chainId===99901&&+t.type===2&&BigInt(t.gas)<=BigInt(e.gas)&&BigInt(t.maxFeePerGas)<=BigInt(e.maxFeePerGas)&&
   BigInt(t.maxPriorityFeePerGas)<=BigInt(e.maxPriorityFeePerGas)&&!t.authorizationList?.length,'Envio diverge dos tetos. Interrompa.')
  if(k===3)check(r.logs.filter(l=>!l.removed&&same(l.address,f.usd)&&l.topics[0]===move&&BigInt(l.topics[1])===BigInt(f.from)&&
   BigInt(l.topics[2])===BigInt(f.to[2])&&BigInt(l.data)===240000n).length===1,'Evento USDC ausente.')
  seen.push([h,r.blockHash,r.gasUsed])
 }
 if(step<4){
  const e=envelope(f,step)
  const estimate=await call('eth_estimateGas',e)
  check(+estimate>0&&+estimate<=+e.gas,'Gas acima do orçamento.')
 }
 check((await call('eth_getBlockByNumber',tag,false)).hash===block.hash,'Reorganização.')
 return {...result,native,usdc,seen}
}

async function inspectBoth(hashes){
 hashes=hashes.map(low)
 check(hashes.length<=4&&new Set(hashes).size===hashes.length&&hashes.every(h=>/^0x[a-f0-9]{64}$/.test(h)),'Hashes.')
 const calls=urls.map(client)
 const height=Math.min(...await Promise.all(calls.map(call=>call('eth_blockNumber'))))
 const [a,b]=await Promise.all(calls.map(call=>snapshot(call,height,hashes)))
 check(JSON.stringify(a)===JSON.stringify(b))
 return {at:Date.now(),height,chain:99901,step:a.step}
}
function screen(f,envelope,inspectBoth){
 const el=id=>document.getElementById(id),status=s=>el('status').textContent=s
 const wallets=[],k='prommx-239/fund/'+f.from+'/'+f.first,save=a=>localStorage.setItem(k,JSON.stringify(a))
 let active,version=0,working=false,visibleStep=null
 const selected=()=>wallets[Number(el('choice').value)]
 const changes=()=>{version++;visibleStep=null;el('send').disabled=true;if(!working)status('A seleção da carteira foi atualizada. Confira a conexão.')}
 const scope=async(w,step)=>{
  const id=version
  const [chain,users]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>w.request({method})))
  const net=Number(chain),account=users?.[0]||''
  el('account').textContent=account||'Desconectada'
  el('chain').textContent=Number.isSafeInteger(net)?String(net):'Indisponível'
  el('expected').textContent=String(f.first+step)
  el('current').textContent='Aguardando conta e rede'
  el('switch').hidden=net===f.chain
  el('select').hidden=account.toLowerCase()===f.from.toLowerCase()
  if(net!==f.chain)throw Error('Rede atual '+net+'. Use o botão para selecionar Elysium Mainnet 99901 na extensão.')
  if(account.toLowerCase()!==f.from.toLowerCase())throw Error('A conta ativa é '+(account||'desconectada')+'. Selecione '+f.from+' na extensão.')
  const [current,pending]=await Promise.all(['latest','pending'].map(tag=>w.request({method:'eth_getTransactionCount',params:[f.from,tag]})))
  el('current').textContent=Number(current)+' confirmado · '+Number(pending)+' pendente'
  if(Number(current)!==f.first+step||Number(pending)!==f.first+step)
   throw Error('Nonce esperado '+(f.first+step)+'. A extensão indicou '+Number(current)+' confirmado e '+Number(pending)+' pendente. Confira o histórico. Se já enviou, recupere o hash sem repetir.')
  if(w!==selected()||w!==active)throw Error('Extensão selecionada mudou. Conecte novamente.')
  return id===version
 }
 async function stable(w,step){
  if(!await scope(w,step)){
   await new Promise(done=>setTimeout(done,250))
   if(!await scope(w,step))throw Error('A extensão está alternando contas ou redes. Aguarde a seleção estabilizar.')
  }
 }
 const seen=()=>JSON.parse(localStorage.getItem(k)||'[]')
 function add(w,name){
  if(!w?.request||wallets.includes(w))return
  const o=document.createElement('option')
  o.textContent=(name||'Carteira EVM').slice(0,70);o.value=wallets.length
  wallets.push(w);el('choice').append(o)
  for(const event of ['accountsChanged','chainChanged','disconnect'])w.on?.(event,()=>{if(w===selected()){if(event==='disconnect')active=null;changes()}})
 }
 el('choice').onchange=()=>{active=null;changes()}
 window.addEventListener('eip6963:announceProvider',e=>add(e.detail?.provider,e.detail?.info?.name))
 window.dispatchEvent(new Event('eip6963:requestProvider'))
 for(const w of window.ethereum?.providers||[window.ethereum])add(w,w?.isRabby?'Rabby':w?.isMetaMask?'MetaMask':'Carteira')
 function paint(){
  const a=seen()
  for(let i=0;i<4;i++){
   const line=el('line'+i)
   line.replaceChildren()
   if(/^0x[0-9a-f]{64}$/i.test(a[i])){
    const link=document.createElement('a')
    link.textContent=a[i]
    link.href='https://elysium.kinetiq.xyz/tx/'+a[i]
    link.rel='noopener noreferrer';link.target='_blank'
    line.append(link)
   }else if(a[i])line.textContent='Envio incerto. Confira a extensão antes de continuar.'
  }
 }
 async function inspect(){
  if(location.origin!==f.url||!active)throw Error('Conecte a extensão na origem indicada.')
  const a=seen(),step=a.length,w=active
  if(step>4||a.some(h=>!/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Confirme o hash pendente. Nunca repita o envio.')
  await stable(w,step)
  status('Conta e rede corretas. Conferindo os dois RPCs…')
  const data=await inspectBoth(a)
  if(data.step!==step||data.chain!==99901||Math.abs(Date.now()-data.at)>20000)throw Error('Verificação indisponível ou pendente. '+(data.reason||'')+' Confira de novo sem reenviar.')
  await stable(w,step)
  el('source').textContent='Bloco '+data.height+' · nonce '+(f.first+step)+' confirmado nos dois RPCs'
  if(step===4){status('Quatro recibos verificados nas duas fontes. Envie os hashes ao agente.');return step}
  el('send').textContent='Conferir na extensão · '+f.labels[step]
  status('Bloco '+data.height+' · próximo nonce '+(f.first+step)+'. Confira o destino, o valor e o gas na extensão.')
  return step
 }
 async function operate(action){
  if(working)return
  working=true;el('send').disabled=el('connect').disabled=true;status('Conferindo conta e rede…')
  try{await navigator.locks.request(k,{ifAvailable:true},async lock=>{
   if(!lock)throw Error('Outra aba está processando o financiamento.')
   if(action==='switch'||action==='select'){
    const w=selected()
    if(!w)throw Error('Selecione uma extensão.')
    if(action==='switch')await w.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x1863d'}]})
    else await w.request({method:'wallet_requestPermissions',params:[{eth_accounts:{}}]})
    active=w
   }
   if(action==='connect'){
    const w=wallets[Number(el('choice').value)]
    if(!w)throw Error('Abra no navegador com a carteira instalada.')
    await w.request({method:'eth_requestAccounts'});active=w
   }
   if(action==='recover'){
    const v=el('restore').value.trim().split(/[\s,]+/)
    if(v.length>4||v.some(h=>!/^0x[a-f0-9]{64}$/i.test(h)))throw Error('Use somente os hashes em ordem.')
    const old=seen()
    if(v.length<old.length||old.some((h,i)=>h!=='uncertain'&&h!==v[i]))throw Error('O histórico diverge.')
    if((await inspectBoth(v)).step!==v.length)throw Error('Os hashes ainda não foram confirmados pelas duas fontes.')
    save(v);paint()
   }
   const prepared=visibleStep
   const step=await inspect()
   if(step===4)return
   if(action!=='send'){visibleStep=step;el('send').disabled=false;return}
   if(prepared!==step||visibleStep!==step)throw Error('A seleção mudou. Confira de novo sem reenviar.')
   const a=seen()
   if(a.length!==step)throw Error('Etapa alterada.')
   const tx=envelope(f,step)
   save([...a,'uncertain'])
   let hash
   try{hash=await active.request({method:'eth_sendTransaction',params:[tx]})}
   catch(e){
    if(+e.code===4001){save(a);throw Error('Envio recusado. Confira de novo para continuar.')}
    throw Error('Resposta incerta. Recupere o hash da extensão. Não reenvie.')
   }
   if(!/^0x[a-f0-9]{64}$/i.test(hash))throw Error('Confira o hash na extensão.')
   save([...a,hash]);paint()
   status('Envio registrado. Aguardando inclusão nas duas fontes…')
   await new Promise(resolve=>setTimeout(resolve,2200))
   const next=await inspect()
   visibleStep=next;el('send').disabled=next>=4
  })}catch(e){status(String(e.message||'Falha').slice(0,260))}
  finally{paint();working=false;el('connect').disabled=false}
 }
 for(const mode of ['connect','send','recover','switch','select'])el(mode).onclick=()=>operate(mode)
 paint()
}
screen(f,envelope,inspectBoth)
