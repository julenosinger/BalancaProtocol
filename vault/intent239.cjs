'use strict'
// Shared browser / executor codec. All numeric values travel as decimal strings.
const E=require('ethers')
const fields='address owner,address trader,address receiver,address market,address tokenIn,address tokenOut,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint128 maxPoolFee,uint128 executorFee,uint256 nonce,uint256 marketNonce,uint64 validAfter,uint64 expires'
const types={SwapIntent:fields.split(',').map(field=>{
 const [type,name]=field.split(' ')
 return {name,type}
})}
function check(ok,reason){if(!ok)throw Error(reason)}
const id=x=>E.getAddress(x)
const erc=new E.Interface(['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)','function decimals() view returns(uint8)',
 'event Approval(address indexed owner,address indexed spender,uint256 value)',
 'event Transfer(address indexed from,address indexed to,uint256 value)'])
const iface=new E.Interface(['function pool() view returns(address)','function implementation() view returns(address)',
 'function traderFor(address) view returns(address)','function nonces(address) view returns(uint256)',
 'function cancel(uint256)','function validate(('+fields+'),bytes) view returns(bytes32)',
 'event Cancelled(address indexed owner,uint256 indexed nonce)',
 'event Settled(bytes32 indexed authorization,bytes32 indexed id,address indexed owner,address trader,address executor,uint256 nonce,uint256 spent,uint256 received,uint128 poolFee,uint128 executorFee)'])
function predict(factory,implementation,owner){
 const init=E.concat(['0x3d602d80600a3d3981f3363d3d373d3d3d363d73',implementation,'0x5af43d82803e903d91602b57fd5bf3'])
 return E.getCreate2Address(factory,E.zeroPadValue(owner,32),E.keccak256(init))
}
function encode(c,i){
 check([99801,99901].includes(c.chain)&&c.router!==E.ZeroAddress&&c.implementation===E.getCreateAddress({from:c.router,nonce:1}),'DOMAIN')
 check(Object.keys(i).length===types.SwapIntent.length,'FIELDS')
 for(const {name,type} of types.SwapIntent){
  const v=i[name]
  if(type==='address')check(v===id(v)&&v!==E.ZeroAddress,'ADDRESS')
  else if(type==='bool')check(typeof v==='boolean','DIRECTION')
  else check(typeof v==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(v)&&BigInt(v)<(1n<<BigInt(type.slice(4))),'INTEGER')
 }
 check(i.owner===i.receiver&&i.trader===predict(c.router,c.implementation,i.owner)&&i.market===c.amm,'IDENTITY')
 check(i.tokenIn===c.tokens[+i.buy]&&i.tokenOut===c.tokens[+!i.buy]&&i.tokenIn!==i.tokenOut,'TOKENS')
 const n=BigInt(i.size),amount=BigInt(i.maxIn)-BigInt(i.executorFee)
 check(n>0n&&n<=BigInt(c.maxSize)&&amount>0n&&BigInt(i.minOut)>0n&&
  (i.buy?i.minOut===i.size:amount===n),'BOUNDS')
 check(BigInt(i.expires)>BigInt(i.validAfter)&&BigInt(i.expires)-BigInt(i.validAfter)<=600n,'LIFETIME')
 const domain={name:'PROMMX Settlement',version:'1',chainId:c.chain,verifyingContract:c.router}
 return {payload:E.TypedDataEncoder.getPayload(domain,types,i),digest:E.TypedDataEncoder.hash(domain,types,i),domain}
}
function verify(c,{intent,signature},now=Math.floor(Date.now()/1000)){
 const {domain,digest}=encode(c,intent)
 check(Number.isSafeInteger(now)&&BigInt(now)>=BigInt(intent.validAfter)&&BigInt(now)<BigInt(intent.expires),'EXPIRED')
 check(/^0x[0-9a-fA-F]{130}$/.test(signature)&&E.verifyTypedData(domain,types,intent,signature)===intent.owner,'SIGNATURE')
 return digest
}
// Smart accounts return opaque bytes. Use the actual router so that
// isValidSignature sees the same caller and digest as it will in execute.
// A signature approved by a contract may later be revoked.
async function verifyNow(c,packet,providers,now=Math.floor(Date.now()/1000)){
 const {intent:i,signature}=packet
 const {digest}=encode(c,i)
 check(Number.isSafeInteger(now)&&BigInt(now)>=BigInt(i.validAfter)&&BigInt(now)<BigInt(i.expires),'EXPIRED')
 check(typeof signature==='string'&&E.isHexString(signature,true)&&signature.length<=8194,'SIGNATURE')
 check(providers.length===2&&providers[0]!==providers[1],'RPC')
 const heights=await Promise.all(providers.map(async rpc=>{
  const [chain,height]=await Promise.all([rpc.send('eth_chainId',[]),rpc.getBlockNumber()])
  check(Number(chain)===c.chain,'CHAIN')
  return height
 }))
 const blockTag=Math.min(...heights)
 const rows=await Promise.all(providers.map(async rpc=>{
  const [b,code]=await Promise.all([rpc.getBlock(blockTag),rpc.getCode(i.owner,blockTag)])
  check(b?.hash&&Math.abs(now-b.timestamp)<15,'STALE_BLOCK')
  return {hash:b.hash,code}
 }))
 check(rows[0].hash===rows[1].hash&&rows[0].code===rows[1].code,'STATE_CHANGED')
 if(rows[0].code==='0x')return verify(c,packet,now)
 await Promise.all(providers.map(async rpc=>{
  const router=new E.Contract(c.router,iface,rpc)
  check(E.keccak256(await rpc.getCode(c.router,blockTag))===c.codeHash,'RELEASE')
  check(await router.validate(i,signature,{blockTag})===digest,'SIGNATURE')
  check((await rpc.getBlock(blockTag))?.hash===rows[0].hash,'STATE_CHANGED')
 }))
 return digest
}
// Fee schedules are fixed by the release, denominated in the input asset.
// A single raw amount is never interpreted in two different decimal systems.
function feeFor(c,buy){
 const fees=c.executorFees
 check(typeof buy==='boolean'&&Array.isArray(fees)&&fees.length===2&&fees.every(x=>
  typeof x==='string'&&/^(0|[1-9][0-9]{0,38})$/.test(x)&&BigInt(x)<1n<<128n),'FEE_SCHEDULE')
 return BigInt(fees[+buy])
}
function terms(c,owner,quote,state){
 const {buy}=quote,budget=BigInt(quote.budget),size=BigInt(quote.size),fee=feeFor(c,buy)
 check(typeof buy==='boolean'&&budget>fee&&state.paused===false&&Number.isSafeInteger(state.timestamp),'MARKET')
 const i={owner,receiver:owner,trader:predict(c.router,c.implementation,owner),market:c.amm,
  tokenIn:c.tokens[+buy],tokenOut:c.tokens[+!buy],buy,size:String(size),maxIn:String(budget),
  minOut:String(quote.minOut),maxPoolFee:String(quote.maxPoolFee),executorFee:String(fee),
  nonce:String(state.nonce),marketNonce:String(state.marketNonce),validAfter:String(state.timestamp),expires:String(state.timestamp+300)}
 encode(c,i)
 return Object.freeze(i)
}
module.exports={feeFor,terms,encode,verify,verifyNow,check,types,erc,iface,predict}
