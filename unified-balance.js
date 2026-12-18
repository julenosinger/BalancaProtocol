// Read-only account sources. No approvals, signing, transfer, or simulated assets.
const UnifiedBalance=(()=>{
 const domains=Object.freeze({0:'Ethereum',1:'Avalanche',2:'Optimism',3:'Arbitrum',6:'Base',7:'Polygon',10:'Unichain',13:'Sonic',14:'World Chain',16:'Sei',19:'HyperEVM',26:'Arc'})
 const config=Object.freeze({
  testnet:Object.freeze({chain:99801,elysium:'https://testnet-rpc.elysium.kinetiq.xyz',eUsdc:'0x7D29d8047B905000459c0E80c34a26CeedcB47b2',eWrap:'0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234',hyperChain:998,hyper:'https://rpc.hyperliquid-testnet.xyz/evm',hUsdc:'0x2B3370eE501B4a559b57D449569354196457D8Ab',core:'https://api.hyperliquid-testnet.xyz/info',gateway:'https://gateway-api-testnet.circle.com/v1/balances'}),
  mainnet:Object.freeze({chain:99901,elysium:'https://rpc.elysium.kinetiq.xyz',eUsdc:'0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65',eWrap:'0xbA876237B0F021A6c6D852d6c26E107997cC5E81',hyperChain:999,hyper:'https://rpc.hyperliquid.xyz/evm',hUsdc:'0xb88339CB7199b77E23DB6E890353E22632Ba630f',core:'https://api.hyperliquid.xyz/info',gateway:'https://gateway-api.circle.com/v1/balances'})
 })
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const validAddress=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)
 const uint=(v,word=false)=>{
  check(typeof v==='string'&&(word?/^0x[0-9a-f]{64}$/i:/^0x[0-9a-f]{1,64}$/i).test(v),'Invalid RPC number')
  return BigInt(v)
 }
 function decimal(v,places=6,signed=false){
  check(typeof v==='string'&&/^-?\d{1,78}(\.\d{1,18})?$/.test(v),'Invalid decimal amount')
  const negative=v.startsWith('-'),[whole,frac='']=v.replace(/^-/,'').split('.')
  check((signed||!negative)&&frac.length<=places,'Unexpected amount precision')
  const value=BigInt(whole+frac.padEnd(places,'0'))
  return negative?-value:value
 }
 function fmt(value,places=6){
  const negative=value<0n, digits=(negative?-value:value).toString().padStart(places+1,'0')
  return (negative?'-':'')+digits.slice(0,-places).replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+digits.slice(-places)
 }
 function gatewayRows(data,address){
  check(validAddress(address)&&Array.isArray(data?.balances),'Invalid Gateway balances')
  if(data.token!==undefined)check(data.token==='USDC','Unexpected Gateway token')
  const seen=new Map()
  for(const row of data.balances){
   check(row&&Number.isInteger(row.domain)&&Object.hasOwn(domains,row.domain)&&!seen.has(row.domain),'Unexpected or duplicate Gateway domain')
   if(row.depositor!==undefined)check(validAddress(row.depositor)&&row.depositor.toLowerCase()===address.toLowerCase(),'Unexpected Gateway depositor')
   seen.set(row.domain,decimal(row.balance))
  }
  const rows=Object.entries(domains).map(([id,name])=>({id:Number(id),name,amount:seen.get(Number(id))??null}))
  return {rows,total:rows.every(r=>r.amount!==null)?rows.reduce((sum,r)=>sum+r.amount,0n):null}
 }
 async function post(url,body,signal){
  const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,10000)
  if(signal?.aborted)abort()
  signal?.addEventListener('abort',abort,{once:true})
  try{
   const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',cache:'no-store',signal:c.signal,body:JSON.stringify(body)})
   check(res.ok,'Source unavailable · HTTP '+res.status)
   return await res.json()
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 }
 let rpcId=0
 function rpc(url,signal,request=post){
  return async(method,params=[])=>{
   const id=++rpcId,r=await request(url,{jsonrpc:'2.0',id,method,params},signal)
   check(r?.id===id&&r.jsonrpc==='2.0'&&!r.error,'RPC rejected '+method)
   return r.result
  }
 }
 async function readWallet(call,chain,address,tokens,now=Date.now){
  check(validAddress(address),'Invalid wallet')
  check(uint(await call('eth_chainId'))===BigInt(chain),'Wrong RPC network')
  const block=await call('eth_getBlockByNumber',['latest',false])
  const height=uint(block?.number),time=Number(uint(block?.timestamp))*1000
  const fresh=()=>Number.isSafeInteger(time)&&now()-time<=30000&&time<=now()+2000
  check(fresh(),'Stale RPC block')
  const native=uint(await call('eth_getBalance',[address,block.number]))
  const values=await Promise.all(tokens.map(async({token,decimals})=>{
   const callToken=data=>call('eth_call',[{to:token,data},block.number])
   check(uint(await callToken('0x313ce567'),true)===BigInt(decimals),'Unexpected token decimals')
   return uint(await callToken('0x70a08231'+address.slice(2).padStart(64,'0')),true)
  }))
  check(fresh(),'RPC block expired')
  return {height,time,native,values}
 }
 function coreSummary(data,now=Date.now()){
  check(Number.isSafeInteger(data?.time)&&data.time<=now+2000&&now-data.time<=30000,'Stale HyperCore data')
  const margin=data.marginSummary
  // Account value can be negative. Margin and withdrawable must be nonnegative.
  return {equity:decimal(margin?.accountValue,8,true),margin:decimal(margin?.totalMarginUsed,8),withdrawable:decimal(data.withdrawable,8),time:data.time}
 }
 function sources(env,address,signal,request=post){
  const c=config[env]
  check(c&&validAddress(address),'Invalid environment or account')
  return {
   elysium:()=>readWallet(rpc(c.elysium,signal,request),c.chain,address,[{token:c.eUsdc,decimals:6},{token:c.eWrap,decimals:18}]),
   hyper:()=>readWallet(rpc(c.hyper,signal,request),c.hyperChain,address,[{token:c.hUsdc,decimals:6}]),
   core:async()=>coreSummary(await request(c.core,{type:'clearinghouseState',user:address},signal)),
   gateway:async()=>gatewayRows(await request(c.gateway,{token:'USDC',sources:Object.keys(domains).map(domain=>({domain:Number(domain),depositor:address}))},signal),address)
  }
 }
 function mount(){
  const $=id=>document.getElementById(id),put=(id,text)=>{$(id).textContent=text}
  const fields=['ubElysium','ubHyper','ubGateway','ubGateGas','ubWrap','ubHyperGas','ubCoreEquity','ubCoreMargin','ubCoreWithdrawable']
  const states=['ubElysiumState','ubHyperState','ubGatewayState','ubCoreState']
  let session=null,controller=null,epoch=0,expires=0
  function clear(){
   epoch++;controller?.abort();controller=null;expires=0
   fields.forEach(id=>put(id,'—'));states.forEach(id=>put(id,'Not read'))
   $('ubDomains').replaceChildren()
  }
  function context(env,address,visible){
   const next=visible&&config[env]?{env,address:validAddress(address)?address.toLowerCase():null}:null
   if(next&&session&&next.env===session.env&&next.address===session.address)return
   clear();session=next
   $('ubRefresh').disabled=!session?.address
   put('ubEnv',session?.env==='mainnet'?'Mainnet · real balances':'Testnet · test tokens')
   put('ubStatus',session?.address?'Ready to read · '+session.address: 'Connect a wallet on the selected Elysium network.')
  }
  function walletResult(key,v){
   const isE=key==='elysium'
   put(isE?'ubElysium':'ubHyper',fmt(v.values[0])+' USDC')
   put(isE?'ubGateGas':'ubHyperGas',fmt(v.native,18)+' HYPE')
   if(isE)put('ubWrap',fmt(v.values[1],18)+' WHYPE')
   put(isE?'ubElysiumState':'ubHyperState','Block '+v.height.toString())
  }
  function gatewayResult(v){
   put('ubGateway',v.total===null?'Incomplete':fmt(v.total)+' USDC')
   put('ubGatewayState',v.total===null?'Some domains not returned':'All configured EVM domains read')
   for(const row of v.rows){
    const tr=$('ubDomains').insertRow()
    tr.insertCell().textContent=row.name+' · '+row.id
    tr.insertCell().textContent=row.amount===null?'Not returned':fmt(row.amount)+' USDC'
   }
  }
  async function refresh(){
   if(!session?.address||controller)return
   clear()
   const run=epoch,s=session
   controller=new AbortController()
   const signal=controller.signal
   $('ubRefresh').disabled=true
   put('ubStatus','Reading independent sources…')
   const reads=sources(s.env,s.address,signal)
   const entries=[['elysium','ubElysiumState',v=>walletResult('elysium',v)],['hyper','ubHyperState',v=>walletResult('hyper',v)],['gateway','ubGatewayState',gatewayResult],['core','ubCoreState',v=>{
    put('ubCoreEquity',fmt(v.equity,8)+' USD');put('ubCoreMargin',fmt(v.margin,8)+' USD');put('ubCoreWithdrawable',fmt(v.withdrawable,8)+' USD');put('ubCoreState','Default perp market · API snapshot')
   }]]
   let successful=0
   await Promise.all(entries.map(async([key,id,render])=>{
    put(id,'Reading…')
    try{const result=await reads[key]();if(run!==epoch)return;render(result);successful++}
    catch{if(run===epoch)put(id,'Unavailable · retry')}
   }))
   if(run!==epoch)return
   controller=null;expires=Date.now()+30000
   $('ubRefresh').disabled=false
   put('ubStatus',successful+' of 4 sources read · '+new Date().toLocaleTimeString()+' · Independent snapshots')
  }
  $('ubRefresh').onclick=refresh
  function tick(){
   if(expires&&Date.now()>=expires){
    clear();put('ubStatus','Snapshot expired · refresh to read current balances')
    $('ubRefresh').disabled=!session?.address
   }
  }
  return {context,tick}
 }
 return {config,domains,decimal,fmt,gatewayRows,readWallet,coreSummary,sources,mount}
})()
if(typeof module!=='undefined')module.exports=UnifiedBalance
