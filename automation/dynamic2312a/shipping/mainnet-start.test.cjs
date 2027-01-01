'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const {walletPart,baseRoom,warmStart}=require('./mainnet-start.cjs')
test('wallet percentages cap net size, preserve precision and never spend above a selected gross amount',()=>{
 const fee=101n,room=5000000000000000n,p=67000000n
 const part=(n,buy=false,rate=100)=>walletPart(buy,n,rate,fee,room,p,10n)
 for(const n of [0n,fee-1n,fee])a.equal(part(n),0n)
 for(const n of [1n,room-1n,room,room+1n])a.equal(part(n+fee),fee+(n>room?room:n))
 a.equal(part(4n*room,false,25),room)
 a.equal(part(2n*fee,true,50),0n)
 a.equal(part(fee+2n,true),0n)
 a.equal(part(fee+3n,true),fee+3n)
 for(const edge of [room-1n,room,room+1n,room*8n]){
  const max=walletPart(true,10n**17n,100,fee,edge,p,10n)
  const size=n=>(n-fee)*10000n/10010n*10n**18n/p
  a.ok(size(max)<=edge&&size(max+1n)>edge)
 }
})
test('Mainnet lot indication requires matched observations and treats reduction as directional',()=>{
 const t=100000000,unit=10n**15n,price=67000000n
 const s={firstAt:0n,pending:0n,active:0n,riskConfigured:true,maxResidual:5n*unit,maxSkew:30n*unit,
  maxPosition:55n*unit,minInventory:0n,maxInventory:80n*unit,maxGrossExposure:100n*unit,
  volumeDay:1n,dailyVolumeLimit:19n*unit,dailyVolume:0n}
 const m={paused:false,stamp:t,cap:12n*unit,target:40n*unit,address:'pool',state:s,fee:10n,minimum:5n,
  base:{reserves:40n*unit,available:35n*unit},quote:{available:3000000n}}
 const slot={until:t+10000,policy:'2312A',frame:{until:t+10000,market:m.address,chain:99901,
  state:{maxSize:m.cap,target:m.target,economicExposure:m.base.reserves,whype:m.base.available,usdc:m.quote.available},
  feed:{depth:11n*unit}}}
 const x={chain:99901,atomic:true,matched:true,free:8n,market:m,freshInfo:true,stamp:t,started:t,external:{time:t},accountTime:t,
  sourceGap:false,position:-38n*unit,book:{time:t,bidSize:10n*unit,askSize:8n*unit}}
 const check=(buy,when=t)=>baseRoom(x,buy,slot,when,price)
 a.equal(check(true),7n*unit)
 a.equal(check(false),3n*unit)
 x.free=0n
 a.equal(check(true),2n*unit)
 a.equal(check(false),0n)
 x.position=-42n*unit
 a.equal(check(true),0n)
 a.equal(check(false),2n*unit)
 s.dailyVolume=18n*unit
 a.equal(check(false),unit)
 a.equal(check(false,t+9600),0n)
 s.pending=1n
 a.equal(check(false),0n)
 s.pending=0n
 x.matched=false
 a.equal(check(false),0n)
})
test('single bounded startup joins the anonymous read and respects the edge even on wallet activation',async()=>{
 let t=0,job,slot,delay=0,active=true,empty=true
 const calls=[]
 const start=warmStart({active:()=>active,visible:()=>true,idle:()=>empty,blocked:()=>false,slot:()=>slot,delay:()=>delay-t,
  read:async force=>{calls.push([t,force]);if(!t){delay=3300;throw Error('409')}slot={until:t+8000}},
  now:()=>t,timer:(fn,wait)=>job=()=>{t+=wait;fn()},cancel:()=>job=undefined})
 const tick=()=>new Promise(done=>setImmediate(done))
 start.start();start.start();await tick()
 a.deepEqual(calls,[[0,false]])
 start.start(true);job();await tick()
 a.deepEqual(calls[1],[3301,false])
 start.start(true);job();await tick()
 a.deepEqual(calls[2],[9803,true])
 a.equal(job,undefined)
 empty=false;start.start();active=false;start.start(true)
 a.equal(calls.length,3)
})
