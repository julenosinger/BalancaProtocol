'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {monitor}=require('./modal.cjs')
const drain=async()=>{for(let i=0;i<6;i++)await Promise.resolve()}

test('the dialog observes a new cooldown before dispatch, even between browser ticks',async()=>{
 let now=1000,hold=0,calls=0
 const ui=monitor({until:2100,deadline:20000,valid:()=>true,clock:()=>now,cooldown:()=>hold,
  read:async()=>{calls++;return {same:false,until:now+6000}}})
 a.equal(ui.tick().blocked,true)
 hold=3000
 await drain()
 a.equal(calls,0)
 a.match(ui.tick().clock,/3s$/)
 now+=2999
 hold=0
 a.match(ui.tick().clock,/1s$/)
 a.equal(calls,0)
 now++
 a.equal(ui.tick().blocked,true)
 await drain()
 a.equal(calls,1)
 a.equal(ui.tick().changed,true)
})
test('an impossible or invalid wait ends the review without a frozen counter or a request',async()=>{
 for(const ms of [Infinity,NaN,24000,8600]){
  let calls=0
  const ui=monitor({until:1100,deadline:10000,valid:()=>true,clock:()=>0,pt:true,cooldown:()=>ms,
   read:async()=>{calls++}})
  a.match(ui.tick().end,/nova revisão/)
  await drain()
  a.equal(calls,0)
 }
})
test('an outstanding read has a running clock and cannot revive a dismissed review',async()=>{
 let now=100,calls=0,finish,valid=true
 const ui=monitor({until:500,deadline:60000,valid:()=>valid,clock:()=>now,cooldown:()=>0,
  read:()=>{calls++;return new Promise(resolve=>{finish=resolve})}})
 ui.tick()
 await drain()
 now+=11000
 a.match(ui.tick().clock,/11s$/)
 a.equal(calls,1)
 valid=false
 a.ok(ui.tick().end)
 valid=true
 finish({until:now+10000,same:true})
 await drain()
 a.ok(ui.tick().end)
 a.equal(calls,1)
})
test('a hidden tab neither opens a review nor initiates a background request',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'document')
 try{
  const doc={hidden:true}
  Object.defineProperty(globalThis,'document',{value:doc,configurable:true})
  let now=100,calls=0
  const ui=monitor({until:8000,deadline:25000,valid:()=>true,clock:()=>now,cooldown:()=>0,
   read:async()=>{calls++;return {same:true,until:now+5000}}})
  a.equal(ui.tick().clock,'Paused')
  now=8001
  a.equal(ui.tick().blocked,true)
  await drain()
  a.equal(calls,0)
  doc.hidden=false
  ui.tick()
  await drain()
  a.equal(calls,1)
  a.equal(ui.tick().ready,true)
 }finally{
  if(old)Object.defineProperty(globalThis,'document',old)
  else delete globalThis.document
 }
})

test('only a fresh, valid one-sided book is labelled as missing offers',()=>{
 const {gap}=require('./liquidity.cjs')
 const now=12345000
 const x={chain:99801,freshInfo:true,started:now,stamp:now,book:{time:now,bids:[{price:2n,size:1n}],asks:[]}}
 a.equal(gap(x,now,true),'Sem ofertas de venda')
 a.equal(gap({...x,errors:{external:'TIMEOUT'}},now,true),'Fonte de mercado indisponível')
 a.equal(gap(x,now+15000,true),'Profundidade vencida')
 for(const bids of [[null],[{}],[{price:1n,size:0n}],[{price:-1n}],[{price:2n},{price:3n}],new Array(1)]){
  a.equal(gap({...x,book:{...x.book,bids}},now,true),'Dados de mercado inválidos')
 }
})

test('the open dialog paints a completed renewal before the next periodic tick',async()=>{
 for(const mode of ['success','changed','cooldown','cancel','stop','hidden','invalid']){
  let finish,ok=true,reads=0,painted=[]
  const ui=monitor({until:1200,deadline:15000,valid:()=>ok,clock:()=>1000,cooldown:()=>0,jitter:()=>0,
   read:()=>new Promise(resolve=>{reads++;finish=resolve})})
  ui.onUpdate(()=>painted.push(ui.tick()))
  a.equal(ui.tick().blocked,true)
  await drain()
  if(mode==='cancel')ui.cancel()
  if(mode==='stop')ui.stop()
  if(mode==='invalid')ok=false
  const saved=globalThis.document
  try{
   if(mode==='hidden')globalThis.document={hidden:true}
   finish(mode==='cooldown'?Promise.reject(Object.assign(Error('QUOTE_THROTTLED'),{retryMs:3500})):
     {until:7000,same:mode!=='changed'})
   await drain();await drain()
   a.equal(reads,1)
   if(mode==='cooldown')a.match(painted[0].clock,/4s$/)
   else if(['success','changed'].includes(mode)){
    a.equal(painted.length,1)
    a.equal(painted[0].ready,true)
    a.equal(painted[0].changed,mode==='changed')
   }else a.equal(painted.length,0)
  }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved}
 }
})
