'use strict'
// Fixed, public, anonymous market reads. No user parameters, orders, signing or writes.
const a=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {createHash}=require('node:crypto')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
async function json(url,body){
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(7500)})
 if(!r.ok||r.headers.has('retry-after'))throw Error('HTTP_'+r.status)
 return r.json()
}
const info=body=>json('https://api.hyperliquid.xyz/info',body)
let seq=0
async function rpc(method,params){
 a.ok(['eth_chainId','eth_getBlockByNumber','eth_call'].includes(method))
 const id=++seq,r=await json('https://rpc.hyperliquid.xyz/evm',{jsonrpc:'2.0',method,params,id})
 a.equal(r.id,id)
 a.ok(r.result!=null&&!r.error)
 return r.result
}
const price=x=>{a.ok(typeof x==='string'&&/^[0-9]+(?:\.[0-9]{1,6})?$/.test(x)&&Number(x)>0);return x}
const read=async (n,tag)=>{
 const to='0x'+n.toString(16).padStart(40,'0'),data='0x'+(159).toString(16).padStart(64,'0')
 const raw=await rpc('eth_call',[{to,data},tag])
 a.ok(/^0x[0-9a-f]{64,}$/i.test(raw)&&raw.length%64===2)
 return raw.slice(2).match(/.{64}/g).map(x=>BigInt('0x'+x).toString())
}
async function direct(){
 a.equal(BigInt(await rpc('eth_chainId',[])),999n)
 const header=t=>rpc('eth_getBlockByNumber',[t,false])
 const b=await header('latest'),t=b.number
 const values={}
 for(const n of [0x807,0x806,0x80e])values[n.toString(16)]=await read(n,t)
 const c=await header(t)
 for(const k of ['hash','parentHash','number','timestamp','baseFeePerGas'])a.equal(b[k],c[k])
 a.ok(c.hash&&t)
 console.log('PUBLIC_999',JSON.stringify({t,hash:b.hash,time:Number(b.timestamp),values}))
}
async function market(){
 const [m,ctx]=await info({type:'metaAndAssetCtxs'})
 const i=m.universe.findIndex(x=>x.name==='HYPE')
 a.equal(i,159)
 const x=m.universe[i],p=ctx[i]
 a.ok(!x.isDelisted&&x.szDecimals===2)
 const b=await info({type:'l2Book',coin:'HYPE'})
 a.ok(b.coin==='HYPE'&&b.levels.length===2&&Number.isSafeInteger(b.time))
 const levels=b.levels.map((side,j)=>{
  a.ok(side.length&&side.length<=20)
  return side.map((v,k)=>{
   if(k)a.ok((Number(v.px)-Number(side[k-1].px))*(j?1:-1)>0)
   return [price(v.px),price(v.sz)]
  })
 })
 a.ok(Number(levels[0][0][0])<Number(levels[1][0][0]))
 const observed=Date.now()
 console.log('PUBLIC_HYPE',JSON.stringify({observed,time:b.time,asset:i,decimals:x.szDecimals,maxLeverage:x.maxLeverage,table:x.marginTableId,mark:price(p.markPx),oracle:price(p.oraclePx),funding:p.funding,levels}))
 const end=Math.floor(b.time/60000)*60000
 const bars=await info({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-60*60000,endTime:end-1}})
 a.ok(Array.isArray(bars))
 const closed=bars.filter(x=>x.t>=end-60*60000&&x.t<end).map(x=>{
   a.ok(x.s==='HYPE'&&x.i==='1m'&&Number.isSafeInteger(x.t)&&x.t%60000===0&&x.T===x.t+59999)
   return [x.t,price(x.c),x.v]
 })
 a.ok(new Set(closed.map(x=>x[0])).size===closed.length)
 console.log('PUBLIC_BARS',JSON.stringify({end,count:closed.length,digest:hash(closed),last:closed.slice(-7),closes:closed.map(x=>x[1])}))
 await pause(400)
 const f=await info({type:'fundingHistory',coin:'HYPE',startTime:end-86400000,endTime:end-1})
 a.ok(Array.isArray(f)&&f.every(x=>x.coin==='HYPE'&&Number.isSafeInteger(x.time)&&Number.isFinite(Number(x.fundingRate))))
 console.log('PUBLIC_FUNDING',JSON.stringify({end,history:f.map(x=>[x.time,x.fundingRate])}))
}
async function run(){
 const results=await Promise.allSettled([market(),direct()])
 for(const [i,v] of results.entries())if(v.status==='rejected'){
   const reason=v.reason?.message
   console.log('SOURCE_UNAVAILABLE',i,/^HTTP_\d+$/.test(reason)?reason:v.reason?.name)
   process.exitCode=1
 }
}
run()
