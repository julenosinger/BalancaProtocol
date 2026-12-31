'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const {execFileSync:exec}=require('node:child_process')
const {gunzipSync}=require('node:zlib')
const {sha}=require('../audit/seal.cjs')
const {stage,members}=require('./stage-package.cjs')
function workspace(t){
 const root=fs.mkdtempSync(p.join(fs.realpathSync.native(os.tmpdir()),'stage-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 return root
}
test('offline intake of a clean rebuild, no activation and no overwrite',t=>{
 const dir=workspace(t),out=p.join(dir,'assembly'),seed=p.join(dir,'seed')
 const tree=p.resolve(__dirname,'../../..')
 const opts={cwd:tree,stdio:'pipe',timeout:120000}
 exec(process.execPath,[p.join(__dirname,'readers.cjs'),seed],opts)
 const reference=p.join(seed,'archive02.json')
 const digest=file=>sha(fs.readFileSync(file))
 exec('bash',[p.join(__dirname,'release.sh'),out,reference,digest(reference)],opts)
 const file=out+'.tar.gz',pin=digest(file),sums=digest(p.join(out,'SHA256SUMS'))
 const commit=exec('git',['rev-parse','HEAD'],opts).toString().trim()
 const clean=fs.readdirSync(dir)
 for(const args of [['0'.repeat(64),sums,commit],[pin,'0'.repeat(64),commit],[pin,sums,'0'.repeat(40)]]){
  a.throws(()=>stage(file,dir,...args))
  a.deepEqual(fs.readdirSync(dir),clean)
 }
 const one=stage(file,dir,pin,sums,commit),two=stage(file,dir,pin,sums,commit)
 a.notEqual(one.root,two.root)
 a.equal(one.started,false)
 for(const x of [one,two]){
  a.equal(digest(p.join(x.root,'SHA256SUMS')),sums)
  a.equal(fs.statSync(p.join(x.root,'release.json')).mode&0o777,0o400)
  a.equal(x.commit,commit)
  exec('diff',['-qr',out,x.root],opts)
 }
})
test('reject link objects, extra members, traversal, damaged headers and short tar trailers',t=>{
 const dir=workspace(t)
 fs.writeFileSync(p.join(dir,'SHA256SUMS'),'unit')
 const tar=()=>exec('tar',['--format=gnu','--mtime=@0','--owner=0','--group=0','--numeric-owner','-czf','-','.'],{cwd:dir})
 const bytes=gunzipSync(tar())
 a.equal(members(bytes).size,1)
 a.throws(()=>members(bytes.subarray(0,1536)))
 const bad=Buffer.from(bytes)
 bad[516]^=1
 a.throws(()=>members(bad),/CHECKSUM/)
 function renamed(name){
  const buf=Buffer.from(bytes),h=buf.subarray(512,1024)
  h.fill(0,0,100)
  h.write(name,0,'ascii')
  h.fill(32,148,156)
  h.write(h.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148,'ascii')
  return buf
 }
 for(const name of ['../escape','./../escape','/root','./.','./a//b','./unseen/member'])
  a.throws(()=>members(renamed(name)))
 fs.symlinkSync('SHA256SUMS',p.join(dir,'link'))
 a.throws(()=>members(gunzipSync(tar())),/TYPE/)
 fs.unlinkSync(p.join(dir,'link'))
 fs.mkdirSync(p.join(dir,'surplus'))
 a.throws(()=>members(gunzipSync(tar())),/UNLISTED_DIR/)
})
