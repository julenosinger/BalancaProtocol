'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {transformSync}=require('../../vault/node_modules/esbuild')
const {prepare,changes,imports}=require('./adapt.cjs')
const stage=require('../live2312a/stage.cjs')
const old=require('../live2311/stage-executor.cjs')
const spec=stage.changes(old.changes)
const rpc=spec.core.find(([,v])=>v.includes('await governor.start(pause)'))[1]
const quote=old.changes[1][0]
const send='await fetch(url,signedBody)'
const info="const r=await fetch('https://api.hyperliquid.xyz/info',{})"
const stub=[rpc,'body:payload})}catch(e){throw e}',quote,info,send].join('\n')
test('staging rejects wrong hashes and missing or ambiguous read sites',()=>{
 a.throws(()=>prepare('changed','changed'),/EXECUTOR_SOURCE_DRIFT/)
 for(const v of [rpc,quote,stub+rpc,stub+quote,stub+info,stub.replace(info,'')])a.throws(()=>stage.edits(v,changes()),/SOURCE_DRIFT/)
})
test('stage passes the same batch to the probe, controls only reads and captures the unsigned header',()=>{
 const text=stage.edits(stub,changes())
 a.ok(text.includes('await governor.start(pause,batch)'))
 a.equal(text.split('await read2312a(').length,3)
 a.equal(text.split('books.rememberHead(b,t.frame)').length,2)
 a.ok(text.includes(quote+"\n  if(mode2312())books.rememberHead(b,t.frame)"))
 a.ok(text.endsWith(send))
 a.ok(imports.includes('envBudget2312a.RPC_CAPACITY'))
 transformSync(imports+'async function sample(){let res;\n'+text+'\n}',{format:'esm',target:'es2022'})
})
