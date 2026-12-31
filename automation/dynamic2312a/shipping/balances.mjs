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
 // Only the anonymous wallet display uses this read-only packet. Each
 // endpoint must prove the runtime for this exact block before decoding.
 const [code,raw]=await Promise.all([
  call('eth_getCode',[address,b.tag]),
  call('eth_call',[{to:address,data:abi.encodeFunctionData('aggregate',[items])},b.tag])
 ])
 guard(keccak256(code)===codeHash)
 const [number,results]=abi.decodeFunctionResult('aggregate',raw)
 guard(abi.encodeFunctionResult('aggregate',[number,results])===raw.toLowerCase()&&number>0n&&results.length===items.length)
 guard(abi.decodeFunctionResult(names[0],results.at(-2))[0]===BigInt(b.chain))
 guard(abi.decodeFunctionResult(names[1],results.at(-1))[0]*1000n===BigInt(b.time))
 return results.slice(0,entries.length)
}
