const BalanceEVM=(()=>{
 const {check,validAddress,uint,fresh}=typeof module!=='undefined'?require('./common.js'):BalanceData
 let rpcId=0
 function rpc(url,signal,request){
   async function batch(items){
     const payload=items.map(([method,params])=>({method,params,jsonrpc:'2.0',id:++rpcId}))
     const data=await request(url,payload,signal)
     check(Array.isArray(data)&&data.length===payload.length,'Invalid RPC batch')
     const byId=new Map(data.map(r=>[r?.id,r]))
     return payload.map(({id,method})=>{
       const r=byId.get(id)
       check(r?.jsonrpc==='2.0'&&!r.error&&Object.hasOwn(r,'result'),'RPC rejected '+method)
       return r.result
     })
   }
   const call=async(method,params=[])=>(await batch([[method,params]]))[0]
   call.batch=batch
   return call
 }
 function symbolWord(symbol){
   return '0x'+(32).toString(16).padStart(64,'0')+symbol.length.toString(16).padStart(64,'0')+
     [...symbol].map(c=>c.charCodeAt(0).toString(16)).join('').padEnd(64,'0')
 }
 async function readWallet(call,chain,address,tokens,now=Date.now){
   check(validAddress(address),'Invalid wallet')
   const batch=items=>call.batch?call.batch(items):Promise.all(items.map(([method,params])=>call(method,params)))
   const [chainId,block]=await batch([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]]])
   check(uint(chainId)===BigInt(chain),'Wrong RPC network')
   const height=uint(block?.number),time=Number(uint(block?.timestamp))*1000
   const received=now()
   check(height>0n&&Number.isSafeInteger(time)&&time>0&&time<=received+2000,'Invalid RPC block')
   check(fresh(time,received),'Stale RPC block')
   const reads=[['eth_getBalance',[address,block.number]]]
   for(const {token} of tokens){
     check(validAddress(token),'Invalid token contract')
     reads.push(['eth_getCode',[token,block.number]])
     for(const data of ['0x313ce567','0x95d89b41','0x70a08231'+address.slice(2).padStart(64,'0')])
       reads.push(['eth_call',[{to:token,data},block.number]])
   }
   const [gas,...results]=await batch(reads)
   const native=uint(gas)
   const values=tokens.map(({decimals,symbol},i)=>{
     const [code,units,name,amount]=results.slice(i*4,i*4+4)
     check(typeof code==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(code)&&!/^0x0+$/i.test(code),'Missing token contract')
     check(uint(units,true)===BigInt(decimals),'Unexpected token decimals')
     check(['USDC','WHYPE'].includes(symbol)&&typeof name==='string'&&name.toLowerCase()===symbolWord(symbol),'Unexpected token symbol')
     return uint(amount,true)
   })
   check(fresh(time,now()),'RPC block expired')
   return {height,time,native,values}
 }
 return {readWallet,rpc}
})()
if(typeof module!=='undefined')module.exports=BalanceEVM
