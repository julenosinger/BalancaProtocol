const ElysiumBalances=(()=>{
 const {readWallet,rpc}=typeof module!=='undefined'?require('./evm.js'):BalanceEVM
 function read({c,address,signal,request}){
   return readWallet(rpc(c.elysium,signal,request),c.chain,address,[
     {token:c.eUsdc,decimals:6,symbol:'USDC'},{token:c.eWrap,decimals:18,symbol:'WHYPE'}
   ])
 }
 return {read}
})()
if(typeof module!=='undefined')module.exports=ElysiumBalances
