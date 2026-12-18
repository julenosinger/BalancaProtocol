// Descriptive only. A Gateway domain is not evidence that a transfer is implemented.
const CapitalRouting=Object.freeze({
 routes:Object.freeze([
   {from:'Circle Gateway',to:'HyperEVM',domain:19,status:'Transfers disabled'},
   {from:'HyperEVM',to:'Elysium',domain:null,status:'Bridge unavailable'},
   {from:'HyperEVM',to:'HyperCore',domain:null,status:'Funding unavailable'}
 ].map(Object.freeze)),
 capabilities:Object.freeze({deposit:false,transfer:false,rebalance:false,EL1Read:null,ElysiumCoreWriter:null})
})
if(typeof module!=='undefined')module.exports=CapitalRouting
