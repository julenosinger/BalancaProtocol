'use strict'
// Explain the first failing V5 preconditions without asking a signer to produce
// proofs. Only final simulation of the exact signed order can make it executable.
const abs=n=>n<0n?-n:n
function constraints(s,buy,n,x){
 const reasons=[]
 if(s.paused)reasons.push('Market paused')
 if(n<=0n||n>s.maxSize)reasons.push('Outside swap size')
 if(!s.arb||+s.arb.id!==s.c.chain||+s.arb.height!==s.b.height)reasons.push('ArbSys anchor unconfirmed')
 if(buy?s.base.available<n:s.quote.available===0n)reasons.push(buy?'Insufficient WHYPE reserve':'Insufficient USDC reserve')
 const inventory=s.economicExposure+(buy?-n:n)
 if(inventory<s.minInventory||inventory>s.maxInventory||abs(inventory-s.target)>s.maxSkew)reasons.push('Inventory limit')
 if(s.pending!==0n||BigInt(s.active)!==0n)reasons.push('Pending mandate order')
 if(x?.chain===s.c.chain&&x.market?.address===s.a.address){
  if(x.freshInfo&&x.mark&&x.oracle&&abs(x.mark-x.oracle)*100n>x.oracle)reasons.push('Mark / oracle gap above 1%')
  if(x.matched&&x.position!=null&&x.free!=null){
   const before=s.economicExposure+x.position,after=inventory+x.position
   if(x.free<s.minMargin&&(before*after<0n||abs(after)>=abs(before)))reasons.push('Insufficient margin for increased exposure')
  }
 }
 return reasons
}
// Analytical signal only. No testnet valuation and no path to the signing feed.
function stress(c,reference,mark,net,now=Date.now()){
 if(c!==99901||reference?.chain!==c||!Number.isSafeInteger(reference.at)||reference.at>now||
    now-reference.at>=120000||!Number.isSafeInteger(reference.microUsd)||reference.microUsd<=0||
    !Number.isSafeInteger(reference.changeBps)||abs(reference.changeBps)>1000000)return null
 const px=BigInt(reference.microUsd)*10n**12n
 const diff=mark==null?null:abs(mark-px)*100n>px
 const shock=[500,1000,2000].find(n=>n>=abs(reference.changeBps))||abs(reference.changeBps)
 return {px,diff,shock,loss:net==null?null:abs(net)*px*BigInt(shock)/10n**34n}
}
module.exports={constraints,stress}
