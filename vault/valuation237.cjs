'use strict'
const {valid}=require('./live-model.cjs')
// Informational mark only. Never used by the proof or transaction builders.
function valuation(x,n,buy,now=Date.now()){
 if(!x?.atomic||!x.freshInfo||!valid(x.started,now)||!valid(x.stamp,now)||
    !x.freshL1||!valid(x.external?.time,now)||x.sourceGap!==false||x.market?.fee!==10n||
    typeof n!=='bigint'||n<=0n||n>=1n<<128n||!x.mark||x.mark<=0n)return null
 const gross=(n*x.mark+(buy?10n**30n-1n:0n))/10n**30n
 const fee=(gross*x.market.fee+9999n)/10000n
 if(gross<=fee)return null
 return {gross,fee,value:buy?gross+fee:gross-fee,price:x.mark,markOnly:true,executable:false,gas:null}
}
module.exports={valuation}
