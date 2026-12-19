// Known deployment from trading.js. A maker's remaining WHYPE is a liability.
const InventoryReader=(()=>{
 const node=typeof module==='object'
 const C=node?require('../multi/registry'):ChainRegistry
 const book=node?require('../trading'):Trading
 const {check,fresh}=node?require('../balances/common'):BalanceData
 const registry=Object.freeze(Object.fromEntries(Object.values(C.chains).map(c=>[c.key,Object.freeze({
  chain:c.chain,treasury:null,pool:null,hedge:null,
  escrow:c.key==='testnet'?Object.freeze({address:'0x75F07B1b21389D51cD2b357107c1C79DE7b1180f',
   source:'trading.js @ 2545f36',abi:Object.freeze(['ordersLength() returns (uint256)','orders(uint256) returns (address,uint256,uint256)'])}):null
 })])))
 async function read(c,signal,send){
  check(C.get(c.key)===c,'Invalid chain')
  const reg=registry[c.key]
  if(!reg.escrow)return {...reg,status:'No verified deployment'}
  const call=C.rpc(c,signal,send),b=await C.block(c,call)
  const address=reg.escrow.address
  await book.verify((method,params)=>call(method,method==='eth_getCode'?[address,b.tag]:params))
  const view=async(data,n)=>book.decode(await call('eth_call',[{to:address,data},b.tag]),n)
  const [[count],balances]=await Promise.all([view('0xbe8acd3f',1),Promise.all([c.wrapped,c.usdc].map(token=>C.asset(c,call,address,b,token)))])
  const orders=[]
  // Bound RPC cost. A truncated scan never produces a total.
  for(let i=0;i<Math.min(32,Number(count));i+=4){
   const group=Array.from({length:Math.min(4,32-i,Number(count)-i)},(_,j)=>count-1n-BigInt(i+j))
   orders.push(...await Promise.all(group.map(async id=>{
    const [maker,left,price]=await view(book.encode('a85c38ef',id),3)
    check(maker>0n&&maker<2n**160n&&left<2n**128n&&price>0n&&price<2n**128n,'Invalid order')
    return {id,left}
   })))
  }
  const locked=orders.reduce((sum,o)=>sum+o.left,0n)
  check(locked<=balances[0]&&fresh(b.time,Date.now())&&(await call('eth_getBlockByNumber',[b.tag,false])).hash===b.hash,'Inconsistent escrow snapshot')
  return {...reg,...b,count,open:count<=32n?orders.filter(o=>o.left>0n).length:null,
   committed:count<=32n?locked:null,wrapped:balances[0],usdc:balances[1],status:'Order custody only'}
 }
 return {registry,read}
})()
if(typeof module==='object')module.exports=InventoryReader
