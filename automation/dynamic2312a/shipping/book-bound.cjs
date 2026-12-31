'use strict'
// Read-only display and release cross-check. Mirror the owner's rounding
// in intent239-ui. Always intersect with the actual price model's limits.
function bounds(q,size,buy){
 if(typeof buy!=='boolean'||typeof size!=='bigint'||size<=0n||
    typeof q?.value!=='bigint'||q.value<=0n||typeof q.fee!=='bigint'||q.fee<=0n)throw Error('NO_DEPTH')
 return {value:q.value,minimum:buy?size:(q.value*9950n+9999n)/10000n,
   maximum:buy?q.value*10050n/10000n:size,maxPoolFee:(q.fee*10050n+9999n)/10000n}
}
function gap(pool,book){
 return {shortfallUSDC:String(pool.value<book.minimum?book.minimum-pool.value:0n),
   excessPoolFeeUSDC:String(pool.fee>book.maxPoolFee?pool.fee-book.maxPoolFee:0n)}
}
module.exports={bounds,gap}
