'use strict'
// Public, read-only fixture for disposable Anvil, without user balances or private state.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const C=require('../../multi/registry.js'),O=require('../../vault/operations.cjs')
async function collect(key,dir){
 assert(['testnet','mainnet'].includes(key))
 const c=C.get(key),rpc=C.rpc(c,AbortSignal.timeout(60000),undefined,'verify')
 const b=await C.block(c,rpc)
 const f={chain:c.chain,token:c.wrapped,slot:O.slot,b}
 const raw=async(method,args)=>{
  assert(['eth_getCode','eth_getStorageAt'].includes(method))
  const value=await rpc(method,args)
  f[method==='eth_getStorageAt'?'word':args[0]===c.wrapped?'proxyCode':'code']=value
  return value
 }
 await O.verifyWrap({c,base:{token:c.wrapped},raw},b.tag)
 assert.equal(BigInt(await rpc('eth_getStorageAt',[c.wrapped,'0x38',b.tag])),18n)
 assert.equal(BigInt(await rpc('eth_call',[{to:c.wrapped,data:'0x313ce567'},b.tag])),18n)
 assert.equal((await rpc('eth_getBlockByNumber',[b.tag,false])).hash,b.hash)
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.resolve(dir,'runtime-'+key+'.json'),JSON.stringify(f),{flag:'wx'})
 console.log(key,c.chain,b.height,b.hash)
}
collect(process.argv[2],process.argv[3]).catch(()=>{console.error('WHYPE fixture unavailable or output already exists');process.exitCode=1})
