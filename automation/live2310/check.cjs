'use strict'
// Public Mainnet audit only. No provider signer, wallet, scheduler or private services.
// Output excludes calldata, signatures and error bodies. All token units are integers.
const fs = require('node:fs')
const {isDeepStrictEqual} = require('node:util')
const E = require('../../vault/node_modules/ethers')
const {iface,erc,predict,encode} = require('../../vault/intent239.cjs')
const c = require('../live239/release.json')
const pin = require('../v5/tokens23.cjs').resolve(99901)
const plan = require('../v5/mainnet-history234.json')
const a = require('../v5/compiler232.json')
const amm = new E.Interface(a.AtomicAMM.abi)
const mandate = new E.Interface(a.AtomicMandate.abi)
const proofs = new E.Interface(a.AtomicProofs.abi)
const trader = new E.Interface(['function factory() view returns(address)','function pool() view returns(address)'])
const execute = new E.Interface([{
  type:'function',name:'execute',stateMutability:'nonpayable',outputs:[{type:'bytes32'}],
  inputs:[...JSON.parse(iface.getFunction('validate').format('json')).inputs,
    ...a.AtomicAMM.abi.find(x=>x.type==='function' && x.name==='swapAtomic').inputs]
}])
const hash = '0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b'
const cap = 1420000n * 507000000n
const methods = new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getStorageAt',
  'eth_getBalance','eth_call','eth_getTransactionCount','eth_getTransactionReceipt','eth_getTransactionByHash'])
