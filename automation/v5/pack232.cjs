'use strict'
// Rebuild the public browser compiler input and immutable map. Never accept user bytecode.
const {standard}=require('./release23.cjs'),{artifact}=require('./plan.cjs')
const {strict:assert}=require('node:assert'),fs=require('node:fs')
function pack(compiled){
 const names={}
 JSON.stringify(compiled.sources,(_,v)=>{
  if(v?.mutability==='immutable')names[v.id]=v.name
  return v
 })
 const result={}
 for(const name of ['AtomicAMM','AtomicProofs','AtomicMandate']){
  const {evm}=compiled.contracts['src/'+name+'.sol'][name],a=artifact(name)
  assert.equal('0x'+evm.bytecode.object,a.bytecode.object)
  assert.equal('0x'+evm.deployedBytecode.object,a.deployedBytecode.object)
  const refs={}
  for(const [id,entries] of Object.entries(evm.deployedBytecode.immutableReferences)){
   assert(names[id]&&!refs[names[id]]&&entries.every(v=>v.length===32))
   refs[names[id]]=entries.map(x=>x.start)
  }
  result[name]={abi:a.abi,creation:name==='AtomicProofs'?null:a.bytecode.object,runtime:a.deployedBytecode.object,refs}
 }
 return result
}
if(require.main===module){
 const input=standard()
 input.settings.outputSelection={'*':{'':['ast'],'*':['evm.bytecode.object','evm.deployedBytecode']}}
 const c=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):JSON.parse(require('../../vault/node_modules/solc').compile(JSON.stringify(input)))
 process.stdout.write(JSON.stringify(pack(c))+'\n')
}
module.exports={pack}
