'use strict'
// No listener. The paired runner invokes this once after the closing block check.
// It has no access to the order book of issued offers, wallet or transport.
const {price}=require('./read02.cjs')
const url='https://private.invalid/intent/fees'
function bind02(input,extra=null){
 const closed=structuredClone({input,extra})
 let used=false
 return request=>{
  const reply=(status,data)=>Response.json(data,{status,headers:{'cache-control':'no-store'}})
  if(used)return reply(409,{error:'CONSUMED'})
  used=true
  if(!(request instanceof Request)||request.method!=='GET'||request.url!==url||
    request.credentials!=='omit'||request.body!==null||request.signal.aborted||[...request.headers].length)
    return reply(403,{error:'LAB_ONLY'})
  try{
   const {input:x,extra:rows}=closed
   if(!Number.isSafeInteger(x.block.number)||!Array.isArray(x.providers)||!Array.isArray(x.prices)||
      (rows!==null&&!Array.isArray(rows)))throw Error()
   const a=price({...x,now:Date.now()},rows)
   const {feeSell,feeBuy,gasSell,gasBuy,blockNumber}=a
   if(a.scope!=='READ_ONLY_02'||a.chain!==99901||blockNumber!==x.block.number||
      a.executable!==false||a.maySign!==false||a.writes!==0||a.certified!==0||a.deploymentAllowed!==false||
      ![feeSell,feeBuy,gasSell,gasBuy].every(v=>typeof v==='string'&&/^[1-9][0-9]*$/.test(v)))throw Error()
   return reply(200,{scope:a.scope,chain:99901,blockNumber,feeSell,feeBuy,gasSell,gasBuy,
    writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false})
  }catch{return reply(409,{error:'UNVERIFIED'})}
 }
}
module.exports={bind02,url}
function build(){
 const src=require('node:fs').readFileSync(require.resolve('./paired02.cjs'),'utf8')
 const tag="mark('READ_ONLY_MATCH')"
 if(src.split(tag).length!==2||require('node:crypto').createHash('sha256').update(src).digest('hex')!==
   '06672e9fb8bd53542f872725646b82cdf19c2f3e3a39ebd7797803af29ea357b')throw Error('PIN')
 return src.replace(tag,`mark('LAB_HTTP')
   check(extended!==null,'CONTINUITY')
   const response=lab.bind02({...funds,block:b,prices,providers:['PUBLICNODE','DRPC']},extended)(new Request(lab.url,{credentials:'omit'}))
   check(response.status===200&&response.headers.get('cache-control')==='no-store'&&
    require('node:util').isDeepStrictEqual(await response.json(),result),'PROJECTION')
   console.log('PROJECTION_02 MATCH_WRAPPED_PRICE READ_ONLY HANDLER=false')
   `+tag)
}
if(require.main===module){
 if(process.argv.length!==3||process.argv[2]!=='continuation')throw Error('MODE')
 new Function('require','module','lab',build())(require,module,module.exports)
}
