'use strict'
// Read-only diagnostic, independent of the four-case acceptance test.
// Never invoke a wallet prompt. Compute on the same book values as the UI.
const fs=require('node:fs')
const source=fs.readFileSync('automation/test/generated-installed.cjs','utf8')
function unique(x){if(source.split(x).length!==2)throw Error('HARNESS');return source.indexOf(x)}
const reserve=fs.readFileSync('automation/test/reserve2312a.cjs','utf8')
const pair=reserve.slice(reserve.indexOf('const urls='),reserve.indexOf('async function inspect'))
const prefix=source.slice(0,unique("  reason='QUOTE'")).replace('if(entry)observe(entry,r.status(),r.headers(),await r.json().catch(()=>null))',
 'if(entry){const b=await r.json().catch(()=>null);observe(entry,r.status(),r.headers(),b);if(entry.valid)frames.set(entry,b.frame)}')
fs.writeFileSync('automation/test/generated-sale.cjs',prefix+'\n'+observeSale.toString().split('/* begin */')[1].split('/* end */')[0]+
 '\n}finally{await page.close()}\n}\nconst prices=require("../live239/execution-price.cjs"),E=require("ethers"),assert=a,frames=new Map()\n'+pair+
 '\n'+eligibility.toString()+'\n;('+sweep.toString()+')().catch(()=>{console.log("SALE_STOP");process.exitCode=1})\n',{flag:'wx'})
async function observeSale(){
 /* begin */
 await page.fill('#deskAmount',amount)
 await page.locator('#deskAmount').blur()
 const end=Date.now()+52000,order=E.parseEther(amount)
 const seen=new Set(),rows=[]
 while(Date.now()<end&&fees.length<=6&&!row.safetyStop){
  await delay(250)
  const d=await page.evaluate(()=>{
   const by=id=>document.getElementById(id),out=by('deskReceive'),col=by('deskCosts').querySelectorAll('dd')
   const get=x=>x?.match(/^(?:V5 · )?(\d+(?:\.\d{1,18})?) USDC$/)?.[1]
   return {book:get(col[7]?.textContent),pool:get(out.title),limits:/Review market limits|Confira os limites/.test(by('liveQuoteStatus').textContent),
    enabled:!by('deskReview').disabled,ready:by('liveQuoteStatus').dataset.quote==='Ready',calls:window.calls.length}
  })
  a(!d.calls&&!errors&&!blocked)
  if(!d.book||!d.pool)continue
  const book=E.parseUnits(d.book,6),pool=E.parseUnits(d.pool,6)
  for(const [f,frame] of [...frames].reverse()){
   if(!fees.includes(f)||Date.now()+500>=f.until||seen.has(f)||frame.until<=Date.now()+500)continue
   const size=order-BigInt(f.executor[0]),min=(book*9950n+9999n)/10000n
   const q=prices.quote(frame,false,size)
   if(q.value!==pool)continue
   const state=frame.state
   const skew=(BigInt(state.economicExposure)+size-BigInt(state.target))*50n/BigInt(state.maxSize)
   const short=pool<min
   const r={width,height:frame.height,withinCap:size<=BigInt(state.maxSize),cashCovered:pool+q.fee<=BigInt(state.usdc),
    skewBps:Number(skew>100n?100n:skew>0n?skew:0n),edgeBps:Number(q.edge),bookMicro:String(book),poolMicro:String(pool),
    minimumMicro:String(min),gapBps:Number((book-pool)*10000n/book),belowMinimum:short,
    statusLimit:d.limits,enabled:d.enabled,ready:d.ready,category:'OTHER'}
   // Even an unconstraining fee bound cannot make a short payout admissible.
   if(short){
    try{prices.protect(q,{value:book,minimum:min,maximum:size,maxPoolFee:q.maxPoolFee},false)}
    catch(e){if(e.message==='V5_BOOK_LIMIT')r.category=e.message}
   }
   console.log('SALE_GATE',JSON.stringify(r))
   a(!short||!d.enabled)
   seen.add(f);rows.push(r);break
  }
  if(rows.length>=2||rows.some(x=>x.enabled))break
 }
 const result={width,verified,errors,blocked,reads:fees.length,valid:fees.filter(x=>x.valid).length,matched:rows.length,enabled:rows.some(x=>x.ready&&x.enabled),calls:await page.evaluate(()=>window.calls.length)}
 console.log('SALE_SUMMARY',JSON.stringify(result))
 a(result.verified===1&&result.errors+result.blocked+result.calls===0)
 return result
 /* end */
}
async function eligibility(){
 const [x,y]=await both('eth_getBlockByNumber',['latest',false])
 const h=E.toQuantity(Math.min(Number(x.number),Number(y.number)))
 a(BigInt(await pair('eth_chainId',[]))===99901n)
 const [u,v]=await both('eth_getBlockByNumber',[h,false])
 a(u.hash===v.hash&&u.number===h&&v.number===h&&u.timestamp===v.timestamp&&Math.abs(Date.now()-Number(u.timestamp)*1000)<15000)
 a(E.keccak256(await pair('eth_getCode',[c.router,h]))===c.codeHash)
 a(E.keccak256(await pair('eth_getCode',[c.amm,h]))===c.expected.amm)
 const data='0x70a08231'+E.zeroPadValue(owner,32).slice(2)
 const token=await pair('eth_call',[{to:c.tokens[0],data},h])
 a(E.dataLength(token)===32)
 const [m,n]=await both('eth_getBlockByNumber',[h,false])
 a(u.hash===m.hash&&m.hash===n.hash)
 const ok=BigInt(token)>=E.parseEther('0.001')
 console.log('SALE_CHECK',JSON.stringify({height:Number(h),providers:2,canCoverInput:ok}))
 return ok
}
async function sweep(){
 mkdirSync('observed',{recursive:true})
 const credit=await eligibility().catch(()=>{console.log('SALE_CHECK_UNAVAILABLE');return null})
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  const results=[]
  for(const width of [390,1440]){
   if(!Number.isFinite(notBefore))throw Error()
   await delay(Math.max(15000,notBefore-Date.now()))
   results.push(await probe(browser,false,width,'0.001',0))
  }
  a(credit&&results.every(x=>x.enabled))
 }finally{await browser.close()}
}