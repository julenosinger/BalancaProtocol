'use strict'
// Offline intake for the reproducible GNU tar produced by release.sh.
// Usage: node stage-package.cjs ABS_TGZ ABS_PARENT ARCHIVE_SHA256 SUMS_SHA256 COMMIT
// Obtain both digests and the commit independently. No code in the archive
// runs here. The caller receives a new directory only after full verification.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const {check,ancestry,read,sha}=require('../audit/seal.cjs')
const {verified,plan}=require('./isolated.cjs')
const field=b=>{
 const end=b.indexOf(0),v=end<0?b:b.subarray(0,end)
 check((end<0||b.subarray(end).every(x=>!x))&&v.every(x=>x>=32&&x<=126),'FIELD')
 return v.toString('ascii')
}
function octal(b){
 const s=b.toString('latin1')
 check(/^[0-7]+[\0 ]*$/.test(s),'NUMERIC')
 return Number.parseInt(s,8)
}
// Deliberately narrow dialect: short ASCII names, regular files and
// directories only. No links, devices, extended names or sparse members.
function members(bytes){
 const seen=new Set(),dirs=new Set(),files=new Map()
 let pos=0
 check(bytes.length%512===0,'ALIGNMENT')
 while(pos+512<=bytes.length){
  const h=bytes.subarray(pos,pos+512)
  if(h.every(x=>!x))break
  check(seen.size<1024&&h.toString('latin1',257,265)==='ustar  \0','DIALECT')
  check(h.reduce((n,b,i)=>n+(i>=148&&i<156?32:b),0)===octal(h.subarray(148,156)),'CHECKSUM')
  const size=octal(h.subarray(124,136)),dir=h[156]===53
  check((dir||h[156]===48)&&!h.subarray(157,257).some(Boolean)&&
   h.subarray(345).every(x=>!x)&&size<=33554432&&(!dir||!size),'TYPE')
  check(octal(h.subarray(108,116))===0&&octal(h.subarray(116,124))===0&&octal(h.subarray(136,148))===0,'METADATA')
  const name=field(h.subarray(0,100))
  check(name.startsWith('./')&&name.endsWith('/')===dir,'PATH')
  const k=name.slice(2,dir?-1:undefined)
  check(!seen.has(k)&&(!k?dir&&!pos:k.split('/').every(s=>/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(s)&&!s.endsWith('.'))),'PATH')
  if(k)check(dirs.has(k.includes('/')?k.slice(0,k.lastIndexOf('/')):''),'PARENT')
  seen.add(k)
  pos+=512
  const end=pos+size,next=pos+Math.ceil(size/512)*512
  check(next<=bytes.length&&bytes.subarray(end,next).every(x=>!x),'TRUNCATED')
  if(dir)dirs.add(k)
  else files.set(k,bytes.subarray(pos,end))
  pos=next
 }
 check(bytes.length-pos>=1024&&bytes.subarray(pos).every(x=>!x)&&files.has('SHA256SUMS'),'TRAILER')
 for(const d of dirs)if(d)check([...files.keys()].some(k=>k.startsWith(d+'/')),'UNLISTED_DIR')
 return files
}
function stage(archive,parent,digest,sums,commit){
 check(process.platform==='linux'&&[archive,parent].every(s=>typeof s==='string'&&path.isAbsolute(s)&&path.resolve(s)===s),'PATH')
 check([digest,sums].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))&&/^[a-f0-9]{40}$/.test(commit),'PIN')
 ancestry(parent)
 const info=fs.statSync(parent)
 check(info.uid===process.getuid()&&!(info.mode&0o022),'PARENT')
 const compressed=read(path.dirname(archive),path.basename(archive),digest)
 const files=members(zlib.gunzipSync(compressed,{maxOutputLength:128*1024*1024}))
 check(sha(files.get('SHA256SUMS'))===sums,'SUMS')
 const scratch=fs.mkdtempSync(path.join(parent,'review-'))
 try{
  const work=path.join(scratch,'pending')
  fs.mkdirSync(work,{mode:0o700})
  for(const [name,data] of files){
   const file=path.join(work,name)
   fs.mkdirSync(path.dirname(file),{mode:0o700,recursive:true})
   fs.writeFileSync(file,data,{flag:'wx',mode:0o400})
  }
  const checked=verified(work,sums)
  const cfg=plan(checked,sums)
  check(cfg.commit===commit&&cfg.outbound==='DENY'&&!cfg.productionReady&&
   !cfg.routes.length&&!cfg.schedules.length&&!cfg.enabledFinancialServices.length,'RELEASE')
  const root=path.join(scratch,'verified')
  fs.renameSync(work,root)
  return {root,commit,archiveSha256:digest,assemblySha256:sums,files:checked.size,started:false}
 }catch(e){
  fs.rmSync(scratch,{recursive:true,force:true})
  throw e
 }
}
module.exports={stage,members}
if(require.main===module){
 process.umask(0o077)
 try{
  check(process.argv.length===7,'INPUT')
  console.log(JSON.stringify(stage(...process.argv.slice(2))))
 }catch{console.error('PACKAGE_NOT_STAGED');process.exitCode=1}
}
