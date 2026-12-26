'use strict'
// Read-only Elysium simulation. Uses no signer, no transaction RPC method,
// no state overrides and no fabricated price or token allowance. An insufficient
// allowance is prepared only inside eth_simulateV1. An approved sale skips it.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {plans}=require('../v5/runtime234.cjs')
const {AtomicAMM,AtomicMandate}=require('../v5/compiler232.json')
const {messages}=require('../v5/typed.cjs')
const {erc}=require('../../vault/operations.cjs')
const a=new E.Interface(AtomicAMM.abi),m=new E.Interface(AtomicMandate.abi)
const root='https://prommx-237-preview.julenosinger.workers.dev'
async function simulate(direction,provider='kinetiq'){
 assert(['buy','sell'].includes(direction))
 const buy=direction==='buy',p=plans().mainnet
 const from=p.roles.treasury,token=p.tokens[buy?1:0],size='1000000000000000'
 const endpoint=provider==='publicnode'?'https://elysium-rpc.publicnode.com':p.rpc
 const post=async(url,body)=>{
  const res=await fetch(url,{method:'POST',body:JSON.stringify(body),credentials:'omit',redirect:'error',
   signal:AbortSignal.timeout(40000),headers:{'Content-Type':'application/json',Origin:root}})
  const o=await res.json()
  if(!res.ok)throw Error('HTTP '+res.status+' '+String(o.error).slice(0,64))
  return o
 }
 let id=0
 const read=async(method,...params)=>{
  assert(['eth_chainId','eth_call','eth_simulateV1','eth_getBlockByNumber'].includes(method))
  const i=++id,r=await post(endpoint,{method,params,id:i,jsonrpc:'2.0'})
  assert.equal(r.id,i)
  if(r.error)throw Error('Read RPC '+method+' '+r.error.code)
  return r.result
 }
 assert.equal(Number(await read('eth_chainId')),99901)
 const allowance={to:token,data:erc.encodeFunctionData('allowance',[from,p.amm])}
 const before=await read('eth_call',allowance,'latest')
 const start=Date.now()
 const pause=require('../../vault/review235.cjs').candleWait()
 if(pause)await new Promise(resolve=>setTimeout(resolve,pause))
 const proof=await post(root+'/api/v5/quote',{chain:p.chain,planHash:p.planHash,trader:from,buy,size})
 const elapsed=Date.now()-start
 const {order:o,pair,prices,signatures,block}=proof
 assert(proof.method==='swapAtomic'&&proof.planHash===p.planHash&&proof.chain===99901&&proof.publicGrant&&!proof.grant)
 assert(o.trader===from&&o.buy===buy&&o.size===size&&proof.expires>Date.now()&&signatures.length===4)
 const [input,output]=[o.maxIn,o.minOut].map(BigInt)
 const call=(to,iface,method,args=[])=>({from,to,data:iface.encodeFunctionData(method,args)})
 const ledger=()=>p.tokens.map(t=>call(p.amm,a,'ledger',[t]))
 const balances=()=>p.tokens.map(t=>call(t,erc,'balanceOf',[from]))
 const fields=['roleEpoch','epoch','operator','expiry','maxOrder','lastObservation','sequence','revision','nonces']
 const data=fields.map(k=>['roleEpoch','revision','nonces'].includes(k)?[p.amm,a,k,k==='nonces'?[from]:[]]:[p.mandate,m,k,[]])
 const needApproval=BigInt(before)<input
 const prep=needApproval?[...(BigInt(before)?[call(token,erc,'approve',[p.amm,0n])]:[]),call(token,erc,'approve',[p.amm,input])]:[]
 const calls=[...prep,call(p.amm,a,'swapAtomic',[o,pair,prices,signatures]),
  ...ledger(),...balances(),call(p.mandate,m,'sequence'),call(p.amm,a,'revision'),call(p.amm,a,'nonces',[from]),
  {from,...allowance}]
 // Use a recorded Elysium block interval. The RPC default advances 12s,
 // which may simulate inclusion past the signed deadline on this rollup.
 const head=await read('eth_getBlockByNumber','latest',false)
 const tag=E.toQuantity(BigInt(head.number)-1n)
 assert(BigInt(tag)>=BigInt(block.number)&&+head.timestamp<=Number(o.deadline)&&proof.expires>Date.now())
 const simulation=[{blockStateCalls:[{blockOverrides:{time:head.timestamp},calls:[...data.map(row=>call(...row)),...ledger(),...balances(),...calls]}],validation:false},tag]
 const [raw,canonical]=await Promise.all([read('eth_simulateV1',...simulation),read('eth_getBlockByNumber',block.number,false)])
 assert(canonical.hash===block.hash&&canonical.parentHash===o.anchor)
 const prior=await read('eth_getBlockByNumber',tag,false)
 assert.equal(prior.hash,head.parentHash)
 assert.equal(+raw[0].timestamp,+head.timestamp)
 assert.equal(+raw[0].number,+head.number)
 const rows=raw[0].calls
 assert.equal(rows.length,fields.length+4+calls.length)
 for(const [i,r] of rows.entries())if(BigInt(r.status)!==1n)throw Error('Simulation call '+i+' '+JSON.stringify(r.error).slice(0,130))
 const state={marketId:p.genesis.marketId}
 for(const [,iface,k] of data)state[k]=iface.decodeFunctionResult(k,rows.shift().returnData)[0]
 assert.equal(state.revision,BigInt(o.version))
 assert.equal(state.nonces,BigInt(o.nonce))
 assert.equal(state.sequence+1n,BigInt(o.sequence))
 const typed=messages(p,o,pair,prices,state)
 const roles=['witness','reconciler','reporter','verifier'].map((role,i)=>{
  const t=typed[role],who=E.verifyTypedData(t.domain,t.types,t.value,signatures[i])
  assert.equal(who,p.roles[role])
  return {role,who,digest:t.digest}
 })
 const snapshot=()=>({reserves:p.tokens.map(()=>a.decodeFunctionResult('ledger',rows.shift().returnData)[0]),
  wallet:p.tokens.map(()=>BigInt(rows.shift().returnData))})
 const initial=snapshot()
 const approvals=rows.splice(0,prep.length),swap=rows.shift(),after=snapshot()
 const [seq,revision,nonce,remaining]=rows.map(x=>BigInt(x.returnData))
 assert.equal(seq,state.sequence+1n);assert.equal(nonce,state.nonces+1n);assert.equal(revision,state.revision+6n)
 assert.equal(remaining,needApproval?0n:BigInt(before)-input)
 const logs=swap.logs.filter(l=>E.getAddress(l.address)===p.amm).map(l=>a.parseLog(l)).filter(Boolean)
 const names=logs.map(l=>l.name)
 for(const event of ['Checkpoint','AtomicTrade','Swap'])assert.equal(names.filter(n=>n===event).length,1)
 const settled=logs.find(l=>l.name==='Swap').args
 assert.equal(settled.trader,from);assert.equal(settled.id,swap.returnData)
 assert.equal(settled.quote.input,input);assert.equal(settled.quote.output,output)
 const base=BigInt(size),fee=settled.quote.fee
 assert.deepEqual(after.wallet,[initial.wallet[0]+(buy?base:-base),initial.wallet[1]+(buy?-input:output)])
 assert.deepEqual(after.reserves,[initial.reserves[0]+(buy?-base:base),initial.reserves[1]+(buy?input:-output)-fee])
 assert.equal(await read('eth_call',allowance,'latest'),before)
 return {type:'eth_simulateV1, no transaction',provider,chain:p.chain,trader:from,approvalToken:token,
  priorAllowance:BigInt(before),proofBlock:block.number,proofHash:block.hash,simulationBase:tag,baseHash:prior.hash,nextTimestamp:+head.timestamp,deadline:o.deadline,proofMs:elapsed,freeMargin:[pair.info.freeMargin,pair.read.freeMargin],
  roles,direction,size,input,output,fee,approvalSteps:prep.length,approvalGas:approvals.reduce((g,x)=>g+BigInt(x.gasUsed),0n),swapGas:BigInt(swap.gasUsed),initial,simulated:after,
  simulatedSequence:seq,simulatedRevision:revision,simulatedEvents:names,broadcasts:0}
}
if(require.main===module)simulate(...process.argv.slice(2)).then(x=>console.log(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,2)))
 .catch(e=>{console.error(e.message.slice(0,200),e.stack.split('\n').find(s=>s.includes('swap237a.public.cjs:')));process.exitCode=1})
module.exports={simulate}
