'use strict'
// Explicit lab-only binary. Never replace node_modules or silently downgrade a Worker.
const fs=require('node:fs'), path=require('node:path')
const {spawnSync}=require('node:child_process')
const {gunzipSync}=require('node:zlib')
const {check,sha,ancestry}=require('./seal.cjs')
const release='2026-12-27'
const assets={
  linux:['workerd-linux-64.gz',50270767,'6b76bad682c1b0be5609b00d54f7b79af3a5e5c4890642e5c2625d48c46c89d3'],
  win32:['workerd-windows-64.gz',39432273,'735e67eeb884ae77ab152d5d13e44081fd2c1a3f87f9e2fcb53be7c8ef6fff49']
}
function authenticate(bytes){
  check(process.arch==='x64'&&Object.hasOwn(assets,process.platform),'WORKERD')
  const [,size,pin]=assets[process.platform]
  check(bytes.length===size&&sha(bytes)===pin,'RUNTIME_HASH')
}
// The pinned CLI prints a separate V8 build line when build_info is available.
function versionMatches(stdout){
  const lines=stdout.trimEnd().split(/\r?\n/)
  return lines[0]==='workerd '+release&&
    (lines.length===1||lines.length===2&&/^v8 \d+\.\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?$/.test(lines[1]))
}
function prepare(root,dir){
  check(process.arch==='x64'&&Object.hasOwn(assets,process.platform),'WORKERD')
  const [name,size]=assets[process.platform]
  const archive=path.resolve(root,'runtime',name)
  ancestry(path.dirname(archive))
  ancestry(dir)
  const s=fs.lstatSync(archive)
  check(s.isFile()&&s.nlink===1&&s.size===size&&fs.realpathSync.native(archive)===archive,'RUNTIME_HASH')
  const bytes=fs.readFileSync(archive)
  authenticate(bytes)
  const bin=path.resolve(fs.mkdtempSync(path.join(dir,'bin-')),process.platform==='win32'?'verified-workerd.exe':'verified-workerd')
  const unzipped=gunzipSync(bytes,{maxOutputLength:256*1024*1024})
  fs.writeFileSync(bin,unzipped,{mode:0o700,flag:'wx'})
  check(sha(fs.readFileSync(bin))===sha(unzipped),'RUNTIME_HASH')
  const r=spawnSync(bin,['--version'],{encoding:'utf8',timeout:15000,windowsHide:true})
  check(!r.error&&r.status===0&&versionMatches(r.stdout),'RUNTIME_VERSION')
  return bin
}
// Load only from the caller's fresh, private scratch directory, before Miniflare.
function configure(root,dir,requested){
  check(!process.env.MINIFLARE_WORKERD_PATH&&!process.env.WORKERD_BINARY_PATH,'RUNTIME_ENV')
  if(!requested)return null
  process.env.MINIFLARE_WORKERD_PATH=prepare(root,dir)
  return release
}
module.exports={versionMatches,configure,authenticate,release,assets}
