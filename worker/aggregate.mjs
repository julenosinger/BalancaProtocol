// Only generated calls to public getters. A Multicall result is pinned to the RPC block tag,
// chain, timestamp and deployed runtime. EVM NUMBER differs from RPC height on Elysium.
import {Interface,keccak256} from '../automation/readonly-ethers.mjs'
import group from '../automation/group.cjs'
const {address,codeHash}=group
const abi=new Interface(['function aggregate((address target,bytes callData)[]) returns(uint256,bytes[])',
 'function getChainId() view returns(uint256)','function getCurrentBlockTimestamp() view returns(uint256)',
 'function getEthBalance(address) view returns(uint256)'])
function guard(ok){if(!ok)throw Error('Invalid grouped snapshot')}
export async function aggregate(call,b,entries){
 guard(entries.length>0&&entries.length<64)
 const names=['getChainId','getCurrentBlockTimestamp']
 const items=[...entries,...names.map(k=>[address,abi.encodeFunctionData(k)])]
 guard(keccak256(await call('eth_getCode',[address,b.tag]))===codeHash)
 const raw=await call('eth_call',[{to:address,data:abi.encodeFunctionData('aggregate',[items])},b.tag])
 const [number,results]=abi.decodeFunctionResult('aggregate',raw)
 guard(abi.encodeFunctionResult('aggregate',[number,results])===raw.toLowerCase()&&number>0n&&results.length===items.length)
 guard(abi.decodeFunctionResult(names[0],results.at(-2))[0]===BigInt(b.chain))
 guard(abi.decodeFunctionResult(names[1],results.at(-1))[0]*1000n===BigInt(b.time))
 return results.slice(0,entries.length)
}
export async function prefetch(call,b,manifest,pin){
 const entries=[],byCall=new Map()
 for(const row of manifest.contracts){
  const iface=new Interface(pin.contracts[row.contract].abi)
  const add=(k,params=[])=>{
   guard(iface.getFunction(k).constant)
   const data=iface.encodeFunctionData(k,params)
   byCall.set(row.address+data,entries.length)
   entries.push([row.address,data])
  }
  if(row.contractName==='BalancaAMM'){
   for(const k of 'base usd exposure paused referencePrice referenceTime unit target hedgeMandate'.split(' '))add(k)
   for(const token of row.constructorArguments.slice(0,2))for(const k of ['ledger','reconcile'])add(k,[token])
  }else if(row.contractName==='HedgeMandate'){
   for(const k of 'active pending riskBreach marginDeficit maxResidual residual sequence positionAt marginAt lastObservation marginFresh nativeAligned marketId position margin funding costs'.split(' '))add(k)
  }
 }
 const results=await aggregate(call,b,entries)
 return async(key,data)=>{
  const i=byCall.get(key+data)
  guard(i!=null)
  return results[i]
 }
}
export async function walletCalls(call,b,c,owner){
 const tokens=[c.usdc,c.wrapped].filter(Boolean)
 const data=['0x313ce567','0x95d89b41','0x70a08231'+owner.slice(2).padStart(64,'0')]
 const items=[[address,abi.encodeFunctionData('getEthBalance',[owner])],...tokens.flatMap(t=>data.map(d=>[t,d]))]
 const out=await aggregate(call,b,items)
 return (method,[arg,tag])=>{
  guard(tag===b.tag)
  if(method==='eth_getBalance'&&arg===owner)return '0x'+abi.decodeFunctionResult('getEthBalance',out[0])[0].toString(16)
  if(method==='eth_getCode'&&tokens.includes(arg))return call(method,[arg,tag])
  const idx=items.findIndex(([t,d])=>arg.to===t&&arg.data===d)
  guard(method==='eth_call'&&idx>0)
  return out[idx]
 }
}
