'use strict'
// Applied only in build2312's disposable tree after the original 2311C patch.
const fs=require('node:fs')
function edit(file,from,to){
 const p='vault/'+file
 const v=fs.readFileSync(p,'utf8')
 if(v.split(from).length!==2)throw Error('SOURCE_DRIFT '+p)
 fs.writeFileSync(p,v.replace(from,()=>to))
}
const route='intent-route239.cjs'
edit(route,'if(c&&!document.hidden)pricing(c)','if(c&&!document.hidden&&early&&!usedEarly)pricing(c)')
edit(route,'const initial=pre?await early.start:null',[
 'const initial=pre?await early.start:null',
 " if(signal?.aborted)throw Error('OBSOLETE')",
 " if(pre&&!initial)throw Error('QUOTE_TIMEOUT')"
].join('\n'))
// A plan can still use the exact C approval, gas, nonce, review and journal path.
edit('renew2311a.cjs',"put($('deskRiskText'),say('Check V5 quote','Confira a cotação V5'))",[
 "require('./draft2312.cjs').attach({$,state,config,say,route,estimate,canReview})",
 "   put($('deskRiskText'),say('Combine drafts','Unir rascunhos'))"
].join('\n'))
edit('public-lp2311.json','prommx-2311-preview','prommx-2312-preview')
edit('rpc2311c.cjs',"'eth_feeHistory','eth_maxPriorityFeePerGas'","'eth_getTransactionCount','eth_getStorageAt','eth_feeHistory','eth_maxPriorityFeePerGas'")
const lp='lp2311-model.cjs'
const source=fs.readFileSync('vault/'+lp,'utf8')
const old=source.match(/function readers\(\)\{[^]*?\n\}/)[0]
if(!old.includes('return V.rpc.map')||!old.includes('return json.result'))throw Error('LP_READERS')
edit(lp,old,[
 'function readers(){',
 " const rpc=require('./rpc2311c.cjs')",
 ' let id=0',
 " return ['https://elysium.drpc.org',V.rpc[0]].map(url=>async(method,params=[])=>",
 "  (await rpc.request(url,{jsonrpc:'2.0',id:++id,method,params})).result)",
 '}'
].join('\n'))
