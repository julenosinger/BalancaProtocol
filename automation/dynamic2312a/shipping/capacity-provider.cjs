'use strict'
// Build separately from the Cloudflare payloads, for the dedicated provider.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {buildSync}=require('../../../vault/node_modules/esbuild')
const {projects}=require('./capacity-build.cjs')
function compile(){
 const {scopes}=projects()
 const accounts=Object.fromEntries(Object.entries(scopes).map(([k,v])=>[k,v.roles.account]))
 const raw=fs.readFileSync(path.join(__dirname,'../history.mjs'))
 a.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),'fac9120ae5264ef69506daab6acab81ea6ee7139')
 const src=raw.toString(),start=src.indexOf('const feeds='),end=src.indexOf('function bind(channel)')
 a.ok(start>0&&end>start)
 const name='history-provider.mjs'
 const source=fs.readFileSync(path.join(__dirname,name),'utf8')+'\n'+src.slice(start,end)
 const body=buildSync({stdin:{sourcefile:name,contents:source,resolveDir:__dirname},
  bundle:true,format:'esm',platform:'node',target:'node22',write:false,
  define:{APPROVED_ACCOUNTS:JSON.stringify(accounts),ARCHIVE_ACCOUNTS:JSON.stringify(accounts)}}).outputFiles[0].text
 a.ok(body.includes('createProvider')&&body.includes('HISTORY_RANGE')&&body.includes('PROMMX2312A_BIND_V1'))
 a.ok(!/\.listen\(|process\.env|BEGIN PRIVATE KEY|signTransaction|eth_send/.test(body))
 return {[name]:body}
}
function build(dir){
 const files=compile()
 for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(dir,name),data,{flag:'wx'})
 return Object.keys(files)
}
module.exports={build,compile}
if(require.main===module)build(process.argv[2])
