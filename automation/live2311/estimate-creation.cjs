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
  'eth_getTransactionCount','eth_call','eth_simulateV1'])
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
  const pending=[]
  const rpc=pair.map(({call,host})=>(method,params)=>{
    const task=(async()=>{
    try{
      const x=await call(method,params)
      if(method==='eth_estimateGas')row.estimates[host]={gas:qty(x).toString()}
      return x
    }catch(e){
      if(method==='eth_estimateGas')row.estimates[host]={error:reason(e)}
      throw e
    }
    })()
    pending.push(task)
    return task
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
  if(!row.quote)await Promise.allSettled(pending)
  if(!row.quote)await Promise.allSettled(rpc.map((f,i)=>row.estimates[pair[i].host]?null:f('eth_estimateGas',[tx])))
  return row
}
// Optional eth_simulateV1 rehearsal per provider (Geth eth namespace). One
// ephemeral block, no block or state overrides. This cannot validate funding,
// live roles, replay protection or fees. Never export fictional tx hashes.
async function sequence(p,provider){
  const {host,call}=provider
  const out={host,kind:'SIMULATION_ONLY',priced:false}
  try{
    const parent=await call('eth_getBlockByNumber',['latest',false])
    out.parentBlock=qty(parent.number).toString()
    if(!/^0x[a-fA-F0-9]{64}$/.test(parent.hash))throw Error('INVALID_PARENT')
    out.parentHash=parent.hash
    const {deployer}=p.roles
    const nonce=await call('eth_getTransactionCount',[deployer,parent.number])
    if(qty(nonce)!==0n)throw Error('FIXTURE_NONCE_COLLISION')
    const calls=p.actions.map(a=>({
      from:deployer,...(a.to?{to:a.to}:{}),nonce:'0x'+a.nonce.toString(16),value:'0x0',data:a.data
    }))
    const results=await call('eth_simulateV1',[{blockStateCalls:[{calls}]},parent.number])
    if(!Array.isArray(results)||results.length!==1||results[0].parentHash!==out.parentHash||
       results[0].calls?.length!==4)throw Error('SEQUENCE_MISMATCH')
    const E=require('../../vault/node_modules/ethers')
    const items=results[0].calls
    out.observations=items.map((s,i)=>{
      const name=p.actions[i].name,good=s.status==='0x1'&&!s.error
      const step={name,gasUsed:qty(s.gasUsed).toString(),succeeded:good}
      if(!good)step.reason=reason(s.error)
      if(good&&i<3){
        const bytes=E.dataLength(s.returnData)
        step.runtimeBytes=bytes
        step.expectedSize=bytes===p.hashes[name].runtimeBytes
      }
      return step
    })
    if(out.observations.some(x=>!x.succeeded))throw Error('SIMULATED_REVERT')
    if(out.observations.some(x=>x.expectedSize===false))throw Error('RUNTIME_SIZE_MISMATCH')
    const {controller,market,mandate,inert}=p.profile
    const expected=E.id('Activated(address,address,address)')
    const logs=(items[3].logs||[]).filter(x=>x.address?.toLowerCase()===controller.toLowerCase()&&x.topics?.[0]===expected)
    const word=addr=>E.zeroPadValue(addr,32).toLowerCase()
    if(logs.length!==1||logs[0].topics.length!==3||logs[0].topics[1]!==word(market)||
       logs[0].topics[2]!==word(mandate)||logs[0].data!==word(inert))throw Error('ACTIVATION_EVENT_MISMATCH')
    out.status='SIMULATED_ONLY'
  }catch(e){out.status=reason(e)}
  return out
}
async function measure(chain,make=reader,simulate=false,revised=false){
  const planner=revised?require('./ceremony2311a.cjs'):{ceremony,fixture}
  const p=planner.ceremony(planner.fixture(chain))
  const providers=await Promise.all(sources[chain].map(async url=>{
    const call=make(url)
    return {host:new URL(url).hostname,call,...await inspect(chain,call,p.profile.market)}
  }))
  const pair=providers.filter(x=>x.ok).slice(0,2)
  const actions=[]
  // Avoid back-to-back fee-history bursts on the shared testnet gateway.
  const pace=()=>make===reader?new Promise(resolve=>setTimeout(resolve,1600)):null
  for(const action of p.actions.slice(0,2)){
    await pace()
    actions.push(await observe(chain,action,pair))
  }
  if(simulate)await pace()
  // Constructor calls treasury(), guardian(), base() and usd() on the fresh
  // market. A coincidental contract at this synthetic address is not trusted.
  actions.push({name:'AtomicMandate',dataHash:p.actions[2].dataHash,
    status:pair.some(x=>x.marketPresent)?'UNVERIFIED_MARKET_COLLISION':'REQUIRES_DEPLOYED_NEW_MARKET'})
  actions.push({name:'activate',dataHash:p.actions[3].dataHash,status:'REQUIRES_THREE_VERIFIED_DEPLOYMENTS'})
  const simulations=simulate?await Promise.all(pair.map(x=>sequence(p,x))):undefined
  return {chain,simulations,observedAt:new Date().toISOString(),manifestHash:p.manifestHash,
    syntheticFrom:p.roles.deployer,providers:providers.map(({call,...safe})=>safe),actions}
}
async function main(){
  const simulate=process.argv.includes('--simulate-sequence')
  const results=await Promise.all([99901,99801].map(chain=>measure(chain,reader,simulate,process.argv.includes('--2311a'))))
  const report={status:'SYNTHETIC_CREATION_ESTIMATES_ONLY',authorization:null,budget:null,
    prerequisites:['Rebuild with real approved roles, dedicated margin account, approved price parameters and verified wallet nonce.',
      'Measure each creation again on two live providers using the actual deployer and calldata.',
      'Check available balance against a separately authorized cap before signing each action.',
      'Confirm each deployment final and verify code and bindings before estimating dependent actions.'],results}
  process.stdout.write(JSON.stringify(report,(k,x)=>typeof x==='bigint'?x.toString():x,2)+'\n')
}
if(require.main===module)main().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={reader,measure}