const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms))
const json = (x,n)=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,n)
const emit = (k,v)=>console.log('CHECK2310',k,json(v))
const valid = (ok,code)=>{if(!ok)throw Error(code)}
const addr = E.getAddress
const obj = async x=>Object.fromEntries(await Promise.all(Object.entries(x).map(async([k,p])=>[k,await p])))
const Q = E.toQuantity
function rpc(name, url){
  let serial=0, active=0, attempts=0
  const queue=[]
  const read=async(method,params=[])=>{
    valid(methods.has(method),'UNSUPPORTED_READ')
    if(active>=3)await new Promise(resolve=>queue.push(resolve))
    else active++
    try{
      for(let k=0;k<4;k++){
        const id=++serial
        let reason='NETWORK'
        try{
          const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
            headers:{'content-type':'application/json'},body:JSON.stringify({id,jsonrpc:'2.0',method,params})})
          if(!r.ok){reason='HTTP_'+r.status;await r.body?.cancel()}
          else{
            const x=await r.json()
            if(x.id===id && x.jsonrpc==='2.0' && !x.error && x.result!=null)return x.result
            reason=Number.isInteger(x.error?.code)?'RPC_'+x.error.code:'INCOMPLETE'
          }
        }catch(e){if(e.name==='TimeoutError')reason='TIMEOUT'}
        if(k===3)throw Error(name+'_'+method+'_'+reason)
        attempts++
        await wait(700*2**k)
      }
    }finally{
      await wait(115)
      if(queue.length)queue.shift()()
      else active--
    }
  }
  const block=async tag=>{
    const b=await read('eth_getBlockByNumber',[tag,false])
    valid(b&&E.isHexString(b.hash,32)&&(!tag.startsWith('0x')||BigInt(tag)===BigInt(b.number)),'BLOCK_HEADER')
    return {number:Number(b.number),hash:b.hash,timestamp:Number(b.timestamp),baseFee:BigInt(b.baseFeePerGas)}
  }
  const view=async(to,abi,fn,args,at)=>{
    const f=abi.getFunction(fn)
    valid(['view','pure'].includes(f.stateMutability),'READ_ONLY')
    const result=await read('eth_call',[{to,data:abi.encodeFunctionData(f,args)},at])
    const decoded=abi.decodeFunctionResult(f,result)
    return decoded.length===1?decoded[0]:decoded.toObject()
  }
  return {read,block,view,stats:()=>({name,requests:serial,retries:attempts})}
}
const sources=[rpc('Kinetiq','https://rpc.elysium.kinetiq.xyz'),rpc('dRPC','https://elysium.drpc.org')]
async function paired(label,fn){
  const [left,right]=await Promise.all(sources.map(fn))
  valid(isDeepStrictEqual(left,right),'MISMATCH_'+label)
  return left
}
const codePins = {
  Settlement:[c.router,c.codeHash],Trader239:[c.implementation,c.implementationHash],V5:[c.amm,c.expected.amm],
  Mandate:[c.mandate,c.expected.mandate],Proofs:[c.proofs,c.expected.proofs],
  WHYPE:[c.tokens[0],c.tokensHash[0]],USDC:[c.tokens[1],c.tokensHash[1]],
  wrapper:[pin.wrapper,pin.code[pin.wrapper]],beacon:[pin.beacon,pin.code[pin.beacon]],usdcImpl:[pin.usdc,pin.code[pin.usdc]]
}
async function identify(r,tag){
  const codes={}
  await Promise.all(Object.entries(codePins).map(async([key,[address,expected]])=>{
    const digest=E.keccak256(await r.read('eth_getCode',[address,tag]))
    valid(digest===expected,'CODE_'+key)
    codes[key]={address,keccak256:digest}
  }))
  const get=(to,abi,name)=>r.view(to,abi,name,[],tag)
  const links=await obj({
    pool:get(c.router,iface,'pool'),implementation:get(c.router,iface,'implementation'),
    traderPool:get(c.implementation,trader,'pool'),factory:get(c.implementation,trader,'factory'),
    mandate:get(c.amm,amm,'hedgeMandate'),proofs:get(c.amm,amm,'proofs'),
    proofsVault:get(c.proofs,proofs,'vault'),mandateVault:get(c.mandate,mandate,'vault'),
    base:get(c.amm,amm,'base'),usd:get(c.amm,amm,'usd'),unit:get(c.amm,amm,'unit'),
    decimals:Promise.all(c.tokens.map(t=>get(t,erc,'decimals'))),
    wrap:r.read('eth_getStorageAt',[c.tokens[0],pin.wrapSlot,tag]).then(BigInt),
    beacon:r.read('eth_getStorageAt',[c.tokens[1],pin.beaconSlot,tag]).then(BigInt),
    usdc:r.read('eth_call',[{to:pin.beacon,data:'0x5c60da1b'},tag]).then(BigInt),
    executor:r.read('eth_getCode',[c.executor,tag])
  })
  valid(links.pool===c.amm && links.implementation===c.implementation && links.traderPool===c.amm &&
    links.factory===c.router && links.mandate===c.mandate && links.proofs===c.proofs &&
    links.proofsVault===c.amm && links.mandateVault===c.amm && links.executor==='0x','CONTRACT_BINDING')
  valid(links.base===c.tokens[0] && links.usd===c.tokens[1] && links.unit===10n**18n &&
    links.decimals[0]===18n && links.decimals[1]===6n && links.wrap===BigInt(pin.wrapper) &&
    links.beacon===BigInt(pin.beacon) && links.usdc===BigInt(pin.usdc),'TOKEN_BINDING')
  const readFields=(to,abi,names)=>obj(Object.fromEntries(names.map(n=>[n,get(to,abi,n)])))
  const roles=await readFields(c.amm,amm,['treasury','guardian','recoveryAdmin','reporter','verifier'])
  Object.assign(roles,await readFields(c.mandate,mandate,['account','witness','reconciler']))
  for(const [k,v] of Object.entries(roles))valid(v===addr(plan.input[k]),'ROLE_'+k)
  const market=await readFields(c.amm,amm,['FEE','target','maxSize','minInventory','maxInventory','maxGrossExposure',
    'maxSkew','dailyVolumeLimit','revision','paused','dailyVolume','volumeDay'])
  const risk=await readFields(c.mandate,mandate,['riskConfigured','marketId','minMargin','margin','marginFresh',
    'position','positionFresh','operator','sequence','pending','maxPosition','maxResidual','dailyLimit'])
  valid(market.maxSize===BigInt(c.maxSize) && market.FEE===10n && risk.riskConfigured,'V5_CONFIG')
  valid(risk.marketId===E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
    ['string','uint256','address','address','address'],['Balanca.Position.v1',99901,c.amm,...c.tokens])),'MARKET')
  const reserves=await Promise.all(c.tokens.map(async token=>{
    const [ledger,available,totals]=await Promise.all(['ledger','available','reconcile'].map(fn=>r.view(c.amm,amm,fn,[token],tag)))
    valid(ledger.reserves-ledger.committed-ledger.hedge===available && totals.tracked===ledger.reserves+ledger.fees &&
      totals.actual>=totals.tracked,'POOL_ACCOUNTING')
    return {token,...ledger,available,...totals}
  }))
  return {codes,links,roles,market,risk,reserves}
}

