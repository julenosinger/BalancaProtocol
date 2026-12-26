'use strict'
// Public attestation interoperability. No signing key, wallet or transaction method.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {mainnet:p,testnet}=require('../v5/runtime234.cjs').plans()
const {messages}=require('../v5/typed.cjs')
const art=require('../v5/compiler232.json')
const root='https://prommx-237-preview.julenosinger.workers.dev'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const provider=new E.JsonRpcProvider('https://elysium-rpc.publicnode.com',99901,{batchMaxCount:1,cacheTimeout:-1})
const amm=new E.Contract(p.amm,art.AtomicAMM.abi,provider),mandate=new E.Contract(p.mandate,art.AtomicMandate.abi,provider)
const tokenAbi=['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)']
const address=v=>E.getAddress(E.id(v).slice(-40))
async function main(){
 assert.equal((await provider.getNetwork()).chainId,99901n)
 for(const n of [p,testnet]){
  const q=await (await fetch(root+'/api/v5/quorum?network='+n.network)).json()
  console.log('IDENTITIES',n.chain,q.ready,q.members?.map(r=>[r.role,r.connected,r.match]),q.marketPolicy?.enabled)
 }
 for(const buy of [false,true]){
  // Counterfactual EIP-1167 route in the same form as traderFor(), no deployment.
  const factory=address('239 no deployment '+buy),owner=address('239 unsigned check '+buy)
  const impl=E.getCreateAddress({from:factory,nonce:1})
  const init=E.concat(['0x3d602d80600a3d3981f3363d3d373d3d3d363d73',impl,'0x5af43d82803e903d91602b57fd5bf3'])
  const trader=E.getCreate2Address(factory,E.zeroPadValue(owner,32),E.keccak256(init))
  const t=new E.Contract(p.tokens[Number(buy)],tokenAbi,provider)
  const checkpoint=await provider.getBlockNumber(), opts={blockTag:checkpoint}
  assert.equal(await provider.getCode(trader,checkpoint),'0x')
  assert.equal(await t.balanceOf(trader,opts),0n)
  assert.equal(await t.allowance(trader,p.amm,opts),0n)
  const size='500000000000000'
  for(let attempt=1;attempt<=3;attempt++){
  const pause=require('../../vault/review235.cjs').candleWait()
  if(pause)await wait(pause)
  const start=Date.now()
  const response=await fetch(root+'/api/v5/quote',{method:'POST',headers:{Origin:root,'Content-Type':'application/json'},
   signal:AbortSignal.timeout(24000),body:JSON.stringify({chain:p.chain,planHash:p.planHash,trader,buy,size})})
  const b=await response.json(),elapsed=Date.now()-start
  if(!response.ok){
   console.log('NO_PROOF',buy,attempt,b.role,b.stage,b.error,elapsed)
   if(attempt<3&&['CANDLE_ROLLOVER','SOURCE_IDENTITY','HYPER_RPC_UNAVAILABLE','BUSY','STALE_CANDLES','RPC_THROTTLED','L1_UNAVAILABLE'].includes(b.error)){
    await wait(19000);continue
   }
  }
  assert(response.ok,b.error)
  assert(b.publicGrant&&b.method==='swapAtomic'&&b.expires>Date.now()&&b.order.trader===trader&&b.order.buy===buy&&b.order.size===size)
  const until=b.expires-Date.now(),blockTag=Number(b.block.number),state={marketId:p.genesis.marketId}
  assert.equal((await provider.getBlock(blockTag)).hash,b.block.hash)
  for(const k of ['roleEpoch','epoch','operator','expiry','maxOrder','lastObservation'])
   state[k]=await (k==='roleEpoch'?amm:mandate)[k]({blockTag})
  const evidence=messages(p,b.order,b.pair,b.prices,state)
  const signers=['witness','reconciler','reporter','verifier'].map((role,index)=>{
   const t=evidence[role],who=E.verifyTypedData(t.domain,t.types,t.value,b.signatures[index])
   assert.equal(who,p.roles[role]);return who
  })
  assert.equal(new Set(signers).size,4)
  console.log('LIVE239',JSON.stringify({trader,checkpoint,buy,size,ms:elapsed,until,block:blockTag,signers,
   proofScope:evidence.scope,inputBalance:0,allowance:0,broadcasts:0}))
  break
  }
 }
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,180));process.exitCode=1}).finally(()=>provider.destroy())
