'use strict'
// Structural negative controls only. These in-memory objects deliberately
// are not executable plans, real RPC captures or evidence of observations.
const {test}=require('node:test'),a=require('node:assert/strict')
const {profile,sha,PIN}=require('./audit/seal.cjs')
const {match,fields,source}=require('./private-vector.cjs')
const digest=x=>sha(JSON.stringify(x))
function example(){
 const review={manifest:PIN,mode:'independent-read-only',cases:[]}
 const cases=Array.from({length:14},(_,i)=>{
   const input={...profile(i),service:'negative-case-'+i,deadlineMs:5000}
   const main=input.chain===99901,index=main?159:135,suffix=main?'':'_TEST'
   const block='0x'+sha('non-financial-'+i)
   const mark='30000000000000000000'
   const data={block:'0x1234',blockHash:block,revision:'1',sequence:'3',operatorAddress:'0x'+'0'.repeat(40),
    blockNumber:32750802,feeSell:'10',feeBuy:'20',gasSell:'5',gasBuy:'6',
    'block.number':'0x1234','block.hash':block,'prices.hash':block,'tape.external.hash':block,
    'market.prices.hash':block,'tape.book.asks.0.price':'31000000000000000000'}
   const output=fields(i).map(k=>[k,data[k]??mark])
   const tape=[],responses=[]
   const add=(source,request,body)=>{
     const j=tape.length
     const row={source,ordinal:0,rank:0,status:200,retryAfter:null,requestHash:digest([source,request]),body}
     tape.push(row)
     responses.push({capture:sha('event-'+i+'-'+j),digest:digest(row),sent:1000500,received:1000900,
      ...(!source.startsWith('HYPER_INFO')?{requests:request}:{})})
   }
   const rpc=(source,chain)=>{
    const fee=i===1,tag=fee?'0x'+data.blockNumber.toString(16):data.block
    const calls=[['eth_chainId',[]]]
    const results=['0x'+chain.toString(16)]
    if(fee){calls.push(['eth_blockNumber',[]]);results.push(tag)}
    for(let j=0;j<(fee?3:1);j++){
     calls.push(['eth_getBlockByNumber',[tag,false]])
     results.push({number:tag,hash:block,timestamp:'0x3e8',baseFeePerGas:'0x30',parentHash:'0x'+sha('parent-'+i)})
    }
    if(source.startsWith('HYPER_EVM')){
     calls.push(['eth_getBlockByNumber',['latest',false]])
     results.push({...results[1]})
    }
    add(source,calls,results.map((result,id)=>({jsonrpc:'2.0',result,id})))
   }
   rpc(main?'PUBLICNODE':'KINETIQ_TEST',input.chain)
   if(i===1||i===2)rpc('DRPC',input.chain)
   if(i!==1&&i!==2&&i!==5){
    rpc('HYPER_EVM'+suffix,main?999:998)
    const universe=Array.from({length:index+1},(_,j)=>({name:j===index?'HYPE':'other',szDecimals:2}))
    add('HYPER_INFO'+suffix,{type:'metaAndAssetCtxs'},[{universe},universe.map(()=>({markPx:'30',oraclePx:'30'}))])
    if(i===0||i===3)add('HYPER_INFO'+suffix,{type:'l2Book',coin:'HYPE'},
      {coin:'HYPE',time:1000000,levels:[[{px:'30',sz:'1'}],[{px:'31',sz:'2'}]]})
   }
   if(i===4){
    const history={type:'userFillsByTime',startTime:1,endTime:100}
    add('HYPER_INFO',history,[])
    tape.at(-1).rank=3
    Object.assign(responses.at(-1),{history,units:520,digest:digest(tape.at(-1))})
   }
   review.cases.push({id:i+1,chain:input.chain,input:digest(input),capture:sha('case-'+i),started:1000000,completed:1001000,output,responses})
   return {...input,tape,expect:{fields:fields(i),digest:digest(output)}}
 })
 return {cases,review}
}
test('no executable vector or approval is issued on structural agreement',()=>{
 const {cases,review}=example()
 a.deepEqual(match(cases,review,PIN),{formatMatches:14,certified:0,deploymentAllowed:false})
})
test('one change per case to arguments, clock, expected projection or reply is never transferable',()=>{
 const {cases,review}=example()
 for(let i=0;i<14;i++){
   for(const mutate of [c=>c.deadlineMs++,c=>c.expect.fields.reverse(),c=>c.tape[0].ordinal++,c=>c.tape[0].body[0].result='0x00']){
    const copy=structuredClone(cases)
    mutate(copy[i]);a.throws(()=>match(copy,review,PIN))
   }
   const r=structuredClone(review)
   r.cases[i].responses[0].received=r.cases[i].completed+1
   a.throws(()=>match(cases,r,PIN),/CLOCK/)
 }
})
test('shared capture and inconsistent metadata rejected even with a recalculated reply commitment',()=>{
 const {cases,review}=example()
 const ref=review.cases[6]
 const stolen=structuredClone(review)
 stolen.cases[8].responses[0].capture=ref.responses[0].capture
 a.throws(()=>match(cases,stolen,PIN),/RESPONSE/)
 stolen.cases[8].responses[0].capture=ref.capture
 a.throws(()=>match(cases,stolen,PIN),/RESPONSE/)
 const q=cases[6].tape.at(-1)
 q.body[1][159].oraclePx='29'
 ref.responses.at(-1).digest=digest(q)
 a.throws(()=>match(cases,review,PIN),/PRICES/)
})
test('strict physical meter follows two independent pin checks in the unarmed review build',()=>{
 const c=source()
 a.ok(c.exercise.includes('const reviewedPin=null')&&c.exercise.includes('const referencePin=null'))
 a.ok(c.exercise.indexOf('require("./vector.cjs").match')>c.exercise.indexOf('review(cases,t)'))
 a.ok(c.exercise.indexOf('require("./vector.cjs").match')<c.exercise.indexOf('const {sdk,latest}=platform(root)'))
 a.ok(c.exercise.includes('trace.finish(stats)')&&c.exercise.includes('check(!diagnostic&&approved(pin)'))
 new (require('node:vm').Script)(c.vector)
 new (require('node:vm').Script)(c.exercise)
 a.ok(c.exercise.includes('stamp(e,q,body,captured(i,e))'))
 a.ok(c.exercise.includes('Date.now()-histories[0].at<45000'))
})
test('a recorded clock is one-use, case and event bound, and never changes lease time',()=>{
 const {cases,review}=example()
 const {captureTimes}=require('./private-vector.cjs')
 const lookup=captureTimes(cases,review)
 const event={...cases[0].tape.shift(),at:8000000}
 a.throws(()=>lookup(0,{...event,ordinal:3}),/CAPTURE/)
 const record=lookup(0,event)
 a.equal(record.received,review.cases[0].responses[0].received)
 a.throws(()=>lookup(0,event),/CAPTURE/)
 const src=source().exercise
 const stamp=new Function('return ('+src.slice(src.indexOf('function stamp('),src.indexOf('\n}',src.indexOf('function stamp('))+2)+')')()
 const e={source:'HYPER_INFO',at:8000000},b={type:'clearinghouseState',user:'0x'+'1'.repeat(40)}
 for(const [time,accepted] of [[record.received,true],[record.received+1,false],[record.completed-15000,false],[e.at,false]]){
  stamp(e,{status:200,body:{time,assetPositions:[],marginSummary:{accountValue:'1',totalMarginUsed:'0'}}},b,record)
  a.equal(e.validCalls.length,Number(accepted));a.equal(e.at,8000000)
 }
})

