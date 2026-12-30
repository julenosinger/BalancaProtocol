'use strict'
// Offline handoff reader. No remote access. Never load a Worker into Node.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {isDeepStrictEqual: same} = require('node:util')
const PIN = '86abcd55de210b5c290ac2c05f27a27d1256f4b699b5201b5874d3c69d935386'
const sha = b => createHash('sha256').update(b).digest('hex')
function check(ok,code='INTEGRITY'){
  if(!ok)throw new Error(code)
}
function exact(value,fields){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    same(Object.keys(value).sort(),[...fields].sort()),'SCHEMA')
}
function json(bytes){
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
}
function manifest(bytes){
  check(sha(bytes)===PIN,'MANIFEST')
  const m=json(bytes)
  check(m.consumers.length===14 && m.deployAllowed===false && m.targetChainId===99901)
  return m
}
function fingerprint(service,pairs){
  const ordered=[...pairs].sort(([a],[b])=>a<b?-1:a>b?1:0)
  check(new Set(ordered.map(([k])=>k)).size===ordered.length)
  return sha(JSON.stringify([service,ordered]))
}
// Disallow aliases, intermediate symlinks, hard links, non-regular files and path escapes.
// Recheck the path chain after reading. Consumers use only the verified in-memory bytes.
function ancestry(dir){
  const parts=[]
  for(let p=path.resolve(dir);;p=path.dirname(p)){
    const s=fs.lstatSync(p,{bigint:true})
    check(s.isDirectory()&&!s.isSymbolicLink()&&fs.realpathSync.native(p)===p,'PATH')
    parts.push([s.dev,s.ino])
    if(path.dirname(p)===p)return parts
  }
}
function read(root,file,hash){
  check(typeof file==='string'&&file.split('/').every(p=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(p)&&!p.endsWith('.')),'PATH')
  const f=path.resolve(root,file),dir=path.dirname(f),ids=ancestry(dir)
  const stamp=s=>{
    check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size<=33554432n,'PATH')
    return [s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs]
  }
  const before=stamp(fs.lstatSync(f,{bigint:true}))
  check(fs.realpathSync.native(f)===f,'PATH')
  const fd=fs.openSync(f,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
  try{
    const verify=()=>check(same(before,stamp(fs.fstatSync(fd,{bigint:true}))),'REPLACED')
    verify()
    const bytes=fs.readFileSync(fd)
    verify()
    check(same(before,stamp(fs.lstatSync(f,{bigint:true})))&&same(ids,ancestry(dir))&&
      fs.realpathSync.native(f)===f&&BigInt(bytes.length)===before[2],'REPLACED')
    if(hash!==undefined)check(sha(bytes)===hash,'HASH')
    return bytes
  }finally{fs.closeSync(fd)}
}
function members(root,dir,names){
  const p=path.resolve(root,dir)
  ancestry(p)
  check(same(fs.readdirSync(p).sort(),[...names].sort()),'MEMBERS')
}
function route(c,lib){
  return {service:c.service,entry:c.entry,modules:[
    c.entry,...Object.keys(c.originals).filter(x=>x!==c.entry),'guarded.mjs'
  ].map(f=>({
    virtualPath:c.service+'/'+f,
    diskPath:f==='guarded.mjs'?'library.mjs':'consumers/'+c.service+'/'+(f===c.transform?'main.mjs':f),
    sha256:f==='guarded.mjs'?lib:f===c.transform?c.candidateMainSha256:c.originals[f]
  }))}
}
function profile(i){
  check(Number.isInteger(i)&&i>=0&&i<14)
  const proof=i>=6,chain=i>1&&i%2?99801:99901
  const role=i===0?'reader':i===1?'executor':i<4?'automation':i<6?'oracle':
    ['reporter','witness','reconciler','verifier'][Math.floor((i-6)/2)]
  const [entry,method]=proof?['V5Read','sample']:i===1?['Price2312A','fetch']:
    i===2||i===5?['V5Coordinator','check']:[null,i===4?'sample':'fetch']
  return {chain,role,entry,method}
}
function seal(root){
  const m=manifest(read(root,'expected-modules.json')),p=path.resolve(root,'lab/prepared')
  const lib=m.preparedSha256['library.mjs']
  const map=json(read(p,'entrypoints.json'))
  check(same(map,m.consumers.map(c=>route(c,lib))),'ENTRY_MAP')
  const names=m.consumers.map(c=>c.service)
  for(const f of ['sealed','lab/prepared/originals','lab/prepared/consumers'])members(root,f,names)
  const controller=read(p,'capacity.mjs',m.preparedSha256['capacity.mjs'])
  for(const [f,h] of Object.entries(m.preparedSha256))read(p,f,h)
  for(const [f,h] of Object.entries(m.inputSha256))read(root,'lab/'+f,h)
  let count=0
  const workers=m.consumers.map((c,i)=>{
    const files=Object.keys(c.originals)
    for(const top of ['sealed/','lab/prepared/originals/']){
      members(root,top+c.service,files)
      for(const f of files) read(root,top+c.service+'/'+f,c.originals[f])
    }
    count+=files.length
    const expected=files.map(f=>f===c.transform?'main.mjs':f)
    members(p,'consumers/'+c.service,expected)
    const pairs=[]
    const modules=map[i].modules.map(item=>{
      const bytes=read(p,item.diskPath,item.sha256)
      const name=item.virtualPath.split('/')[1]
      pairs.push([name===c.transform?'main.mjs':name,sha(bytes)])
      return {type:'ESModule',path:item.virtualPath,contents:bytes}
    })
    check(fingerprint(c.service,pairs)===c.compositionSha256,'COMPOSITION')
    check(modules[0].path===c.service+'/'+c.entry)
    if(c.entry!==c.transform)check(modules[0].contents.includes('./'+c.transform),'ENTRY_LINK')
    return {name:c.service,modules,compatibilityDate:c.compatibilityDate,
      compatibilityFlags:i>=6?[...new Set([...c.compatibilityFlags,'nodejs_als'])]:c.compatibilityFlags}
  })
  check(count===17&&new Set(names).size===14)
  return {m,workers,controller}
}
module.exports={ancestry,sha,check,exact,json,read,manifest,profile,fingerprint,route,seal,PIN}
