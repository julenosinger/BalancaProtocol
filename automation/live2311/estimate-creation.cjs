'use strict'
// Read-only RPC observations of synthetic unsigned creation data. Run after the
// pinned Foundry build. No input file, environment values, keys or send method.
const {ceremony,fixture}=require('./ceremony.cjs')
const {quote}=require('../../vault/gas2311.cjs')
const {config}=require('../../balances/common.js')
const sources={
  99901:['https://elysium-rpc.publicnode.com','https://elysium.drpc.org',config.mainnet.elysium],
  99801:[config.testnet.elysium,'https://rpc-elysium-testnet.t.conduit.xyz']
}
const reads=new Set(['eth_chainId','eth_getBlockByNumber','eth_blockNumber','eth_getBalance',
  'eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas','eth_estimateGas','eth_getCode',
  'eth_getTransactionCount','eth_call'])
function reason(err){
  if(err?.name==='TimeoutError')return 'TIMEOUT'
  const s=String(err?.message||'')
  if(/insufficient funds/i.test(s))return 'INSUFFICIENT_SYNTHETIC_BALANCE'
  if(/execution reverted/i.test(s))return 'REVERT'
  if(/too many requests|rate limit/i.test(s))return 'RPC_THROTTLED'
  if(/^[A-Z0-9_:-]{1,64}$/.test(s))return s
  if(Number.isSafeInteger(err?.code))return 'RPC_'+err.code
  return 'SOURCE_UNAVAILABLE'
}
function reader(url){
  let id=0
  return async(method,params=[])=>{
    if(!reads.has(method))throw Error('READ_ONLY')
    const request={method,params,id:++id,jsonrpc:'2.0'}
    const res=await fetch(url,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{'content-type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(10000)})
    if(!res.ok)throw Error('HTTP_'+res.status)
    const msg=await res.json()
    if(msg.id!==request.id||msg.jsonrpc!=='2.0')throw Error('BAD_RESPONSE')
    if(msg.error)throw Error(reason(msg.error))
    if(msg.result==null)throw Error('NO_RESULT')
    return msg.result
  }
}
function qty(x){
  if(typeof x!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(x))throw Error('BAD_QUANTITY')
  return BigInt(x)
}
async function inspect(chain,rpc,market){
  try{
    if(qty(await rpc('eth_chainId',[]))!==BigInt(chain))throw Error('CHAIN_ID')
    const code=await rpc('eth_getCode',[market,'latest'])
    if(typeof code!=='string'||!/^0x([0-9a-f]{2})*$/i.test(code))throw Error('BAD_CODE')
    return {ok:true,marketPresent:code!=='0x'}
  }catch(e){return {ok:false,error:reason(e)}}
}
async function observe(chain,action,pair){
  const row={name:action.name,dataHash:action.dataHash,estimates:{}}
  const tx={from:action.from,data:action.data,value:'0x0'}
  // Omit nonce. Each eth_estimateGas runs independently against real network
  // state, without committing earlier creations. No balance or code overrides.
  const rpc=pair.map(({call,host})=>async(method,params)=>{
    try{
      const x=await call(method,params)
      if(method==='eth_estimateGas')row.estimates[host]={gas:qty(x).toString()}
      return x
    }catch(e){
      if(method==='eth_estimateGas')row.estimates[host]={error:reason(e)}
      throw e
    }
  })
  if(rpc.length===2){
    try{
      const q=await quote({chain,rpc,tx})
      row.quote=q
      row.status='SYNTHETIC_PAIR_OBSERVATION'
    }catch(e){row.status=reason(e)}
  }else row.status=rpc.length?'SINGLE_SOURCE_UNVERIFIED':'NO_SOURCE'
  // Preserve raw diagnostics even if canonical block agreement failed before
  // estimation. A lone source is never a price, limit or authorization.
  if(!row.quote)await Promise.allSettled(rpc.map((f,i)=>row.estimates[pair[i].host]?null:f('eth_estimateGas',[tx])))
  return row
}
async function measure(chain,make=reader){
  const p=ceremony(fixture(chain))
  const providers=await Promise.all(sources[chain].map(async url=>{
    const call=make(url)
    return {host:new URL(url).hostname,call,...await inspect(chain,call,p.profile.market)}
  }))
  const pair=providers.filter(x=>x.ok).slice(0,2)
  const actions=[]
  for(const action of p.actions.slice(0,2))actions.push(await observe(chain,action,pair))
  // Constructor calls treasury(), guardian(), base() and usd() on the fresh
  // market. A coincidental contract at this synthetic address is not trusted.
  actions.push({name:'AtomicMandate',dataHash:p.actions[2].dataHash,
    status:pair.some(x=>x.marketPresent)?'UNVERIFIED_MARKET_COLLISION':'REQUIRES_DEPLOYED_NEW_MARKET'})
  actions.push({name:'activate',dataHash:p.actions[3].dataHash,status:'REQUIRES_THREE_VERIFIED_DEPLOYMENTS'})
  return {chain,observedAt:new Date().toISOString(),manifestHash:p.manifestHash,
    syntheticFrom:p.roles.deployer,providers:providers.map(({call,...safe})=>safe),actions}
}
async function main(){
  const results=await Promise.all([99901,99801].map(chain=>measure(chain)))
  const report={status:'SYNTHETIC_CREATION_ESTIMATES_ONLY',authorization:null,budget:null,
    prerequisites:['Rebuild with real approved roles, dedicated margin account, initial price and verified wallet nonce.',
      'Measure each creation again on two live providers using the actual deployer and calldata.',
      'Check available balance against a separately authorized cap before signing each action.',
      'Confirm each deployment final and verify code and bindings before estimating dependent actions.'],results}
  process.stdout.write(JSON.stringify(report,(k,x)=>typeof x==='bigint'?x.toString():x,2)+'\n')
}
if(require.main===module)main().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={reader,measure}
