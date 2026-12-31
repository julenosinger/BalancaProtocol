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
     responses.push({capture:sha('event-'+i+'-'+j),digest:digest(row),sent:1000500,received:1000900})
   }
   add(main?'PUBLICNODE':'KINETIQ_TEST',[],{control:i})
   if(i===1||i===2)add('DRPC',[],{control:i})
   if(i!==1&&i!==2&&i!==5){
    add('HYPER_EVM'+suffix,[],{control:i})
    const universe=Array.from({length:index+1},(_,j)=>({name:j===index?'HYPE':'other',szDecimals:2}))
    add('HYPER_INFO'+suffix,{type:'metaAndAssetCtxs'},[{universe},universe.map(()=>({markPx:'30',oraclePx:'30'}))])
    if(i===0||i===3)add('HYPER_INFO'+suffix,{type:'l2Book',coin:'HYPE'},
      {coin:'HYPE',time:1000000,levels:[[{px:'30'}],[{px:'31'}]]})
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
   for(const mutate of [c=>c.deadlineMs++,c=>c.expect.fields.reverse(),c=>c.tape[0].ordinal++,c=>c.tape[0].body.control++]){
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
})
