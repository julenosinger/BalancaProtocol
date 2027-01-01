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
async function run(){
 a.equal(BigInt(await rpc('eth_chainId',[])),999n)
 const header=t=>rpc('eth_getBlockByNumber',[t,false])
 const target='0x34ea562',pin='0xedce488bc2c58251daea63d8eb306ff97df81e3a84154ec53cc5f9a9395d8b5c'
 const direct=async (step,t)=>{
  const b=await header(t)
  if(t===target)a.equal(b.hash,pin)
  const samples=await Promise.all([0x807,0x806,0x80e].map(n=>read(n,b.number)))
  const height=await rpc('eth_call',[{to:'0x'+'809'.padStart(40,'0'),data:'0x'},b.number])
  const c=await header(b.number)
  a.equal(b.hash,c.hash)
  console.log('REPEAT',JSON.stringify({step,tag:b.number,hash:b.hash,ts:Number(b.timestamp),time:Date.now(),samples,height:Number(BigInt(height))}))
 }
 const f=await header('finalized')
 a.ok(BigInt(f.number)>BigInt(target))
 await direct('prior',target)
 await direct('final',f.number)
 await pause(2200)
 await direct('again',target)
 await direct('head','latest')
}
run().catch(e=>{console.log('UNAVAILABLE',e.name);process.exitCode=1})
