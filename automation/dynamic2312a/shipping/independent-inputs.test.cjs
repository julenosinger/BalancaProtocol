'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {bind,assemble}=require('./independent-inputs.cjs')
const {createHash}=require('node:crypto')
const compact=v=>Buffer.from(JSON.stringify(v))
const pretty=v=>Buffer.from(JSON.stringify(v,null,2)+'\n')
const sum=b=>createHash('sha256').update(b).digest('hex')
// Nonfinancial shape-only bytes. These are neither network observations
// nor compatible with the private validator. Nothing is saved or approved.
test('two independent case series bind to exact bytes and never approve deployment',()=>{
 const template=Array.from({length:14},(_,i)=>({id:i+1,role:'shape-'+i,chain:i<8?99901:1,
  fields:Array.from({length:[9,9,8,8,8,8,8,8,10,10,9,9,9,9][i]},(_,j)=>'field'+j)}))
 const req=pretty({cases:template,requiredMode:'independent-read-only',ready:false,physicalMeterRequired:true,
  publicExamplesAccepted:false,expectedModulesSha256:sum('unit-only'),topologySha256:sum('test')})
 const graph=pretty({chain:99901,deploymentAllowed:false,certified:0,privateInputs:0,selected:[1,2,3,4,5,6,7,8]})
 const shape=bind(req,graph)
 const cases=[],other=[]
 for(const {id,role,chain,fields} of template){
  const input={chain,role},output=fields.map(k=>[k,'invalid-test-value'])
  const tape=[{sample:id}]
  cases.push({...input,expect:{fields,digest:sum(compact(output))},tape})
  other.push({id,chain,input:sum(compact(input)),output,capture:sum('unit'+id),
   responses:[{capture:sum('event'+id),digest:sum(compact({sample:id}))}]})
 }
 const build=()=>assemble(req,graph,compact(cases),compact(other),shape)
 const x=build()
 a.deepEqual(x,build())
 a.equal(x.receipt.status,'DRAFT_ONLY')
 a.equal(x.receipt.certified,0)
 a.equal(x.receipt.deploymentAllowed,false)
 a.equal(sum(x.reference),x.receipt.referenceSha256)
 a.equal(JSON.parse(x.reference).spec,sum(x.specification))
 a.throws(()=>assemble(req,graph,compact(cases),pretty(other),shape),/NONCANONICAL_INPUT/)
 a.throws(()=>assemble(req,graph,compact(cases),compact(other.slice(0,8)),shape),/INCOMPLETE/)
 a.throws(()=>assemble(req,graph,compact(cases),compact(other),{...shape,graphSha256:sum('foreign')}),/BUILD_MISMATCH/)
 other[0].responses[0].capture=other.at(-1).responses[0].capture
 a.throws(build,/EVENT/)
})
