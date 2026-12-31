'use strict'
// Negative test of the actual compiled read paths. Only local service
// bindings exist. No external fallback, wallet, positive data or signers.
const {compile}=require('./read-lanes.cjs')
const {Miniflare,Response}=require('miniflare')
const {roles}=require('../v5/quorum23.cjs')
const a=require('node:assert/strict')
async function run(){
 const workers=[],counts=[]
 let leaked=0
 const opts={compatibilityDate:'2026-07-15',compatibilityFlags:['nodejs_als'],
  outboundService:()=>{leaked++;return new Response(null,{status:403})}}
 for(const net of ['mainnet','testnet'])for(const role of roles){
  const n=counts.length,k='reader'+n,c={net,role,seen:0,bad:0}
  counts.push(c)
  const script=await compile(net,role)
  workers.push({...opts,name:k,modules:[{type:'ESModule',path:k+'.mjs',contents:script}],
   serviceBindings:{RPC_CAPACITY:async request=>{
    const m=await request.json()
    if(m.op==='start'&&m.rank===0&&m.source.endsWith('_TEST')===(net==='testnet')&&
       (!m.source.startsWith('HYPER_EVM')||m.units===m.weight))c.seen++
    else c.bad++
    return Response.json({why:'OPEN',wait:10000})
   }}})
  workers.push({...opts,name:'bridge'+n,modules:[{type:'ESModule',path:'bridge'+n+'.mjs',
   contents:"export default {async fetch(req,env){try{await env.READ.observe();return new Response('unexpected')}catch{return new Response('denied')}}}"}],
   serviceBindings:{READ:{name:k,entrypoint:'Observation2312A'}}})
 }
 const mf=new Miniflare({host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,workers})
 try{
  const result=await Promise.all(counts.map(async(_,i)=>{
   const bridge=await mf.getWorker('bridge'+i)
   return (await bridge.fetch('https://isolated.invalid/')).text()
  }))
  a.deepEqual(result,Array(8).fill('denied'))
  a.equal(leaked,0)
  for(const c of counts){
   console.log('DENY_ONLY',c.net,c.role,'R0='+c.seen,'INVALID='+c.bad)
   a.ok(c.seen>0&&c.bad===0)
  }
  console.log('NEGATIVE_READS=8 REAL_PRIVATE=0 CERTIFIED=0')
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e.name);process.exitCode=1})
