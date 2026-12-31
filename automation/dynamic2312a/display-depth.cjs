'use strict'
// This module has no provider or wallet access. No amount or eligibility is
// returned to the quote, review or settlement paths. Size is WHYPE, not USDC.
const {indicative}=require('../../vault/live-model.cjs')
function reference(x,size,buy,now=Date.now()){
 const absent=reason=>({reason,until:0,executable:false})
 if(!x||!['mainnet','testnet'].includes(x.key)||x.chain!==(x.key==='mainnet'?99901:99801)||
  x.index!==(x.key==='mainnet'?159:135)||x.maySign!==false||x.readOnly!==true||typeof buy!=='boolean'||
  typeof size!=='bigint'||size<=0n||size>=(1n<<128n)||!Number.isSafeInteger(now))return absent('SCOPE')
 if(x.errors?.context||x.errors?.book||!x.freshInfo||!x.book)return absent('SOURCE')
 const times=[x.started,x.stamp,x.book.time]
 if(!times.every(t=>Number.isSafeInteger(t)&&t<=now&&now-t<15000))return absent('STALE')
 if(!(x.mark>0n&&x.oracle>0n)||x.sourceGap===true||
   (x.mark>x.oracle?x.mark-x.oracle:x.oracle-x.mark)*100n>x.oracle)return absent('DIVERGENCE')
 const {asks,bids}=x.book
 if(![asks,bids].every(side=>Array.isArray(side)&&side.length<=20))return absent('BOOK')
 if(!asks.length||!bids.length)return absent('INCOMPLETE_BOOK')
 if(bids[0].price>=asks[0].price)return absent('BOOK')
 for(const [i,side] of [asks,bids].entries())for(const [j,v] of side.entries()){
  if(typeof v?.price!=='bigint'||typeof v.size!=='bigint'||v.price<=0n||v.size<=0n||
   (j&&(v.price-side[j-1].price)*(i?-1n:1n)<=0n))return absent('BOOK')
 }
 let left=size,total=0n
 for(const row of buy?asks:bids){
  const take=left<row.size?left:row.size
  total+=take*row.price
  left-=take
  if(!left)break
 }
 if(left)return absent('INSUFFICIENT_DEPTH')
 const price=(total+(buy?size-1n:0n))/size
 const view=indicative(x,size,buy,now)
 if(!view||view.price!==price||view.executable!==false)return absent('PRECISION')
 return {reason:'OK',price,until:Math.min(...times)+15000,executable:false}
}
module.exports={reference}