test('a fresh digest alone cannot replace a lost ask, RPC anchor, chain id, head or request identity',()=>{
 for(const [i,edit,code] of [
  [3,t=>t.at(-1).body.levels[1].pop(),/EMPTY_ASK/],
  [4,(t,r)=>r.at(-1).units=120,/HISTORY_PROFILE/],
  [4,(t,r)=>r.at(-1).history.endTime++,/HISTORY_PROFILE/],
  [1,t=>t[0].body[1].result='0x123',/HEAD/],
  [1,t=>t[0].body.at(-1).result.number='0x124',/BLOCK/],
  [2,t=>t[1].body[0].result='0x124',/CHAIN/],
  [5,t=>t[0].body[1].result.timestamp='0x1',/BLOCK/],
  [7,t=>t[1].body[1].result.hash='0x'+'2'.repeat(64),/ANCHOR/],
  [11,(t,r)=>r[0].requests[0][0]='eth_blockNumber',/REQUEST/]
 ]){
  const {cases,review}=example(),tape=cases[i].tape,r=review.cases[i].responses
  edit(tape,r)
  for(const [j,q] of tape.entries())r[j].digest=digest(q)
  a.throws(()=>match(cases,review,PIN),code)
 }
})

test('an observed head must agree with an independent numbered HyperEVM read',()=>{
 for(const [change,why] of [
  [(r,b)=>r[1][1][0]='latest',/ANCHOR/],
  [(r,b)=>r[2][1][0]='0x1234',/HYPER_FORK/],
  [(r,b)=>b[2].result.parentHash='0x'+sha('bad'),/HYPER_FORK/],
  [(r,b)=>b[2].result.baseFeePerGas='0x31',/HYPER_FORK/],
  [(r,b)=>b[2].result.number='0x1235',/HYPER_FORK/],
  [(r,b)=>b[2].result.hash='0x'+sha('bad'),/HYPER_FORK/],
  [(r,b)=>b[2].result.timestamp='0x3e7',/HYPER_FORK/],
  [(r,b)=>b[2].result.parentHash=b[1].result.parentHash=null,/BLOCK/]
 ]){
  const {cases,review}=example(),row=cases[0].tape[1],ref=review.cases[0].responses[1]
  change(ref.requests,row.body)
  row.requestHash=digest([row.source,ref.requests]);ref.digest=digest(row)
  a.throws(()=>match(cases,review,PIN),why)
 }
})
