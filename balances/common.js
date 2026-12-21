// Only public, fixed endpoints. Domain IDs are independent of EVM chain IDs.
const BalanceData=(()=>{
 const domains=Object.freeze({0:'Ethereum',1:'Avalanche',2:'Optimism',3:'Arbitrum',6:'Base',7:'Polygon',10:'Unichain',13:'Sonic',14:'World Chain',16:'Sei',19:'HyperEVM',26:'Arc'})
 const config=Object.freeze({
  testnet:Object.freeze({chain:99801,elysium:'https://testnet-rpc.elysium.kinetiq.xyz',eUsdc:'0x7D29d8047B905000459c0E80c34a26CeedcB47b2',eWrap:'0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234',hyperChain:998,hyper:'https://rpc.hyperliquid-testnet.xyz/evm',hUsdc:'0x2B3370eE501B4a559b57D449569354196457D8Ab',core:'https://api.hyperliquid-testnet.xyz/info',gateway:'https://gateway-api-testnet.circle.com/v1/balances'}),
  mainnet:Object.freeze({chain:99901,elysium:'https://rpc.elysium.kinetiq.xyz',eUsdc:'0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65',eWrap:'0xbA876237B0F021A6c6D852d6c26E107997cC5E81',hyperChain:999,hyper:'https://rpc.hyperliquid.xyz/evm',hUsdc:'0xb88339CB7199b77E23DB6E890353E22632Ba630f',core:'https://api.hyperliquid.xyz/info',gateway:'https://gateway-api.circle.com/v1/balances'})
 })
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const validAddress=a=>!/^0x0{40}$/i.test(a)&&typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)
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
 async function post(url,body,signal,timeout=14000){
  const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,timeout)
  if(signal?.aborted)abort()
  signal?.addEventListener('abort',abort,{once:true})
  try{
   const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',cache:'no-store',signal:c.signal,body:JSON.stringify(body)})
   if(!res.ok)throw Object.assign(Error('Source unavailable · HTTP '+res.status),{status:res.status,retryAfter:res.headers?.get?.('Retry-After')})
   const data=await res.json()
   if(c.signal.aborted)throw Error('Timeout')
   return data
  }catch(e){
   if(c.signal.aborted)throw Error('Request timed out')
   if(e instanceof TypeError)throw Error('Network or CORS error')
   throw e
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 }
 // Only the integrated application owns the fixed same-origin read route.
 async function scoped(network,source,address,signal,fallback){
  if(typeof location==='undefined'||location.hostname!=='balanca-automation-preview.julenosinger.workers.dev')return fallback()
  try{
   const r=await post('/api/wallet',{network,source,address},signal,16500)
   check(r.network===network&&r.source===source&&r.value,'Mismatched scope')
   return JSON.parse(JSON.stringify(r.value),(_,v)=>v&&typeof v==='object'&&Object.keys(v).length===1&&
    typeof v.integer==='string'&&/^-?\d{1,78}$/.test(v.integer)?BigInt(v.integer):v)
  }catch(e){
   if(signal.aborted||e.status===429||e.status===400||e.status===403||e.message==='Mismatched scope')throw e
   return fallback()
  }
 }
 const fresh=(time,now)=>Number.isSafeInteger(time)&&time>0&&time<=now+2000&&now-time<30000
 const display=(value,places=6)=>fmt(value,places).replace(/(\.\d\d\d*?)0+$/,'$1')
 return Object.freeze({domains,config,check,validAddress,uint,decimal,fmt,display,post,fresh,scoped})
})()
if(typeof module!=='undefined')module.exports=BalanceData
