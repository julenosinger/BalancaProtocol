'use strict'
const E=require('../../vault/node_modules/ethers'),assert=require('node:assert/strict')
const {mainnet:p}=require('../v5/runtime234.cjs').plans()
const plan=require('../activation239/plan-99901.json')
const executor=require('../activation239/executor-99901.json')
const {verifyWrap,wrapper,erc}=require('../../vault/operations.cjs')
const c=require('../../multi/registry.js').get('mainnet')
const client=url=>new E.JsonRpcProvider(url,p.chain,{batchMaxCount:1,cacheTimeout:-1})
const rpcs=['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz'].map(client)
const out=(s,x)=>console.log(s,JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v))
const domain='https://prommx-237-preview.julenosinger.workers.dev'
async function main(){
 const h=Math.min(...await Promise.all(rpcs.map(x=>x.getBlockNumber())))
 const rows=await Promise.all(rpcs.map(async rpc=>{
  const raw=(m,params)=>rpc.send(m,params)
  assert.equal(+(await rpc.send('eth_chainId',[])),99901)
  const block=await rpc.getBlock(h)
  const wrapperImpl=await verifyWrap({c,base:{token:p.tokens[0]},raw},E.toQuantity(h))
  const usdCode=E.keccak256(await rpc.getCode(p.tokens[1],h))
  const gasPrice=BigInt(await raw('eth_gasPrice',[]))
  const from='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
  const txHash='0x00513538cd80900d0639c38d0d03bfdd4b83ae63fa187d9e4b217a6b3f95a54b'
  const r=await rpc.getTransactionReceipt(txHash),t=await rpc.getTransaction(txHash)
  assert.equal(t.chainId,99901n)
  assert.equal(r.status,1)
  const canonical=await rpc.getBlock(r.blockNumber)
  assert.equal(canonical.hash,r.blockHash)
  assert.equal(canonical.transactions[r.index],txHash)
  const moves=r.logs.filter(l=>l.address===p.tokens[1]&&!l.removed).map(l=>wrapper.parseLog(l)).filter(l=>l?.name==='Transfer'&&l.args.to===from)
  const amount=moves.reduce((sum,l)=>sum+l.args.value,0n)
  const fin=await rpc.getBlock('finalized')
  out('CREDIT239',{txHash,usdc:p.tokens[1],amount,to:from,number:r.blockNumber,block:r.blockHash,finalized:fin.number,final:fin.number>=r.blockNumber,gas:r.fee,source:t.from})
  if(!amount)out('CREDIT_DIAG',r.logs.map(l=>[l.address,l.topics,l.data]))
  const addresses=[from,...["0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66","0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","0x003337e5FC6E292518Fe382F549ea3233e5Cc98a"]]
  const accounts=[]
  for(const owner of addresses){
    const [code,nonce,pending,hype,usdc,whype]=await Promise.all([rpc.getCode(owner,h),rpc.getTransactionCount(owner,h),rpc.getTransactionCount(owner,'pending'),rpc.getBalance(owner,h),...p.tokens.slice().reverse().map(t=>new E.Contract(t,erc,rpc).balanceOf(owner,{blockTag:h}))])
    accounts.push({owner,eoa:code==='0x',nonce,pending,hype,usdc,whype})
  }
  out('FUND239',{h,hash:block.hash,accounts})
  assert(amount>0n)
  // Estimate calls only, no signing or mutation on any network.
  const txs={wrap:{to:p.tokens[0],value:2800000000000000n,data:wrapper.encodeFunctionData('deposit',[])},
   unwrap:{to:p.tokens[0],data:wrapper.encodeFunctionData('withdraw',[1000000000000000n])},
   native:{to:executor.address,value:4000000000000000n},
   token:{to:p.tokens[1],data:new E.Interface(['function transfer(address,uint256) returns(bool)']).encodeFunctionData('transfer',[addresses[3],240000n])}}
  for(const [n,token] of p.tokens.entries())txs['approval'+n]={to:token,data:erc.encodeFunctionData('approve',[executor.address,n?250000n:3000000000000000n])}
  const estimates={}
  for(const [k,v] of Object.entries(txs)){
   try{estimates[k]=String(await rpc.estimateGas({from,...v}))}catch(e){estimates[k]=e.code}
  }
  const hash=(await rpc.getBlock(h)).hash
  assert.equal(hash,block.hash)
  return {h,hash,base:block.baseFeePerGas,gasPrice,wrapperImpl,usdCode,estimates}
 }))
 out('BUDGET239',rows)
 assert.equal(rows[0].hash,rows[1].hash)
 assert.equal(rows[0].usdCode,rows[1].usdCode)
 const read=async name=>{const r=await fetch(domain+'/api/v5/'+name+'?network=mainnet',{redirect:'error',signal:AbortSignal.timeout(18000)})
  const j=await r.json()
  if(name==='quorum')out('QUORUM239',{ok:r.ok,mode:j.mode,ready:j.ready,market:j.marketPolicy})
  if(name==='margin')out('MARGIN239',{ok:r.ok,free:j.free,used:j.used,account:j.account,agree:j.agree,keys:Object.keys(j).slice(0,25)})
  if(name==='live')out('LIVE239',{ok:r.ok,keys:Object.keys(j),ref:j.reference,t:j.tape?.context,ext:j.tape?.external,bid:j.tape?.book?.bids[0],ask:j.tape?.book?.asks[0],planHash:j.planHash,errors:j.tape?.errors})
 }
 await Promise.all(['quorum','margin','live'].map(read))
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,230),e.stack.split('\n').slice(1,3));process.exitCode=1}).finally(()=>rpcs.forEach(r=>r.destroy()))
