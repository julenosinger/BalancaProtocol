'use strict'
// Each stream is serial. Keep a spare start and a spare in-flight slot
// under the unchanged eight-start/two-slot ReadBudget. Charge slow IO
// toward spacing and wait only for the oldest debit to leave its window.
// The shared meter still decides every individual start.
function pacing(times,now){
 if(!Array.isArray(times)||!times.every((x,i)=>Number.isSafeInteger(x)&&x<=now&&(!i||times[i-1]<=x)))throw Error('CLOCK')
 const n=times.length
 return Math.max(0,n?times[n-1]+75-now:0,n>=7?times[n-7]+1015-now:0)
}
module.exports={pacing}
