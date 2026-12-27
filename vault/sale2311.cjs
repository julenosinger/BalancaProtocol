'use strict'
const E=require('ethers')
const {quote}=require('../automation/live239/execution-price.cjs')
function indicative(input,a,now){
 if(!a||!Number.isSafeInteger(now)||!Number.isSafeInteger(a.until)||a.until<=now+500||
    a.until>a.frame.until||typeof input!=='string'||!/^\d+(?:\.\d{1,18})?$/.test(input)||input.length>70)return null
 const fee=BigInt(a.executorFees[0]),size=E.parseUnits(input,18)-fee
 if(fee<=0n||fee>800000000000000n||size<=0n||size>BigInt(a.frame.state.maxSize))return null
 const pool=quote(a.frame,false,size,now)
 if(pool.value<=0n||pool.fee<=0n)return null
 // Deliberately exclude order, minimum, proof and signature fields.
 return {value:pool.value,fee,until:a.until}
}
module.exports={indicative}