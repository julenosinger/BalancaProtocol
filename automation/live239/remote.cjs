// Query only publicly available chain, ledger, tape and funding data.
const E=require('../../vault/node_modules/ethers')
const net=require('./network.cjs'),policy=require('./policy.cjs'),c=require('./release.json'),p=require('./acceptance.json')
const rpcUrls=[c.rpc[0],'https://elysium.drpc.org']
const clients=rpcUrls.map(url=>new E.JsonRpcProvider(url,99901,{cacheTimeout:-1,batchMaxCount:url===c.rpc[0]?8:1,staticNetwork:true}))
const out=x=>console.log('remote239',JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
async function read(){
 const now=Date.now()
 for(const url of [...rpcUrls,c.rpc[1]]){
  try{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:'eth_chainId',jsonrpc:'2.0',params:[],id:1}),redirect:'error',signal:AbortSignal.timeout(5000)})
   out({url,status:r.status,chain:(await r.text()).slice(0,180)})
  }catch{out({url,unavailable:true})}
 }
 const [b,t]=await Promise.all([net.head(clients),net.book({fetch})])
 const q=policy.schedule({base:b.base,units:[1069200n,799200n],tape:t,at:Date.now()})
 await net.pinCode(clients,b)
 const parties=[]
 for(const addr of p.addresses)parties.push(await net.balances(clients,addr,b))
 out({rpcUrls,b,elapsed:Date.now()-now,estimate:q,accounts:parties})
 for(const buy of [false,true]){
  const r=policy.limit(t,buy,BigInt(p.trade),Date.now())
  out({buy,...r,executor:q.executorFees[+buy],grossLimit:r.maximum+BigInt(q.executorFees[+buy])})
 }
}
read().catch(e=>{console.error('remote239 error',e.shortMessage||e.message.slice(0,180),e.info?.error?.message?.slice?.(0,170)||e.info?.responseBody?.slice?.(0,180)||e.error?.message?.slice?.(0,155),e.stack.split('\n').slice(1,3).map(x=>x.slice(0,130)));process.exitCode=1}).finally(()=>clients.forEach(x=>x.destroy()))
