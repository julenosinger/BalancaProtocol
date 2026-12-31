'use strict'
// Display only. A depth observation is never evidence for calldata or signing.
// The exchange size tick constrains a hedge order, not fractional AMM inventory.
const {valid}=require('./live-model.cjs')
function issue(x,n,buy,now=Date.now()){
 if(!x?.freshInfo||!valid(x.started,now)||!valid(x.stamp,now))
  return x?.errors?.context||x?.error?'Price source unavailable · retrying':'Price snapshot expired · refreshing'
 const b=x.book
 if(!b||!valid(b.time,now))return x.errors?.book?'Order book unavailable · retrying':'Order book expired · refreshing'
 const side=buy?'ask':'bid',size=buy?b.askSize:b.bidSize
 if(!size)return 'No HYPE '+side+'s on this network'
 if(n>size)return 'Visible '+side+' depth is below this size'
 return 'Value below USDC precision after fees'
}
function stale(x,now=Date.now()){
 return !x?.freshInfo||!valid(x.started,now)||!valid(x.stamp,now)||!valid(x.book?.time,now)
}
// A slower replica may respond with a previous sample. Only carry a newer,
// validated book within the same release. Never re-date it or mix account data.
function retain(prior,next,now){
 const t=prior?.tape,u=next?.tape
 if(!prior?.planHash||prior.planHash!==next.planHash||prior.chain!==next.chain||
    !u||!t?.book||t.errors?.book||!valid(t.started,now)||!valid(t.book.time,now)||
    u.errors?.book||!u.book?.bids?.length||!u.book?.asks?.length||!t.book.bids?.length||!t.book.asks?.length||u.book.time>=t.book.time)return next
 return {...next,tape:{...u,book:t.book}}
}
function cadence(raw,now,failures){
 if(failures){
  // A poll suppressed by a Retry-After is not another provider failure.
  // Schedule the first usable attempt instead of hitting the local gate
  // at 1.2s and then waiting for the entire next exponential interval.
  const cooling=require('./market234.cjs').cooldown(raw?.network)
  const pause=Math.min(60000,1200*2**Math.min(6,failures-1))+Math.floor(Math.random()*250)
  return Math.min(2147483647,Math.max(pause,cooling?cooling+25:0))
 }
 if(!raw?.planHash)return 8000
 const t=raw.tape
 const oldest=Math.min(t?.started??0,t?.context?.received??0,t?.book?.time??0)
 // 15s TTL. Start the next read with at least 5s left for transport.
 return Math.min(8000,Math.max(2500,oldest+10000-now))
}
module.exports={issue,stale,retain,cadence}
