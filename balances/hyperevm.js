const HyperEVMBalances=(()=>{
 const {readWallet,rpc}=typeof module!=='undefined'?require('./evm.js'):BalanceEVM
 function read({c,address,signal,request}){
   return readWallet(rpc(c.hyper,signal,request),c.hyperChain,address,[{token:c.hUsdc,decimals:6,symbol:'USDC'}])
 }
 return {read}
})()
if(typeof module!=='undefined')module.exports=HyperEVMBalances
