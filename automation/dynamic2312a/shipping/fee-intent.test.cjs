'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {watchAmount,usable}=require('./fee-intent.cjs')
test('an empty field warms only after a primary verified interaction, without timer retries',async()=>{
 const events={},field={addEventListener:(key,f)=>{events[key]=f}}
 let now=0,active=false,allowed=false,n=0
 watchAmount(field,()=>allowed,()=>{n++;return Promise.reject(Error('BUSY'))},()=>now,()=>active)
 const tap={type:'pointerdown',isTrusted:true,isPrimary:true,button:0}
 const focus=()=>events.focus({type:'focus',isTrusted:true})
 events.pointerdown(tap)
 allowed=true
 for(const d of [{isTrusted:false},{isPrimary:false},{button:1}])events.pointerdown({...tap,...d})
 focus()
 a.equal(n,0)
 events.pointerdown(tap)
 active=true
 focus()
 now=11999
 focus()
 a.equal(n,1)
 now=12000
 allowed=false
 focus()
 a.equal(n,1)
 allowed=true
 focus()
 await Promise.resolve()
 a.equal(n,2)
})
test('prefetch vetoes mismatched, absent and unhealthy projections',()=>{
 const c={chain:99901,amm:'test'}
 const x={atomic:true,market:{address:c.amm,paused:false},chain:c.chain,orders:{all:0},
  matched:true,quality:'Within 1% at read',book:{}}
 a.equal(usable(x,c),true)
 for(const d of [{atomic:false},{chain:99801},{market:{...x.market,paused:true}},
  {market:{...x.market,address:'other'}},{matched:false},{quality:''},{book:null},
  {orders:null},{orders:{all:1}},{error:'failed'},{errors:{context:'STALE'}}])
  a.equal(usable({...x,...d},c),false)
})

test('typing a partial amount joins renewal only inside the worker window',async()=>{
 const {due}=require('./fee-intent.cjs')
 const events={},field={addEventListener:(k,f)=>{events[k]=f}}
 let now=10000,raw='0.',slot={until:11500},cooling=false
 const requests=[]
 watchAmount(field,()=>!cooling&&due(raw,slot,now,6),()=>requests.push(!!slot),()=>now,()=>true)
 const type=(trusted=true)=>events.input({type:'input',isTrusted:trusted})
 type()
 a.deepEqual(requests,[])
 now++
 type(false)
 cooling=true
 type()
 a.deepEqual(requests,[])
 cooling=false
 type()
 raw='0.002'
 type()
 a.deepEqual(requests,[true])
 now+=12000
 slot=null
 for(raw of ['abc','0.002','0.0000000','-1','1.2.','5'])type()
 a.deepEqual(requests,[true])
 raw='0.0'
 type()
 type()
 a.deepEqual(requests,[true,false])
 a.equal(due('',null,now,18),true)
 a.equal(due('0.',{until:now+1500},now,6),false)
 a.equal(due('0.',{until:now+1499},now,6),true)
 a.equal(due('1.',{until:NaN},now,6),false)
})
