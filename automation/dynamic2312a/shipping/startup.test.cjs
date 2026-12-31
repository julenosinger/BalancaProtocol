'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const {assemble,files}=require('./startup.cjs')
const {listen,warm,take}=require('./wallet-head.cjs')
const fs=require('node:fs'),path=require('node:path')
const base=path.resolve(__dirname,'../../..')
test('six original stylesheets stay in order and the fee fetch keeps its request contract',()=>{
 const map=new Map()
 const read=k=>map.get(k)??fs.readFileSync(path.join(base,k),'utf8')
 const old=read('vault/quote-start2311.js')
 const replace=(k,changes)=>{
  if(k==='vault/swap-wallet.cjs')return // injected by the disposable build
  let body=read(k)
  for(const [before,after] of changes){
   a.equal(body.split(before).length,2)
   body=body.replace(before,()=>after)
  }
  map.set(k,body)
 }
 const write=(k,v,o)=>{a.equal(o.flag,'wx');a.ok(!map.has(k));map.set(k,v)}
 assemble(read,write,replace)
 a.equal(read('display2312a.css'),files.map(read).join('\n'))
 a.equal(read('index.html').match(/rel="stylesheet"/g).length,1)
 a.equal(read('vault/quote-start2311.js').replace("priority:'high',",''),old)
 a.match(read('review.js'),/watch\?\.onUpdate\?\.\(tick\)/)
 for(const unsafe of ['@import "more.css";','@layer hidden {}','a{color:url(image.svg)}']){
  map.set(files[0],unsafe)
  a.throws(()=>assemble(read,write,replace),/CSS dependency/)
 }
})
test('toolbar and desk share one anonymous preparation across touch, keyboard and pointer',async()=>{
 for(const chain of [99801,99901]){
  let n=0
  const target=()=>({events:{},addEventListener(name,fn){a.ok(!this.events[name]);this.events[name]=fn}})
  const toolbar=target(),desk=target(),c={chain,key:String(chain),family:'Elysium',rpcURL:'fixture'}
  const r={get:()=>c,groupWallet:true,rpc:()=>true,block:async()=>({time:Date.now(),chain,n:++n})}
  listen([toolbar,desk,null,toolbar],()=>warm(r,c))
  for(const node of [toolbar,desk]){
   a.deepEqual(Object.keys(node.events),['pointerenter','focus','pointerdown'])
   for(const handler of Object.values(node.events))await handler()
  }
  a.equal(n,1)
  const load=()=>take(r,c,{},chain===99801?'wallet':'wallet-backup',new AbortController().signal)
  a.equal((await load()).n,1)
  a.equal((await load()).n,2)
 }
})
