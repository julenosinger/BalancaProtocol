'use strict'
// Read-only re-attestation. Never install new implementation addresses automatically.
const {config,post}=require('../../balances/common')
const {getAddress,keccak256}=require('../../vault/node_modules/ethers')
const {check}=require('./finality.cjs')
const {wrapSlot,beaconSlot}=require('./tokens23.cjs')
async function inspect(key){
 const c=config[key]
 const read=require('./batch23.cjs').budget(q=>post(c.elysium,q,undefined,20000))
 const [chain,block]=await read([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]]])
 check(+chain===c.chain,'WRONG_NETWORK')
 const tag=block.number,at=(to,slot)=>['eth_getStorageAt',[to,slot,tag]]
 const call=(to,data)=>['eth_call',[{to,data},tag]]
 const address=x=>{check(/^0x0{24}[0-9a-f]{40}$/i.test(x)&&BigInt(x)>0n,'BAD_IMPLEMENTATION');return getAddress('0x'+x.slice(-40))}
 const [impl,target,d0,d1]=await read([at(c.eWrap,wrapSlot),at(c.eUsdc,beaconSlot),call(c.eWrap,'0x313ce567'),call(c.eUsdc,'0x313ce567')])
 check(+d0===18&&+d1===6,'DECIMALS_CHANGED')
 const wrapper=address(impl),beacon=address(target),usdc=address((await read([call(beacon,'0x5c60da1b')]))[0])
 const addresses=[c.eWrap,c.eUsdc,wrapper,beacon,usdc]
 const results=await read(addresses.map(addr=>['eth_getCode',[addr,tag]]))
 const [again]=await read([['eth_getBlockByNumber',[tag,false]]])
 check(results.every(x=>x!=='0x')&&again.hash===block.hash,'MISSING_OR_REORG')
 return {chain:+chain,number:+tag,block:block.hash,wrapper,beacon,usdc,decimals:[+d0,+d1],hashes:Object.fromEntries(addresses.map((a,i)=>[a,keccak256(results[i])]))}
}
if(require.main===module)inspect(process.argv[2]).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={inspect}
