// Descriptive only. A Gateway domain is not evidence that a transfer is implemented.
const CapitalRouting=Object.freeze({
 routes:Object.freeze([
   {from:'Circle Gateway',to:'HyperEVM',domain:19,status:'Arc ↔ HyperEVM · Review required'},
   {from:'HyperEVM',to:'Elysium',domain:null,status:'Bridge · Simulation'},
   {from:'HyperEVM',to:'HyperCore',domain:null,status:'Funding · Simulation'}
 ].map(Object.freeze)),
 capabilities:Object.freeze({deposit:false,transfer:false,rebalance:false,EL1Read:null,ElysiumCoreWriter:null})
})
if(typeof module!=='undefined')module.exports=CapitalRouting
