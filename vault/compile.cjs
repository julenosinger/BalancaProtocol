const fs=require('node:fs'),solc=require('solc')
const sources=Object.fromEntries(['ReserveVault','BalancaAMM','HedgeMandate','Mock'].map(n=>[n+'.sol',{content:fs.readFileSync(__dirname+'/'+n+'.sol','utf8')}]))
const output=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{optimizer:{enabled:true,runs:200},viaIR:true,evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}),{import:path=>({contents:fs.readFileSync(require.resolve(path),'utf8')})}))
for(const e of output.errors||[])if(e.severity==='error')throw Error(e.formattedMessage)
module.exports=Object.fromEntries(['ReserveVault','BalancaAMM','HedgeMandate','Mock'].map(name=>{
 const {abi,evm}=output.contracts[name+'.sol'][name]
 if(require.main===module&&name!=='Mock')fs.writeFileSync(__dirname+'/'+name+'.abi.json',JSON.stringify(abi,null,2)+'\n')
 return [name,{abi,bytecode:'0x'+evm.bytecode.object}]
}))
