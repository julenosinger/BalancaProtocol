'use strict'
// Same anchor as AtomicProofs.sol. Never use Solidity NUMBER for the Orbit height.
const {id,toQuantity}=require('./hash23.mjs')
const {check,hash}=require('./finality.cjs')
const address='0x0000000000000000000000000000000000000064'
async function anchor(call,chain,b){
 const n=BigInt(b.number)
 check([99801,99901].includes(chain)&&n>1n&&hash(b.hash)&&hash(b.parentHash),'BAD_HEADER')
 const read=(name,arg='')=>call('eth_call',[{to:address,data:id(name).slice(0,10)+arg},b.number])
 const [height,network,version,parent,prev]=await Promise.all([
  read('arbBlockNumber()'),read('arbChainID()'),read('arbOSVersion()'),
  read('arbBlockHash(uint256)',(n-1n).toString(16).padStart(64,'0')),
  call('eth_getBlockByNumber',[toQuantity(n-1n),false])])
 check([height,network,version,parent].every(v=>/^0x[0-9a-f]{64}$/i.test(v))&&
  BigInt(height)===n&&BigInt(network)===BigInt(chain)&&BigInt(version)>0n,'ARBSYS_IDENTITY')
 check(parent===b.parentHash&&prev?.hash===parent&&BigInt(prev.number)===n-1n,'ARBSYS_FORK')
 return {height:n.toString(),id:BigInt(network).toString(),version:BigInt(version).toString(),parent}
}
module.exports={address,anchor}