async function account(r,who,tag){
  const [whype,usdc]=await Promise.all(c.tokens.map(token=>r.view(token,erc,'balanceOf',[who],tag)))
  const [native,nonce]=await Promise.all(['eth_getBalance','eth_getTransactionCount'].map(fn=>r.read(fn,[who,tag]).then(BigInt)))
  return {whype,usdc,native,nonce}
}
async function purchase(r){
  const [tx,receipt]=await Promise.all(['eth_getTransactionByHash','eth_getTransactionReceipt'].map(fn=>r.read(fn,[hash])))
  valid(tx.hash===hash && receipt.transactionHash===hash && BigInt(receipt.status)===1n &&
    tx.blockHash===receipt.blockHash && BigInt(tx.chainId)===99901n && BigInt(tx.value)===0n && BigInt(tx.type)===2n &&
    addr(tx.from)===c.executor && addr(tx.to)===c.router && addr(receipt.from)===c.executor && addr(receipt.to)===c.router,'PURCHASE_TX')
  const at=receipt.blockNumber, prev=Q(BigInt(at)-1n)
  const [header,parent]=await Promise.all([at,prev].map(t=>r.read('eth_getBlockByNumber',[t,false])))
  valid(header.hash===tx.blockHash && header.transactions[Number(receipt.transactionIndex)]===hash &&
    header.parentHash===parent.hash && tx.blockNumber===at && header.number===at && parent.number===prev,'PURCHASE_HEADER')
  const gas=BigInt(receipt.gasUsed), gasPrice=BigInt(receipt.effectiveGasPrice), fee=gas*gasPrice
  valid(gas===751007n && fee===376254507000000n && gas<=BigInt(tx.gas) && BigInt(tx.gas)<=1420000n &&
    gasPrice<=BigInt(tx.maxFeePerGas) && BigInt(tx.maxFeePerGas)<=507000000n && BigInt(tx.gas)*BigInt(tx.maxFeePerGas)<=cap,'RECEIPT_COST')
  const [intent,,order,pair,,attestations]=execute.decodeFunctionData('execute',tx.input)
  const fields=Object.fromEntries(Object.entries(intent.toObject()).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))
  const id=encode(c,fields).digest
  valid(intent.buy && order.buy && order.trader===intent.trader && order.size===intent.size &&
    order.nonce===intent.marketNonce && order.maxIn+intent.executorFee<=intent.maxIn &&
    order.minOut>=intent.minOut && order.deadline<=intent.expires && intent.validAfter<=BigInt(header.timestamp) &&
    BigInt(header.timestamp)<intent.expires && BigInt(header.timestamp)<=order.deadline &&
    pair.sourceChain===999n && pair.asset===159n && attestations.length===4 &&
    new Set(attestations).size===4 && attestations.every(s=>E.isHexString(s,65)),'EXECUTION_LIMITS')
  function logs(contract,abi,event){
    const topic=abi.getEvent(event).topicHash
    return receipt.logs.filter(x=>addr(x.address)===contract && x.topics[0]===topic).map(x=>{
      valid(!x.removed && x.blockHash===header.hash && x.transactionHash===hash,'LOG_ANCHOR')
      return abi.parseLog(x).args
    })
  }
  function one(contract,abi,event){
    const result=logs(contract,abi,event)
    valid(result.length===1,'COUNT_'+event)
    return result[0]
  }
  const fill=one(c.router,iface,'Settled'), swap=one(c.amm,amm,'Swap'), atomic=one(c.amm,amm,'AtomicTrade')
  const owner=fill.owner, adapter=predict(c.router,c.implementation,owner)
  valid(fill.authorization===id && owner===intent.owner && fill.executor===c.executor &&
    fill.nonce===intent.nonce && fill.id===swap.id && fill.id===atomic.id &&
    fill.trader===adapter && swap.trader===adapter && swap.buy && swap.size===intent.size,'EVENT_IDENTITY')
  const q=swap.quote
  valid(q.output===fill.received && fill.received===83478132202480n && fill.received===intent.size &&
    q.input===5875n && fill.spent===59775n && fill.executorFee===53900n && q.fee===fill.poolFee &&
    fill.poolFee===((q.input-q.fee)*10n+9999n)/10000n && q.input+fill.executorFee===fill.spent &&
    fill.spent<=intent.maxIn && fill.received>=intent.minOut && fill.poolFee<=intent.maxPoolFee &&
    fill.executorFee===intent.executorFee && fill.executorFee<=BigInt(c.executorFeeCaps[1]),'EXECUTION_AMOUNT')
  const transfers=c.tokens.flatMap(token=>logs(token,erc,'Transfer').map(t=>({token,from:t.from,to:t.to,value:t.value})))
  const delta=(token,who)=>transfers.filter(t=>t.token===token).reduce((v,t)=>v+(t.to===who?t.value:0n)-(t.from===who?t.value:0n),0n)
  const [base,usd]=c.tokens
  valid(delta(base,owner)===fill.received && delta(usd,owner)===-fill.spent &&
    delta(usd,c.executor)===fill.executorFee && delta(base,c.executor)===0n &&
    delta(usd,c.amm)===q.input && delta(base,c.amm)===-fill.received &&
    delta(base,adapter)===0n && delta(usd,adapter)===0n,'TRANSFER_LEDGER')
  const [before,after]=await Promise.all([prev,at].map(t=>obj({
    executor:account(r,c.executor,t),owner:account(r,owner,t),
    nonce:r.view(c.router,iface,'nonces',[owner],t),marketNonce:r.view(c.amm,amm,'nonces',[adapter],t),
    allowance:r.view(usd,erc,'allowance',[owner,adapter],t),ledger:r.view(c.amm,amm,'ledger',[usd],t)
  })))
  valid(after.owner.whype-before.owner.whype===fill.received && before.owner.usdc-after.owner.usdc===fill.spent &&
    after.executor.usdc-before.executor.usdc===fill.executorFee && before.executor.native-after.executor.native===fee &&
    before.executor.nonce===BigInt(tx.nonce) && after.executor.nonce===before.executor.nonce+1n &&
    before.nonce===intent.nonce && after.nonce===before.nonce+1n && before.marketNonce===intent.marketNonce &&
    after.marketNonce===before.marketNonce+1n && after.ledger.fees-before.ledger.fees===fill.poolFee &&
    after.ledger.reserves-before.ledger.reserves===q.input-fill.poolFee &&
    (before.allowance===E.MaxUint256?before.allowance===after.allowance:before.allowance-after.allowance===intent.maxIn),'BALANCE_DELTAS')
  const [adapterOnChain,code,block]=await Promise.all([
    r.view(c.router,iface,'traderFor',[owner],at),r.read('eth_getCode',[adapter,at]),r.block(at)])
  valid(adapter===adapterOnChain && code.toLowerCase()==='0x363d3d373d3d3d363d73'+c.implementation.toLowerCase().slice(2)+'5af43d82803e903d91602b57fd5bf3' &&
    block.hash===header.hash,'TRADER_BINDING')
  return {hash,block,parent:parent.hash,owner,adapter,status:1,nonce:BigInt(tx.nonce),
    events:{authorization:id,trade:fill.id,proofCount:4,transfers},gas,gasPrice,gasLimit:BigInt(tx.gas),feeWei:fee,
    debit:fill.spent,signedLimit:intent.maxIn,refund:intent.maxIn-fill.spent,ammInput:q.input,poolFee:q.fee,ammNet:q.input-q.fee,
    executorFee:fill.executorFee,received:fill.received,minOut:intent.minOut,price:q.price,
    executorShareBpsRounded:(fill.executorFee*10000n+fill.spent/2n)/fill.spent,
    gasAtTradePriceUSDC6Ceil:(fee*q.price+10n**18n-1n)/(10n**18n),before,after}
}

