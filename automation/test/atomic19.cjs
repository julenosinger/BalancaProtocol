'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers'),solc=require('../../vault/node_modules/solc')
module.exports=async function atomic({provider,call,observers,p}){
 assert.match(await call('web3_clientVersion'),/anvil/i)
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18677')
 const input={language:'Solidity',sources:{'AtomicObservation.sol':{content:fs.readFileSync(__dirname+'/../lab/AtomicObservation.sol','utf8')}},
  settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}
 const result=JSON.parse(solc.compile(JSON.stringify(input),{import:name=>({contents:fs.readFileSync(require.resolve(name,{paths:[__dirname+'/../../vault']}),'utf8')})}))
 for(const issue of result.errors||[])assert.notEqual(issue.severity,'error',issue.formattedMessage)
 const a=result.contracts['AtomicObservation.sol'].AtomicObservation
 const instance=await new E.ContractFactory(a.abi,a.evm.bytecode.object,await provider.getSigner(0)).deploy(p.mandate)
 await instance.waitForDeployment()
 const vault=new E.Contract(p.amm,require('../../vault/operations.cjs').abi,provider)
 const revision=await vault.revision()
 const [w,r]=observers
 const initial=await instance.sequence(),scope=await instance.scope(),t=Number((await provider.getBlock('latest')).timestamp)
 const domain={name:'Balanca.ObservationLab',version:'1',chainId:p.chain,verifyingContract:instance.target}
 const types={Sample:['bytes32 scope','bytes32 source','bytes32 evidence','bytes32 predecessor','uint64 time','int128 size','uint128 free'].map(s=>{
  const [type,name]=s.split(' ');return {type,name}
 })}
 const x={scope,source:E.id('Hyperliquid.Info'),evidence:E.id('a'),predecessor:E.ZeroHash,time:t-2,size:0n,free:9000000n}
 const first=E.TypedDataEncoder.hash(domain,types,x)
 const y={...x,source:E.id('HyperEVM.L1Read'),evidence:E.id('b'),predecessor:first,time:t-1,free:8000000n}
 const wa=await w.signTypedData(domain,types,x),rb=await r.signTypedData(domain,types,y)
 const check=instance.record.staticCall
 assert.equal(await instance.digest(scope,x),first)
 await assert.rejects(check(x,rb,y,wa))
 await assert.rejects(check(x,wa,y,await w.signTypedData(domain,types,y)))
 await assert.rejects(check(x,wa,y,await r.signTypedData({...domain,chainId:p.chain+1},types,y)))
 await assert.rejects(check(x,wa,y,await r.signTypedData(domain,types,{...y,scope:E.ZeroHash})))
 for(const patch of [{source:x.source},{evidence:x.evidence},{predecessor:E.ZeroHash},{size:1n},{time:t-2}]){
  const bad={...y,...patch}
  await assert.rejects(check(x,wa,bad,await r.signTypedData(domain,types,bad)))
 }
 const receipt=await (await instance.record(x,wa,y,rb)).wait()
 const event=instance.interface.parseLog(receipt.logs[0])
 assert.equal(event.name,'Pair')
 assert.equal(event.args.free,8000000n)
 assert.equal(await instance.sequence(),initial+1n)
 assert.equal(await instance.validUntil(),BigInt(t+298))
 assert.equal(await instance.current(),true)
 await assert.rejects(check(x,wa,y,rb))
 await call('evm_increaseTime',[301]);await call('evm_mine')
 assert.equal(await instance.current(),false)
 await assert.rejects(check(x,wa,y,rb))
 assert.equal(await vault.revision(),revision)
 console.log(JSON.stringify({labOnly:true,chain:p.chain,atomic:true,hash:receipt.hash,gas:String(receipt.gasUsed),start:x.time,expiry:t+298,
  scopeChecks:9,margin:String(event.args.free),expired:true,unchangedRevision:String(revision)}))
}
