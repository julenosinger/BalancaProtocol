'use strict'
// Offline byte assembly. No file system, outbound access, key, approval
// setter or knowledge of service names, providers, payload types or paths.
// Produce drafts only from two separately supplied, immutable case sets.
// A digest here is a document identifier. It is never an approval pin.
const {createHash}=require('node:crypto')
const hash=b=>createHash('sha256').update(b).digest('hex')
const bytes=x=>Buffer.from(JSON.stringify(x),'utf8')
const check=(ok,code)=>{if(!ok)throw Error(code)}
const pin=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)&&!/^0+$/.test(s)
function parse(b,pretty=false){
 check(Buffer.isBuffer(b)&&b.length>0&&b.length<=33554432,'INPUT_SIZE')
 let data
 try{data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(b))}
 catch{throw Error('INVALID_JSON')}
 const encoded=pretty?Buffer.from(JSON.stringify(data,null,2)+'\n'):bytes(data)
 check(encoded.equals(b),'NONCANONICAL_INPUT')
 return data
}
// Public shape binding. No names, configuration, routes or measurements
// are written to the receipt. Use the exact packaged bytes as inputs.
function bind(requirements,graph){
 const req=parse(requirements,true),g=parse(graph,true)
 check(g.chain===99901&&g.deploymentAllowed===false&&g.certified===0&&g.privateInputs===0,'GRAPH')
 check(req.ready===false&&req.physicalMeterRequired===true&&req.publicExamplesAccepted===false&&
  req.requiredMode==='independent-read-only'&&pin(req.expectedModulesSha256)&&pin(req.topologySha256),'CONTROL')
 const rows=req.cases
 check(Array.isArray(rows)&&rows.length===14&&rows.every((r,i)=>r.id===i+1&&
  Array.isArray(r.fields)&&r.fields.length>0&&r.fields.every(v=>typeof v==='string'&&v.length>0)&&
  new Set(r.fields).size===r.fields.length),'SHAPE')
 const selected=rows.filter(r=>r.chain===g.chain)
 check(selected.length===8&&JSON.stringify(selected.map(r=>r.id))===JSON.stringify(g.selected),'SELECTION')
 const count=rs=>rs.reduce((n,r)=>n+r.fields.length,0)
 check(count(rows)===122&&count(selected)===66,'FIELD_COUNT')
 return {requirementsSha256:hash(requirements),graphSha256:hash(graph),
  selectedShapeSha256:hash(bytes(selected.map(({id,fields})=>[id,fields]))),
  total:rows.length,selected:selected.length,selectedFields:count(selected),
  independentReviewRequired:true,certified:0,deploymentAllowed:false}
}
// Inputs are compact UTF-8 JSON arrays, in their original order.
// First author freezes the complete cases including expected digests.
// Second author provides their independent observations and projections.
// Never copy an output or manufacture a missing capture from the subject.
function assemble(requirements,graph,primary,independent,expected){
 const receipt=bind(requirements,graph)
 for(const key of ['requirementsSha256','graphSha256','selectedShapeSha256'])
  check(pin(expected?.[key])&&expected[key]===receipt[key],'BUILD_MISMATCH')
 const req=parse(requirements,true)
 const cases=parse(primary),other=parse(independent)
 check([cases,other].every(v=>Array.isArray(v)&&v.length===receipt.total),'INCOMPLETE')
 const captures=new Set()
 for(const [i,r] of req.cases.entries()){
  const c=cases[i],q=other[i]
  check(c&&q&&c.chain===r.chain&&q.chain===c.chain&&q.id===r.id&&c.role===r.role,'CASE_ORDER')
  const {expect,tape,...input}=c
  check(expect&&Array.isArray(tape)&&tape.length>0&&tape.length<=128&&
   Array.isArray(q.responses)&&q.responses.length===tape.length,'INCOMPLETE_CASE')
  check(hash(bytes(input))===q.input&&pin(q.capture)&&!captures.has(q.capture),'SOURCE')
  captures.add(q.capture)
  check(JSON.stringify(expect.fields)===JSON.stringify(r.fields)&&Array.isArray(q.output)&&
   q.output.length===r.fields.length&&q.output.every((pair,j)=>Array.isArray(pair)&&pair.length===2&&
    pair[0]===r.fields[j]&&pair[1]!==null)&&hash(bytes(q.output))===expect.digest,'OUTPUT')
  for(const [j,event] of q.responses.entries()){
   check(pin(event?.capture)&&!captures.has(event.capture)&&event.digest===hash(bytes(tape[j])),'EVENT')
   captures.add(event.capture)
  }
 }
 const manifest=req.expectedModulesSha256
 const specification=bytes({manifest,mode:'read-only',cases})
 const specSha256=hash(specification)
 const reference=bytes({manifest,mode:req.requiredMode,spec:specSha256,cases:other})
 const referenceSha256=hash(reference)
 check(specSha256!==referenceSha256,'COLLISION')
 return {specification,reference,receipt:{...receipt,specSha256,referenceSha256,
  primarySha256:hash(primary),independentSha256:hash(independent),status:'DRAFT_ONLY'}}
}
// Each analyst hashes only their own bytes. The second analyst has to
// supply each complete event independently. Neither transcript fills gaps
// in the other. No consumer execution, capture acquisition or override.
function authors(primary,independent){
 const a=parse(primary),b=parse(independent)
 check(Array.isArray(a)&&Array.isArray(b)&&a.length===14&&b.length===14,'AUTHORS')
 function keys(x,names){
  check(x&&typeof x==='object'&&Object.keys(x).sort().join(' ')===names,'AUTHOR_FIELDS')
 }
 const left=a.map(row=>{
  keys(row,'input output tape')
  const {input,output,tape}=row
  check(Array.isArray(output)&&output.every(p=>Array.isArray(p)&&p.length===2),'PRIMARY')
  return {...input,tape,expect:{fields:output.map(x=>x[0]),digest:hash(bytes(output))}}
 })
 const right=b.map((row,i)=>{
  keys(row,'capture completed id input output responses started')
  const {id,input,capture,started,completed,output,responses}=row
  check(id===i+1&&Array.isArray(responses)&&responses.length>0&&responses.length<=128,'SECONDARY')
  return {id,chain:input.chain,input:hash(bytes(input)),capture,started,completed,output,
   responses:responses.map(e=>{
    const {record,...meta}=e
    const rpc=!record.source.startsWith('HYPER_INFO')
    const heavy=id===5&&!rpc&&record.rank===3&&record.status===200
    keys(meta,rpc&&record.status===200?'capture received requests sent':heavy?
     'capture history received sent units':'capture received sent')
    return {...meta,digest:hash(bytes(record))}
   })}
 })
 return {primary:bytes(left),independent:bytes(right)}
}
module.exports={bind,assemble,authors}
