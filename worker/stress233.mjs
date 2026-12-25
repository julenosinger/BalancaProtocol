// A single cached public HYPE/USD benchmark for independent Mainnet stress
// scenarios. Never an input to the mark/oracle price, a swap or a permit.
let snapshot,until=0
export async function benchmark(fetcher=fetch,now=Date.now()){
 if(until>now)return snapshot&&now>=snapshot.at&&now-snapshot.at<120000?snapshot:null
 until=now+60000
 try{
  const url='https://api.coingecko.com/api/v3/simple/price?ids=hyperliquid&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true'
  const r=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(2800),cf:{cacheEverything:true,cacheTtl:60}})
  if(!r.ok||r.redirected||r.status!==200)return null
  const {hyperliquid:x}=await r.json(),at=x.last_updated_at*1000
  if(!Number.isSafeInteger(at)||now-at>=120000||at>now||!Number.isFinite(x.usd)||x.usd<=0||
   !Number.isFinite(x.usd_24h_change)||Math.abs(x.usd_24h_change)>10000)return null
  const microUsd=Math.round(x.usd*1e6)
  if(!Number.isSafeInteger(microUsd)||!microUsd)return null
  snapshot={chain:99901,at,microUsd,changeBps:Math.sign(x.usd_24h_change)*Math.ceil(Math.abs(x.usd_24h_change)*100)}
  return snapshot
 }catch{return null}
}
