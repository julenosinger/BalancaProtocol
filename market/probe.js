'use strict'
const {session}=require('./session')
const {SCALE}=require('./sources')
async function probe(env, asset, post) {
  const reader=session({post})
  const snapshot=await reader.read(env,asset)
  const report=snapshot({side:'sell',size:SCALE})
  console.log(JSON.stringify(report,(_,v)=>typeof v==='bigint'?v.toString():v,2))
  if (['book','context','rpc'].some(key=>!report.observed[key].value)) process.exitCode=1
}
if (require.main===module) probe(process.argv[2],process.argv[3]).catch(e=>{
  console.error(e.message)
  process.exitCode=1
})
module.exports=probe
