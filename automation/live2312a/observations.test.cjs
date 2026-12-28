'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const {collection,prepare}=require('./observations.cjs')
const opts=type=>({method:'POST',body:JSON.stringify({type,user:'do-not-log'})})
test('proof observation joins the original collector in a temporary source tree only',()=>{
 const read=f=>fs.readFileSync(require.resolve(f),'utf8')
 const chain=read('../chain.cjs'),state=read('../v5/state23.cjs')
 const patched=prepare(chain,state)
 a.throws(()=>prepare(patched.chain,state),/SOURCE_DRIFT/)
 a.throws(()=>prepare(chain,patched.state),/SOURCE_DRIFT/)
 for(const src of Object.values(patched))new vm.Script('(function(){'+src+'})')
 a.match(patched.state,/sourceIssue\(t,spec,p.roles.account\)/)
 a.match(patched.state,/L.observe\(p.network,inputs.request/)
 a.match(patched.chain,/telemetry.measured\(wrap\(/)
})
test('rate hint on public data leaves independent L1 reads available and cannot leak the URL or account',async()=>{
 let at=1000,count=0
 const records=[]
 const r={ok:false,status:429,headers:{get:()=> '5'}}
 const c=collection('reporter',async()=>{count++;return r},e=>records.push(e),()=>at)
 a.equal(await c.request('do-not-log',opts('openOrders')),r)
 await a.rejects(c.request('do-not-log',opts('candleSnapshot')),e=>e.status===429&&e.retryMs===5000)
 a.equal(count,1)
 const result={id:7,result:'do-not-log'}
 a.equal(await c.rpc(async()=>result)('do-not-log',{method:'eth_call',params:['do-not-log']}),result)
 a(!JSON.stringify(records).includes('do-not-log'))
 a.deepEqual(records.map(r=>r.result),['http','cooldown','ok'])
 at+=5000
 a.equal(await c.request('do-not-log',opts('metaAndAssetCtxs')),r)
 a.equal(count,2)
})
test('read admission caps active work, preserves transport errors and never accepts sends',async()=>{
 let inFlight=0,peak=0
 const records=[]
 const c=collection('do-not-log',async()=>{
   peak=Math.max(peak,++inFlight)
   await new Promise(r=>setImmediate(r))
   inFlight--
   return {ok:true,status:200}
 },x=>records.push(x))
 await Promise.all(['metaAndAssetCtxs','l2Book','openOrders','clearinghouseState','candleSnapshot'].map(k=>c.request('url',opts(k))))
 a.equal(peak,2)
 a.throws(()=>c.request('url',opts('placeOrder')),/READ_ONLY/)
 a.throws(()=>c.rpc(()=>a.fail())('url',[{method:'eth_call'},{method:'eth_sendRawTransaction'}]),/READ_ONLY/)
 const e=Object.assign(Error('do-not-log'),{status:429,retryAfter:'6'})
 await a.rejects(c.rpc(async()=>{throw e})('url',{method:'eth_getBlockByNumber'}),err=>e===err)
 a.equal(records.at(-1).http,429)
 a.equal(records.at(-1).wait,6000)
 a(!JSON.stringify(records).includes('do-not-log'))
})
test('batch JSON error stays an error, increments source cooldown, zero retries',async()=>{
 let n=0
 const records=[]
 const c=collection('verifier',null,e=>records.push(e),()=>10)
 const batch=[{result:'0x1'},{error:{code:-32017,message:'do-not-log'}}]
 const send=c.rpc(async()=>{n++;return batch})
 a.equal(await send('url',[{method:'eth_chainId'},{method:'eth_call'}]),batch)
 a.equal(records[0].code,-32017)
 await a.rejects(send('url',{method:'eth_getCode'}),/RPC_THROTTLED/)
 a.equal(n,1)
 a(!JSON.stringify(records).includes('do-not-log'))
})
