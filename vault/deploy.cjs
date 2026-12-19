// Produce unsigned creation data only. No broadcast, private key or automatic roles.
const {ethers:e}=require('ethers')
const C=require('../multi/registry')
const artifact=require('./compile.cjs').BalancaAMM
async function prepare(key,config,post){
 const c=C.get(key),call=C.rpc(c,null,post)
 const {base,treasury,guardian,reporter,verifier,target,maxSize}=config
 const addrs=[base,c.usdc,treasury,guardian,reporter,verifier].map(x=>e.getAddress(x.toLowerCase()))
 if(addrs.includes(e.ZeroAddress)||new Set(addrs).size!==6)throw Error('Use unique verified addresses')
 if(![target,maxSize].every(x=>typeof x==='string'&&/^\d+$/.test(x))||!BigInt(maxSize))throw Error('Raw integer limits required')
 const b=await C.block(c,call)
 if(c.wrapped&&addrs[0].toLowerCase()!==c.wrapped.toLowerCase())throw Error('Expected registered WHYPE')
 await C.asset(c,call,treasury,b)
 const digits=BigInt(await call('eth_call',[{to:base,data:'0x313ce567'},b.tag]))
 if(digits>18n||await call('eth_getCode',[base,b.tag])==='0x')throw Error('Review base asset')
 const {data}=await new e.ContractFactory(artifact.abi,artifact.bytecode).getDeployTransaction(...addrs,target,maxSize)
 return {chainId:c.chain,block:b.height,units:Number(digits),data,initHash:e.keccak256(data)}
}
if(require.main===module)prepare(process.argv[2],JSON.parse(require('fs').readFileSync(process.argv[3]))).then(x=>console.log(JSON.stringify(x)))
module.exports=prepare
