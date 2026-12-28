'use strict'
// Exercise the unchanged 239 statusAt reads and the separate historical nonce
// used by discover(). No local journal, signatures, provider extension or POST relay.
const fs=require('node:fs'),{chromium}=require('playwright')
const E=require('../../vault/node_modules/ethers'),{buildSync}=require('../../vault/node_modules/esbuild')
const c=require('../live239/release.json')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const bundle=buildSync({stdin:{contents:"window.legacy=require('./vault/intent239-ui.cjs');window.E=require('./vault/node_modules/ethers');window.iface=require('./vault/intent239.cjs').iface",resolveDir:process.cwd()},write:false,bundle:true,platform:'browser',target:'es2022'})
const rows=[],raw=[]
async function run(){
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
 const page=await browser.newPage()
 await page.route('https://prommx-2311c-preview.julenosinger.workers.dev/',r=>r.fulfill({body:'<!doctype html>',contentType:'text/html'}))
 await page.goto('https://prommx-2311c-preview.julenosinger.workers.dev/')
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 page.on('response',async r=>{
  if(r.request().method()!=='POST')return
  const request=r.request().postDataJSON()
  const row={url:r.url(),status:r.status(),request}
  raw.push(row)
  row.body=await r.text().catch(()=>null)
  try{
   const errors=[].concat(JSON.parse(row.body)).filter(x=>x?.error)
   if(errors.length)console.log('RAW',r.url(),r.status(),[].concat(request).length,JSON.stringify(errors).slice(0,350))
  }catch{}
 })
 for(const url of [...c.rpc,'https://elysium.drpc.org']){
  for(const [kind,n] of [['recentSell',url===c.rpc[0]?16:1],['recentBuy',1],['history',url===c.rpc[0]?16:1]]){
   const row=await page.evaluate(async({url,c,owner,kind,n})=>{
    const req=new E.FetchRequest(url);req.timeout=5500
    const p=new E.JsonRpcProvider(req,c.chain,{cacheTimeout:-1,batchMaxCount:n})
    const row={url,kind,n,version:E.version}
    try{
     if(kind==='history'){
      const ref=await p.getBlock('finalized');row.block=ref.number
      row.nonce=String(await new E.Contract(c.router,iface,p).nonces(owner,{blockTag:ref.number}))
      row.canonical=ref.hash===(await p.getBlock(ref.number)).hash
     }else{
      const s=await legacy.statusAt(p,c,owner,kind==='recentBuy')
      Object.assign(row,{block:s.block,nonce:String(s.nonce),gas:String(s.gas),balance:String(s.balance),allowance:String(s.allowance)})
     }
    }catch(e){Object.assign(row,{code:e.code,message:e.shortMessage||e.message.slice(0,180),error:e.info?.error?.message,data:e.data,action:e.action})}
    finally{p.destroy()}
    return row
   },{url,c,owner,kind,n})
   console.log('REPLAY',JSON.stringify(row));rows.push(row)
   await page.waitForTimeout(900)
  }
 }
 }finally{await browser.close()}
 if(!rows.some(x=>x.nonce))throw Error('No confirmed nonce')
 console.log('ETHERS',E.version,'total',rows.length,'valid',rows.filter(x=>x.nonce).length)
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.writeFileSync('rpc-replay.json',JSON.stringify({rows,raw},null,2)))
