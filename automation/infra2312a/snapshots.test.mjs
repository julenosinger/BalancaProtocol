import {test} from 'node:test'
import a from 'node:assert/strict'
import {guarded,recovery} from './guarded.mjs'
import candles from '../../market/candles238.cjs'
import oracle from '../../market/oracle.cjs'
const epoch=1800000000000
const series=end=>Array.from({length:6},(_,j)=>{
 const t=end-(6-j)*60000
 return {s:'HYPE',i:'1m',t,T:t+59999,c:String(40+j),o:'42',l:'39',h:'48',v:'0.5',n:2}
})
const query=end=>({coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1})
const main='HYPER_INFO',q=query(epoch),rows=series(epoch)
test('merge closed observations out of order, never synthesize or retain a complete response',()=>{
 const read=recovery(()=>epoch+59999)
 a.throws(()=>read(main,q,rows.slice(2)),/INCOMPLETE/)
 const v=read(main,q,[rows[1],rows[0],rows[1]])
 a.deepEqual(v.out,rows);a.equal(v.recovered,true);a.equal(v.attempt,2)
 a.throws(()=>read(main,q,[]),/INCOMPLETE/)
})
test('no cross-network, cross-signer or next-minute recovery',()=>{
 let now=epoch
 const read=recovery(()=>now)
 a.throws(()=>read(main,q,rows.slice(2)),/INCOMPLETE/)
 a.throws(()=>read(main+'_TEST',q,rows.slice(0,2)),/INCOMPLETE/)
 a.throws(()=>recovery(()=>now)(main,q,rows.slice(0,2)),/INCOMPLETE/)
 now+=60000
 a.throws(()=>read(main,q,rows),/ROLLOVER/)
 a.throws(()=>read(main,query(now),series(now).slice(3)),/INCOMPLETE/)
})
for(const changes of [{c:'0'},{T:epoch},{s:'ETH'},{t:epoch-1},{i:'5m'},{c:'41'},{v:'0.3'},{n:3}]){
 test('reject and quarantine malformed or conflicting observations '+JSON.stringify(changes),()=>{
  const read=recovery(()=>epoch+10)
  a.throws(()=>read(main,q,[rows[0]]),/INCOMPLETE/)
  a.throws(()=>read(main,q,[{...rows[0],...changes}]),/BAD|CONFLICT/)
  a.throws(()=>read(main,q,rows),/BAD|CONFLICT/)
 })
}
test('real two-attempt reader, transport and volatility validator use exactly two permits',async t=>{
 t.mock.method(Date,'now',()=>epoch+500)
 const calls=[],notes=[]
 const gate=()=>({fetch:async(u,o)=>{calls.push(JSON.parse(o.body));return Response.json({admit:true,closed:true})}})
 let n=0
 const end=candles.boundary(Date.now())
 const send=guarded(gate,'executor',async()=>{
  const v=series(end)
  return Response.json(++n===1?v.slice(0,5):v.slice(4))
 },note=>notes.push(note),true)
 const reader=candles.engine({clock:()=>end,sleep:async()=>{},history:oracle.history,
  load:async(k,p,signal)=>(await send('https://api.hyperliquid.xyz/info',{method:'POST',body:JSON.stringify(p),signal})).json()})
 const result=await Promise.all([reader('mainnet'),reader('mainnet')])
 a.deepEqual(result[0],oracle.history(series(end),'mainnet',end))
 a.deepEqual(result[1],result[0])
 a.deepEqual(calls.map(x=>x.op),['start','release','start','release'])
 a.deepEqual(notes.map(x=>[x.reason,x.attempt]),[['INCOMPLETE_CANDLES',1],['CANDLES_RECOVERED',2]])
 a.equal(n,2)
})
for(const type of ['userAbstraction','userRole','userFunding','meta','userNonFundingLedgerUpdates','extraAgents']){
 test('budget covers '+type+' without logging user fields',async()=>{
  const data=[]
  const send=guarded(()=>({fetch:async(u,o)=>{data.push(o.body);return Response.json({why:'OPEN',wait:65000})}}),'public',
   ()=>a.fail('unmetered'),x=>data.push(JSON.stringify(x)),true)
  await a.rejects(send('https://api.hyperliquid.xyz/info',{method:'POST',body:JSON.stringify({type,user:'never-log-this'})}),
   e=>e.message==='RPC_THROTTLED'&&e.wait2312===65000&&e.localBudget)
  a(!data.join('').includes('never-log-this'))
 })
}

import {infoUnits} from './guarded.mjs'
import {decide} from './capacity.mjs'
test('one aggregate rolling minute across callers with different request costs',()=>{
 const s={starts:[],busy:[],q:[],until:0,errors:0}
 const l={starts:12,slots:2,unitsPerMinute:1200}
 a.equal(infoUnits('candleSnapshot'),21)
 a.equal(infoUnits('l2Book'),2)
 a.equal(infoUnits('userRole'),60)
 for(let i=0;i<20;i++){
  const id=crypto.randomUUID()
  a(decide(s,{op:'start',rank:i%3,units:60,id},i*1200,l).admit)
  a(decide(s,{op:'release',id},i*1200,l).closed)
 }
 const x={op:'start',rank:0,units:2,id:crypto.randomUUID()}
 a.deepEqual(decide(s,x,59999,l),{why:'OPEN',wait:1})
 a(decide(s,x,60000,l).admit)
 a.equal(decide(s,{...x,id:crypto.randomUUID(),units:0},60000,l).why,'CONFIG')
})
test('strict worker mode refuses cross-network, unlisted, and non-read requests before budget',async()=>{
 let calls=0
 const run=guarded(()=>{calls++},'executor',()=>{calls++},()=>{},true,'mainnet')
 for(const [origin,method] of [['testnet-rpc.elysium.kinetiq.xyz','eth_chainId'],['outside.invalid','eth_chainId'],['elysium.drpc.org','eth_sendRawTransaction']]){
  await a.rejects(run('https://'+origin,{method:'POST',body:JSON.stringify({method,params:[]})}),/READ_(NETWORK|ORIGIN|SCOPE)/)
 }
 a.equal(calls,0)
})

test('never follow an upstream redirect in workerd or node',async()=>{
 let attempts=0,reason
 const send=guarded(()=>({fetch:async()=>Response.json({admit:true})}),'reporter',async(url,init)=>{
  attempts++
  a.equal(init.redirect,'manual')
  return Response.redirect('https://unlisted.invalid/',307)
 },e=>{reason=e.reason},true,'mainnet')
 await a.rejects(send('https://api.hyperliquid.xyz/info',{method:'POST',body:JSON.stringify({type:'l2Book'})}),/READ_REDIRECT/)
 a.equal(attempts,1)
 a.equal(reason,'REDIRECT')
})
