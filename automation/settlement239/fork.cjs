'use strict'
// Forge runs entirely against a read-only RPC snapshot. The disconnected
// random wallet never receives a transaction provider. Do not print calldata.
const E=require('../../vault/node_modules/ethers'),assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const codec=require('../../vault/intent239.cjs')
const art=require('../v5/out/IntentSettlement239.sol/IntentSettlement239.json')
const {mainnet:p}=require('../v5/runtime234.cjs').plans()
const {messages}=require('../v5/typed.cjs')
const abis=require('../v5/compiler232.json')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const origin='https://prommx-237-preview.julenosinger.workers.dev'
async function run(rpc,original,waitMs){
 const owner=E.Wallet.createRandom(),maker=E.Wallet.createRandom().address
 const init=E.concat([art.bytecode.object,new E.Interface(art.abi).encodeDeploy([p.amm])])
 const router=E.getCreate2Address(maker,E.ZeroHash,E.keccak256(init))
 const c={chain:p.chain,router,implementation:E.getCreateAddress({from:router,nonce:1}),
  amm:p.amm,tokens:p.tokens,maxSize:p.limits.maxSize,executorFees:['0','0']}
 const now=Math.floor(Date.now()/1000)
 const size=original?2000000000000000n:500000000000000n
 const i=codec.terms(c,owner.address,{size,buy:false,budget:size,minOut:original?139328n:30000n,maxPoolFee:200n},
  {timestamp:now,paused:false,nonce:0,marketNonce:0})
 const {domain,digest}=codec.encode(c,i)
 const before=Date.now()
 await sleep(waitMs)
 const decisionMs=Date.now()-before
 const signature=await owner.signTypedData(domain,codec.types,i)
 assert.equal(codec.verify(c,{intent:i,signature}),digest)
 const started=Date.now(),res=await fetch(origin+'/api/v5/quote',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({chain:p.chain,planHash:p.planHash,trader:i.trader,buy:false,size:i.size}),signal:AbortSignal.timeout(24000)})
 const b=await res.json()
 if(!res.ok){console.log('FORK_UPSTREAM',b.error,b.stage,b.role);return false}
 const remaining=b.expires-Date.now(),height=Number(b.block.number)
 assert(b.method==='swapAtomic'&&b.publicGrant&&b.chain===99901&&b.planHash===p.planHash)
 assert(b.order.trader===i.trader&&!b.order.buy&&String(b.order.size)===i.size)
 assert(BigInt(b.order.minOut)>0n&&BigInt(b.order.maxIn)===size)
 assert(remaining>0)
 const ref=await rpc.getBlock(height)
 assert(ref.hash===b.block.hash&&b.order.anchor===ref.parentHash&&height-1===Number(b.order.height))
 assert(ref.timestamp>=now&&ref.timestamp<=Number(b.order.deadline))
 const independent=new E.JsonRpcProvider('https://elysium-rpc.publicnode.com',p.chain,{batchMaxCount:1})
 try{
  assert.notEqual(new URL(p.rpc).hostname,'elysium-rpc.publicnode.com')
  const [again,parent]=await Promise.all([independent.getBlock(height),independent.getBlock(height-1)])
  assert.equal(again.hash,ref.hash)
  assert.equal(again.parentHash,ref.parentHash)
  assert.equal(parent.hash,ref.parentHash)
  console.log('FORK_PARENT_VERIFIED',height-1,parent.hash)
 }finally{independent.destroy()}
 const market=new E.Contract(p.amm,abis.AtomicAMM.abi,rpc),mandate=new E.Contract(p.mandate,abis.AtomicMandate.abi,rpc)
 const state={marketId:p.genesis.marketId}
 await Promise.all(['roleEpoch','epoch','operator','expiry','maxOrder','lastObservation'].map(async k=>{
  state[k]=await (k==='roleEpoch'?market:mandate)[k]({blockTag:height})
 }))
 const proof=messages(p,b.order,b.pair,b.prices,state)
 const roles=['witness','reconciler','reporter','verifier']
 for(const [index,k] of roles.entries()){
  const t=proof[k]
  assert.equal(E.verifyTypedData(t.domain,t.types,t.value,b.signatures[index]),p.roles[k])
 }
 assert(new Set(b.signatures).size===4)
 const local=new E.Interface(art.abi).encodeFunctionData('execute',[i,signature,b.order,b.pair,b.prices,b.signatures])
 console.log('FORK_PIN',JSON.stringify({original,decisionMs,size:i.size,minimum:i.minOut,offered:String(b.order.minOut),height,hash:ref.hash,anchor:ref.parentHash,priceTime:b.prices.feed.time,orderDeadline:b.order.deadline,
  timestamp:ref.timestamp,authorization:digest,trader:i.trader,remainingAtResponse:remaining,verified:roles.length,msToValidation:Date.now()-started}))
 const args=['test','--use','0.8.30','--match-contract','Fork239','--fork-url',p.rpc,'--fork-block-number',String(height),'-vvvv']
 const r=spawnSync('forge',args,{cwd:'automation/v5',encoding:'utf8',timeout:140000,maxBuffer:25000000,
  env:{...process.env,NO_COLOR:'1',FORK_BUDGET:i.size,FORK_MIN:i.minOut,FORK_OFFER:String(b.order.minOut),PIN_HEIGHT:String(height),PIN_PARENT:ref.parentHash,MARKET:p.amm,MARKET_CODE:p.expectedRuntime.amm,
   DISPOSABLE:owner.address,MAKER:maker,ROUTER:router,TRADER:i.trader,CALLDATA_LOCAL:local}})
 const lines=(r.stdout+'\n'+r.stderr).split('\n')
 for(const line of lines.filter(x=>/PinnedFill|RefusedLimit|\[FAIL|\[PASS|Error:|Revert\]|error \(|assertion failed|Suite result|failed to get/.test(x)).slice(-14))
  console.log('FORK_RESULT',line.replace(/0x[0-9a-fA-F]{66,}/g,'[omitted]').slice(0,310))
 assert.equal(r.status,0,'Fork replay failed')
 const accepted=BigInt(b.order.minOut)>=BigInt(i.minOut)
 assert(accepted||original)
 assert(lines.some(l=>l.includes(accepted?'emit PinnedFill':'emit RefusedLimit')))
 return true
}
async function main(){
 const rpc=new E.JsonRpcProvider(p.rpc,p.chain,{batchMaxCount:1})
 try{
  for(const original of [false,true]){
   let complete=false
   for(let attempt=0;attempt<2;attempt++){
   const wait=require('../../vault/review235.cjs').candleWait()
   if(wait)await sleep(wait)
   if(await run(rpc,original,original?0:120000)){complete=true;break}
   if(!attempt)await sleep(19000)
  }
   if(!complete)throw Error('No current bundle available')
  }
 }finally{rpc.destroy()}
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,170),e.stack.split('\n').slice(1,3).map(l=>l.slice(0,110)));process.exit(1)})
