// Generate unsigned mandate creation data only after verifying a deployed reserve.
const {ethers:e}=require('ethers'),C=require('../multi/registry')
const artifact=require('./compile.cjs').HedgeMandate
async function prepare(key,{vault,runtime,account,reconciler,treasury}){
 const c=C.get(key),call=C.rpc(c),b=await C.block(c,call)
 const addresses=[vault,account,reconciler,treasury].map(a=>e.getAddress(a))
 if(addresses.includes(e.ZeroAddress)||new Set(addresses).size!==4)throw Error('Dedicated identities required')
 const code=await call('eth_getCode',[vault,b.tag])
 if(code==='0x'||e.keccak256(code)!==runtime)throw Error('Unverified reserve runtime')
 const data=e.id('treasury()').slice(0,10)
 const owner=await call('eth_call',[{to:vault,data},b.tag])
 if(BigInt(owner)!==BigInt(treasury))throw Error('Wrong treasury')
 return {chainId:c.chain,block:b.height,...await new e.ContractFactory(artifact.abi,artifact.bytecode).getDeployTransaction(vault,account,reconciler)}
}
if(require.main===module)prepare(process.argv[2],JSON.parse(require('fs').readFileSync(process.argv[3]))).then(x=>console.log(JSON.stringify(x)))
module.exports=prepare