async function run(){
  valid(c.chain===99901 && c.planHash===plan.planHash &&
    c.router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633' && c.implementation==='0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797' &&
    c.amm==='0xC80648b76312C2F0D8867811e0a4488F6CA001F6' && c.executor==='0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66','RELEASE')
  const tips=await Promise.all(sources.map(async r=>{
    const [chain,latest,final]=await Promise.all([r.read('eth_chainId'),r.block('latest'),r.block('finalized')])
    valid(BigInt(chain)===99901n && final.number<=latest.number && latest.timestamp>=final.timestamp,'NETWORK')
    return {latest,final}
  }))
  const common=key=>paired(key,r=>r.block(Q(Math.min(...tips.map(t=>t[key].number)))))
  const [head,final]=await Promise.all([common('latest'),common('final')])
  valid(Math.abs(Date.now()/1000-head.timestamp)<90 && final.number<=head.number,'STALE_HEAD')
  emit('HEADER',{head,final})
  const tag=Q(head.number)
  const identity=await paired('CONTRACTS',r=>identify(r,tag))
  emit('LEDGER',{market:identity.market,risk:identity.risk,reserves:identity.reserves})
  const tx=await paired('RECEIPT',purchase)
  valid(tx.block.number<=head.number,'FUTURE_BLOCK')
  tx.stage=tx.block.number<=final.number?'FINALIZED':'INCLUDED'
  emit('PURCHASE',{hash:tx.hash,block:tx.block.number,stage:tx.stage,debit:tx.debit,
    ammInput:tx.ammInput,poolFee:tx.poolFee,executorFee:tx.executorFee,received:tx.received,
    executorShareBpsRounded:tx.executorShareBpsRounded,gas:tx.gas,feeWei:tx.feeWei,gasAtTradePriceUSDC6Ceil:tx.gasAtTradePriceUSDC6Ceil})
  const balance=await paired('EXECUTOR',r=>account(r,c.executor,tag))
  const reserve=identity.reserves[0].available
  const executor={address:c.executor,balance,gasCeilingWei:cap,fullGasCeilingsCovered:balance.native/cap,
    batchThresholdUSDC6:320000n,shortfallUSDC6:balance.usdc<320000n?320000n-balance.usdc:0n,
    enoughBaseForBatchMinimum:reserve>=3800000000000000n,
    note:'Token balances are not evidence of eligible fees. No recycling or future revenue is assumed.'}
  emit('EXECUTOR',executor)
  for(const b of [tx.block,head,final]){
    const again=await paired('RECHECK',r=>r.block(Q(b.number)))
    valid(isDeepStrictEqual(again,b),'REORGANIZED')
  }
  const report={chain:c.chain,head,final,providers:sources.map(s=>s.stats()),tips,identity,tx,executor}
  fs.writeFileSync('check2310.json',json(report,2)+'\n')
  emit('VERIFIED',{chain:c.chain,bytecodes:Object.keys(identity.codes).length,providers:report.providers,ownerReceipt:tx.stage})
}
run().catch(err=>{
  const code=/^[A-Za-z0-9_-]{2,80}$/.test(err.message)?err.message:
    /^[A-Z_]{2,48}$/.test(err.code)?err.code:'READ_FAILURE'
  const line=err.stack?.match(/check\.cjs:(\d+):/)?.[1]
  emit('FAILED',{code,line,stats:sources.map(s=>s.stats())})
  process.exitCode=1
})
