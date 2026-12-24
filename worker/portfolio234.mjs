// Preview-only. Coalesce the two V5 reserve ledgers and the two public
// accounts at the same numbered block. Wallet reviews always read directly.
import group from '../automation/group.cjs'
import {Interface,keccak256} from '../automation/readonly-ethers.mjs'
const abi=new Interface([
 'function tryAggregate(bool,(address target,bytes callData)[]) payable returns ((bool success,bytes returnData)[])',
 'function getChainId() view returns (uint256)',
 'function getCurrentBlockTimestamp() view returns (uint256)',
 'function getEthBalance(address) view returns (uint256)',
 'function balanceOf(address) view returns (uint256)',
 'function available(address) view returns (uint256)',
 'function ledger(address) view returns (uint128,uint128,uint128,uint128)',
 'function reconcile(address) view returns (uint256,uint256)'
])
function verify(ok){if(!ok)throw Error('BAD_BATCH')}
export function portfolio(raw,p){
 const accounts=new Set([p.roles.treasury,p.roles.account])
 const fixed=new Map(),groups=new Map()
 for(const t of p.tokens){
  for(const name of ['ledger','available','reconcile'])fixed.set(p.amm+abi.encodeFunctionData(name,[t]),name)
  for(const a of accounts)fixed.set(t+abi.encodeFunctionData('balanceOf',[a]),'balanceOf')
 }
 async function run(tag){
  const items=groups.get(tag)
  groups.delete(tag)
  try{
   verify(items.length>0&&items.length<=12)
   const entries=items.map(x=>x.pair)
   const meta=['getChainId','getCurrentBlockTimestamp']
   for(const name of meta)entries.push([group.address,abi.encodeFunctionData(name)])
   const data=abi.encodeFunctionData('tryAggregate',[false,entries])
   const [head,code,result]=await Promise.all([raw('eth_getBlockByNumber',[tag,false]),
    raw('eth_getCode',[group.address,tag]),raw('eth_call',[{to:group.address,data},tag])])
   if(keccak256(code)!==group.codeHash)throw Error('BYTECODE_MISMATCH')
   const [values]=abi.decodeFunctionResult('tryAggregate',result)
   verify(head?.number===tag&&values.length===entries.length&&
    abi.encodeFunctionResult('tryAggregate',[values])===result.toLowerCase())
   for(const [i,name] of meta.entries()){
    const [ok,value]=values[items.length+i]
    verify(ok&&value.length===66&&BigInt(value)===BigInt(i?head.timestamp:p.chain))
   }
   // A single unavailable account balance stays unknown. A missing ledger
   // value fails the entire reserve check in verified-v5.open().
   for(const [i,job] of items.entries()){
    const [ok,value]=values[i]
    if(!ok||value.length!==job.length){job.reject(Error('BAD_BATCH'));continue}
    job.resolve(job.native?'0x'+BigInt(value).toString(16):value)
   }
  }catch(error){for(const j of items)j.reject(error)}
 }
 return (method,args=[])=>{
  const [arg,tag]=args
  const native=method==='eth_getBalance'&&accounts.has(arg)
  const name=native?'getEthBalance':method==='eth_call'&&arg&&Object.keys(arg).length===2&&
   typeof arg.to==='string'&&typeof arg.data==='string'&&fixed.get(arg.to+arg.data.toLowerCase())
  if(!name||args.length!==2||!/^0x[0-9a-f]+$/i.test(tag))return raw(method,args)
  return new Promise((resolve,reject)=>{
   if(!groups.has(tag)){groups.set(tag,[]);queueMicrotask(()=>run(tag))}
   const pair=native?[group.address,abi.encodeFunctionData(name,[arg])]:[arg.to,arg.data]
   groups.get(tag).push({pair,native,length:name==='ledger'?258:name==='reconcile'?130:66,resolve,reject})
  })
 }
}
