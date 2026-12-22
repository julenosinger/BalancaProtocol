'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers'),solc=require('../../vault/node_modules/solc')
module.exports=async function lab({p,provider,call,keys,v}){
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18677')
 assert.match(await call('web3_clientVersion'),/anvil/i)
 const input={language:'Solidity',sources:{'AtomicMarket.sol':{content:fs.readFileSync(__dirname+'/../lab/AtomicMarket.sol','utf8')}},
  settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}
 const result=JSON.parse(solc.compile(JSON.stringify(input),{import:name=>({contents:fs.readFileSync(require.resolve(name,{paths:[__dirname+'/../../vault']}),'utf8')})}))
 for(const issue of result.errors||[])assert.notEqual(issue.severity,'error',issue.formattedMessage)
 const a=result.contracts['AtomicMarket.sol'].AtomicMarket
 const lab=await new E.ContractFactory(a.abi,a.evm.bytecode.object,await provider.getSigner(0)).deploy(p.amm)
 await lab.waitForDeployment()
 const revision=await v.revision(),scope=await lab.scope(),time=(await provider.getBlock('latest')).timestamp
 const domain={name:'Balanca.MarketLab',version:'1',chainId:p.chain,verifyingContract:lab.target}
 const types={Evidence:['source','scope','payload','nonce'].map(name=>({name,type:name==='nonce'?'uint256':'bytes32'}))}
 const m=[60000000,60000000,10n**18n,time-2,1,1,1,0],r=[60000000,time-1,E.id('lab-block')]
 const pack=(x,i)=>({scope,nonce:0,source:E.id(i?'HyperEVM.L1Read':'Hyperliquid.Info'),
  payload:E.keccak256(E.AbiCoder.defaultAbiCoder().encode([lab.interface.getFunction('record').inputs[i]],[x]))})
 const aSig=await keys.reporter.signTypedData(domain,types,pack(m,0)),ref=pack(r,1)
 const bSig=await keys.verifier.signTypedData(domain,types,ref)
 const test=(a,b)=>lab.record.staticCall(m,r,a,b)
 await assert.rejects(test(bSig,aSig))
 for(const [d,x] of [[{chainId:p.chain+1},{}],[{verifyingContract:p.amm},{}],[{},{nonce:1}],[{},{scope:E.ZeroHash}],[{},{source:E.id('Hyperliquid.Info')}]]){
  await assert.rejects(test(aSig,await keys.verifier.signTypedData({...domain,...d},types,{...ref,...x})))
 }
 await assert.rejects(lab.record.staticCall(m,[110000000,time,r[2]],aSig,bSig),/divergent/)
 const receipt=await (await lab.record(m,r,aSig,bSig)).wait()
 assert.equal(await lab.current(),true)
 assert.equal(await lab.validUntil(),BigInt(time+28))
 assert.equal(await lab.nonce(),1n)
 await assert.rejects(test(aSig,bSig))
 await call('evm_increaseTime',[31]);await call('evm_mine')
 assert.equal(await lab.current(),false)
 assert.equal(await v.revision(),revision)
 console.log(JSON.stringify({labOnly:true,chain:p.chain,atomicMarket:true,hash:receipt.hash,gas:String(receipt.gasUsed),unchangedRevision:String(revision)}))
}
