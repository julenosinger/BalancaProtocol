'use strict'
const fs=require('node:fs'),strict=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const c=require('./release.json'),p=require('./acceptance.json')
const {confirmFunding,head,pinCode,balances,book}=require('./network.cjs')
const root='https://prommx-239-funding.julenosinger.workers.dev'
const rows=require('./funding-record.json')
const out=(tag,x)=>console.log('RESULT',tag,JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
async function main(){
 const ask=path=>fetch(root+path,{redirect:'error',signal:AbortSignal.timeout(29000)})
 const [page,rec,fin,state]=await Promise.all(['/','/receipts.json','/finality.json','/settlements.json'].map(ask))
 strict.equal(page.status,200)
 const html=await page.text()
 strict(!html.includes('<script')&&!html.includes('eth_send')&&rows.every(x=>html.includes(x.hash)))
 strict.equal(rec.status,200)
 const got=await rec.json()
 strict.deepEqual(got,rows)
 out('DELIVERED',got.map(x=>[x.nonce,x.hash]))
 if(state.ok)out('ACCEPTANCE',await state.json())
 const f=await fin.json()
 out('EDGE',f)
 const providers=[...c.rpc,'https://elysium.drpc.org'].map(url=>new E.JsonRpcProvider(url,99901,{cacheTimeout:-1,staticNetwork:true,batchMaxCount:1}))
 try{
  const results=await Promise.all(providers.map(async(r,j)=>{
   const url=r._getConnection().url,at=Date.now()
   try{
    const chain=await r.send('eth_chainId',[])
    strict.equal(+chain,99901)
    const final=await r.getBlock('finalized')
    const x=await r.getTransactionReceipt(rows[3].hash)
    strict(x?.status===1&&x.blockHash===rows[3].blockHash)
    const b=await r.getBlock(rows[3].block)
    strict(b.hash===x.blockHash&&b.transactions[x.index]===x.hash)
    const h=await r.getBlockNumber()
    out('HEAD',{url,at:h,final:final.number,included:b.number,ms:Date.now()-at})
    try{
     const token=new E.Contract(c.tokens[1],['function balanceOf(address) view returns(uint256)'],r)
     const amt=await token.balanceOf(p.addresses[2],{blockTag:b.number})
     strict.equal(amt,240000n)
     out('ARCHIVE',{url,amt,at:b.number})
    }catch(e){out('ARCHIVE_UNAVAILABLE',{url,error:e.shortMessage||e.message.slice(0,110)})}
    return final.number
   }catch(e){out('RPC_ERROR',{url,error:e.shortMessage||e.message.slice(0,125),body:e.info?.responseBody?.slice?.(0,110)});return null}
  }))
  const main=providers.slice(0,2)
  const b=await head(main)
  await pinCode(main,b)
  for(const a of p.addresses)out('ACCOUNT',{a,...await balances(main,a,b)})
  if(results[0]>=rows[3].block&&results[1]>=rows[3].block)
   out('VERIFIED',await confirmFunding(main,rows.map(x=>x.hash)))
  else out('WAITING_FINALITY',{target:rows[3].block,results})
 }finally{providers.forEach(p=>p.destroy())}
}
main().catch(e=>{console.log('RESULT ERROR',e.shortMessage||e.message.slice(0,190));process.exitCode=1})
