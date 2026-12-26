'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {normalize,engine}=require('../../market/candles238.cjs')
const {history}=require('../../market/oracle.cjs')
const {candles}=require('../live.cjs')
const W=require('../../vault/swap-wallet.cjs'),R=require('../../vault/review235.cjs')
const reads=require('../../multi/reads.js')
const at=1800000000000
const rows=end=>Array.from({length:6},(_,i)=>{
 const t=end-360000+i*60000
 return {t,T:t+59999,s:'HYPE',i:'1m',c:String(65+i)}
})
const payload=rows(at),signal=()=>new AbortController().signal
const run=load=>engine({load,history,clock:()=>at+5,sleep:async()=>{}})
test('238 · six closed UTC intervals in canonical order, ignore the open row',()=>{
 a.deepEqual(normalize([...payload,...payload,rows(at+60000)[5]].reverse(),at),payload)
 a.throws(()=>normalize([...payload,{...payload[1],c:'5'}],at),/CONFLICTING/)
 a.throws(()=>normalize(payload.slice(0,5),at),/INCOMPLETE/)
 a.throws(()=>normalize(payload,at+1),/BAD/)
})
for(const bad of [{i:'5m'},{s:'BTC'},{T:at},{t:at-1500},{c:'0'},{c:'-1'},{c:'0.0'},{c:'bad'}]){
 test('238 · fail closed '+JSON.stringify(bad),()=>{
  a.throws(()=>normalize([{...payload[0],...bad},...payload.slice(1)],at))
 })
}
test('238 · same service deduplicates, networks and signer isolates do not share samples',async()=>{
 let hits=0
 const load=async(k,b)=>{
  a.equal(b.req.startTime,at-360000);a.equal(b.req.endTime,at-1);hits++
  return payload
 }
 const read=run(load)
 const [a1,a2,a3]=await Promise.all([read('mainnet'),read('mainnet'),read('testnet')])
 a.equal(a1,a2);a.notEqual(a1,a3);a.equal(hits,2)
 a.equal(await read('mainnet'),a1);a(Object.isFrozen(a1))
 await run(load)('mainnet')
 a.equal(hits,3)
 await a.rejects(read('other'),/SOURCE_IDENTITY/)
})
test('238 · rollover during transport re-requests the new interval, no stale fallback',async()=>{
 let now=at+59950,n=0
 const read=engine({load:async(k,b)=>{n++;now+=100;return n<=2?rows(b.req.endTime+1):[]},
  clock:()=>now,sleep:async()=>{},history})
 const x=await read('mainnet')
 a.equal(x.end,at+60000);a.equal(n,2)
 now+=60000
 await a.rejects(read('mainnet'),/INCOMPLETE/)
 a.equal(n,4)
})
for(const reason of ['RPC_THROTTLED','TimeoutError','INCOMPLETE']){
 test('238 · one bounded recovery '+reason,async()=>{
  let n=0
  const read=run(async()=>{
   if(!n++){
    if(reason==='INCOMPLETE')return payload.slice(1)
    throw Object.assign(Error(reason),{name:reason})
   }
   return payload
  })
  a.deepEqual(await read('mainnet'),history(payload,'mainnet',at));a.equal(n,2)
 })
}
test('238 · respect long Retry-After and never synthesize empty candles',async()=>{
 let n=0
 await a.rejects(candles('mainnet',async()=>{n++;return new Response('',{status:429,headers:{'Retry-After':'60'}})},at),/THROTTLED/)
 a.equal(n,1)
})
test('238 · exact edge, bounded retry, never retry a wallet request',async()=>{
 a.equal(R.candleWait(at+55000),5500);a.equal(R.candleWait(at+500),0);a.equal(R.candleWait(at+12345),0)
 let n=0,t=0
 await a.rejects(R.requestProof(false,'{}',signal(),async path=>{
  a.equal(path,'/api/v5/quote');n++
  return Response.json({error:'CANDLE_ROLLOVER',retryAfterMs:3500},{status:409})
 },async ms=>{t=ms},null,true))
 a.equal(n,2);a(t>=3500&&t<=10000)
})
test('238 · full checkpoint failover on Mainnet only, no cross-network fallback',async()=>{
 const seen=[]
 const read=async(_,c,owner,s,clock,id)=>{
  seen.push(id)
  if(id==='wallet')throw Error('THROTTLED')
  return {base:{balance:0n},quote:{balance:0n},native:0n}
 }
 a.equal((await W.refresh({},{chain:99901},'a',signal(),read)).native,0n)
 await a.rejects(W.refresh({},{chain:99801},'a',signal(),read),/THROTTLED/)
 a.deepEqual(seen,['wallet','wallet-backup','wallet'])
})
test('238 · account invalidation and identity errors do not fail over',async()=>{
 const controller=new AbortController()
 controller.abort()
 let calls=0
 const f=async()=>{calls++;throw Error('Wrong token decimals.')}
 await a.rejects(W.refresh({},{chain:99901},'x',controller.signal,f))
 await a.rejects(W.refresh({},{chain:99901},'x',signal(),f),/Wrong token/)
 a.equal(calls,1)
})
test('238 · stale is visibly distinct from zero, missing or authorization',()=>{
 const old={base:{balance:1n},native:2n,block:{time:at}}
 const x=W.amounts(old,false,'0.1',null,at+16000)
 a.equal(x.balance,null);a.equal(x.native,undefined)
 a.equal(W.display(x.balance,1357064n,6,'Checking','stale'),'1.357064 (stale)')
 a.equal(W.display(0n,10n,6,'Checking','stale'),'0.0')
 a.equal(W.display(null,null,6,'Checking','stale'),'Checking')
 a.equal(W.portion(false,x.balance,{},100),0n)
})
test('238 · sell MAX respects available cash, fee precision, pause and AMM size',()=>{
 const base=10n**18n,view={atomic:true,market:{fee:10n,cap:base,quote:{available:73500n}},
  freshInfo:true,started:at,stamp:at,mark:70n*base,oracle:70n*base}
 a.equal(W.maximum(false,base,view,at),base/1000n)
 view.market.quote.available=0n
 a.equal(W.maximum(false,base,view,at),0n)
})
test('238 · preserve request IDs and five-per-envelope cap in swap checkpoint',async()=>{
 const hits=[]
 const fn=reads.create(async(_,pack)=>{
  hits.push(pack.length)
  a(pack.length<=5)
  return pack.map(j=>({jsonrpc:'2.0',id:j.id,result:j.params[0]})).reverse()
 },{spacing:0})
 const raw=fn({chain:99901,rpcURL:'https://unit.invalid',family:'Elysium'},signal(),'swap')
 const values=await Promise.all(Array.from({length:6},(_,i)=>raw(i<4?'eth_call':'eth_getBlockByNumber',[i])))
 a.deepEqual(values,[0,1,2,3,4,5])
 a.deepEqual(hits,[2,4])
})
