'use strict'
// Read-only checkpoint for the isolated Preview. No credentials or transaction transport.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {mainnet:p,testnet}=require('../v5/runtime234.cjs').plans()
const {AtomicAMM,AtomicMandate}=require('../v5/compiler232.json')
const a=new E.Interface(AtomicAMM.abi),m=new E.Interface(AtomicMandate.abi)
const erc=new E.Interface(['function decimals() view returns (uint8)','function balanceOf(address) view returns(uint256)',
 'function allowance(address,address) view returns(uint256)','function approve(address,uint256)',
 'event Approval(address indexed owner,address indexed spender,uint256 value)','event Transfer(address indexed from,address indexed to,uint256 value)'])
const root='https://prommx-237-preview.julenosinger.workers.dev'
const hashes=["0x42df3039fac63bb8754ade6fc64602ec2f18bb6b91e4b93956016b0ca3cc666d","0x92d189188931015822bb43aa3d2e38f176a9a9c5260d520e1a46ab04bb3f7841","0x4f9545114f540b3b863bc190676bc20c7c59d4f9b13123d5342b5b9871a323e7"]
const print=(k,x)=>console.log(k,JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
const clean=e=>String(e.message).slice(0,200)
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function http(url,body){
 const r=await fetch(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(16000),
  ...(body?{method:'POST',headers:{'Content-Type':'application/json',Origin:root},body:JSON.stringify(body)}:{})})
 if(!r.ok)throw Error('HTTP '+r.status+' '+url+' '+(await r.text()).slice(0,100))
 return r.json()
}
function rpc(url){
 let n=0
 return async(method,...params)=>{
  assert(['eth_chainId','eth_getBalance','eth_getBlockByNumber','eth_getTransactionByHash','eth_getTransactionReceipt','eth_call','eth_getCode','eth_getLogs'].includes(method))
  const id=++n
  let r
  for(let i=0;i<4;i++){
   try{r=await http(url,{method,params,jsonrpc:'2.0',id})
    if(![-32017,-32005].includes(r.error?.code)||i===3)break
   }catch(e){if(!/HTTP (429|502|503|504)|fetch failed|timed out/.test(e.message)||i===3)throw e}
   await sleep(1800*2**i)
  }
  assert.equal(r.id,id)
  if(r.error)throw Error(method+' '+r.error.code+' '+r.error.message.slice(0,90))
  return r.result
 }
}
const providers=[p.rpc,'https://elysium-rpc.publicnode.com']
async function receipt(url,chain,hash){
 const call=rpc(url)
 const [id,t,r,f]=await Promise.all([call('eth_chainId'),call('eth_getTransactionByHash',hash),call('eth_getTransactionReceipt',hash),call('eth_getBlockByNumber','finalized',false)])
 assert.equal(+id,chain)
 assert(t&&r&&t.hash===hash&&r.transactionHash===hash&&r.status==='0x1'&&t.blockHash===r.blockHash&&t.blockNumber===r.blockNumber)
 const b=await call('eth_getBlockByNumber',r.blockNumber,false)
 assert(b.hash===r.blockHash&&b.transactions[+r.transactionIndex]===hash)
 const from=E.getAddress(t.from),to=E.getAddress(t.to),finalized=!!f&&+f.number>=+b.number
 const row={chain,hash,block:+b.number,canonical:b.hash,time:+b.timestamp,from,to,selector:t.input.slice(0,10)}
 if(chain===99901){
  assert.equal(to,p.tokens[0])
  const [spender,amount]=erc.decodeFunctionData('approve',t.input)
  assert.equal(spender,p.amm)
  const ev=r.logs.filter(l=>E.getAddress(l.address)===to).map(l=>erc.parseLog(l)).find(e=>e?.name==='Approval')
  assert(ev&&ev.args.owner===from&&ev.args.spender===spender&&ev.args.value===amount)
  Object.assign(row,{spender,amount})
 }else{
  row.transfers=r.logs.filter(l=>l.address.toLowerCase()==='0xaf88d065e77c8cc2239327c5edb3a432268e5831').map(l=>erc.parseLog(l)).filter(e=>e?.name==='Transfer').map(e=>Array.from(e.args))
  assert(row.transfers.length)
 }
 print('receipt',{url,...row,finalized,finalHead:+f?.number})
 assert(finalized)
 return row
}
async function state(url,owner,tag){
 const raw=rpc(url),b=await raw('eth_getBlockByNumber',tag,false)
 assert.equal(+await raw('eth_chainId'),99901)
 const getter=(to,i,k,...args)=>raw('eth_call',{to,data:i.encodeFunctionData(k,args)},b.number).then(v=>i.decodeFunctionResult(k,v)[0])
 const tokens=[]
 for(const token of p.tokens){
  await sleep(800)
  const [dp,balance,allowance,reserve]=await Promise.all([getter(token,erc,'decimals'),getter(token,erc,'balanceOf',owner),getter(token,erc,'allowance',owner,p.amm),getter(p.amm,a,'ledger',token)])
  tokens.push({token,dp,balance,allowance,reserve})
 }
 const chain={owner,amm:p.amm,tokens,block:+b.number,hash:b.hash,native:BigInt(await raw('eth_getBalance',owner,b.number))}
 for(const name of ['paused','maxSize','revision'])chain[name]=await getter(p.amm,a,name)
 for(const name of ['sequence','operator','position','minMargin','margin','pending','maxOrder','maxPosition','maxResidual']){
  await sleep(280)
  chain[name]=await getter(p.mandate,m,name)
 }
 assert.equal((await raw('eth_getBlockByNumber',b.number,false)).hash,b.hash)
 print('state',{url,...chain})
 return chain
}
async function read(){
 const run=async(k,fn)=>{try{return await fn()}catch(e){console.error('FAILED',k,clean(e),e.stack.split('\n')[1]);process.exitCode=1}}
 await Promise.all([
  run('erc20',async()=>{
   const owners=[]
   for(const hash of hashes.slice(1)){
    const rows=await Promise.all(providers.map(url=>receipt(url,99901,hash)))
    assert.deepEqual(...rows)
    owners.push(rows[0].from)
   }
   await sleep(2000)
   const block=await rpc(providers[0])('eth_getBlockByNumber','latest',false)
   for(const owner of new Set(owners)){
    const states=await Promise.all(providers.map(url=>state(url,owner,block.number)))
    assert.deepEqual(...states)
   }
  }),
  run('deposit',async()=>{
   const fromArb=url=>receipt(url,42161,hashes[0])
   const first=await fromArb('https://arb1.arbitrum.io/rpc')
   assert.equal(first.from,p.roles.account)
   let second
   for(const url of ['https://arbitrum.drpc.org','https://arbitrum.gateway.tenderly.co','https://arb-mainnet-public.unifra.io']){
    try{second=await fromArb(url);break}catch(e){console.log('Alternate endpoint unavailable',url,clean(e))}
   }
   assert.deepEqual(first,second)
  }),
  ...['mainnet','testnet'].map(network=>run('margin '+network,async()=>{
   let x
   for(let attempt=0;attempt<3;attempt++){
    if(attempt)await sleep(4500*attempt)
    x=await http(root+'/api/v5/margin?network='+network)
    assert.equal(x.account,network==='mainnet'?p.roles.account:testnet.roles.account)
    assert.equal(x.chain,network==='mainnet'?99901:99801)
    if(x.verified||x.issue!=='L1_UNAVAILABLE')break
    print('marginUnavailable',{attempt,network,issue:x.issue})
   }
   print('margin',x)
   assert(x.verified)
  })),
  run('info',async()=>{
   const user=p.roles.account,info=type=>http('https://api.hyperliquid.xyz/info',{type,user})
   const [cs,open,mode]=await Promise.all(['clearinghouseState','openOrders','userAbstraction'].map(info))
   print('info',{user,mode,time:cs.time,margin:cs.marginSummary,positions:cs.assetPositions.map(x=>[x.position.coin,x.position.szi]),openOrders:open.length})
  }),
  run('approvals',async()=>{
   const call=rpc(providers[1]),topics=erc.encodeFilterTopics('Approval',[p.roles.treasury,p.amm])
   const logs=[]
   for(let i=31533246;i<=31536624;i+=900){
    const ls=await call('eth_getLogs',{address:p.tokens[0],topics,fromBlock:E.toQuantity(i),toBlock:E.toQuantity(Math.min(i+899,31536624))})
    for(const l of ls){
     assert(!l.removed)
     const b=await call('eth_getBlockByNumber',l.blockNumber,false)
     assert(b.hash===l.blockHash&&b.transactions[+l.transactionIndex]===l.transactionHash)
     logs.push({tx:l.transactionHash,height:+l.blockNumber,amount:erc.parseLog(l).args.value})
    }
   }
   print('approvals',logs)
   assert(logs.some(l=>l.tx===hashes[1])&&logs.some(l=>l.tx===hashes[2]))
  }),
  run('testnet',async()=>{
   const raw=rpc(testnet.rpc)
   assert.equal(+await raw('eth_chainId'),99801)
   const b=await raw('eth_getBlockByNumber','latest',false)
   const paused=a.decodeFunctionResult('paused',await raw('eth_call',{to:testnet.amm,data:a.encodeFunctionData('paused')},b.number))[0]
   const tokens=[]
   const read=async(iface,to,method,...params)=>iface.decodeFunctionResult(method,await raw('eth_call',{to,data:iface.encodeFunctionData(method,params)},b.number))[0]
   for(const token of testnet.tokens){
    const [dp,reserve,balance,allowance]=await Promise.all([
     read(erc,token,'decimals'),read(a,testnet.amm,'ledger',token),
     read(erc,token,'balanceOf',testnet.roles.treasury),
     read(erc,token,'allowance',testnet.roles.treasury,testnet.amm)
    ])
    tokens.push({token,dp,reserve,balance,allowance})
   }
   assert.deepEqual(tokens.map(x=>Number(x.dp)),[18,6])
   const minMargin=await read(m,testnet.mandate,'minMargin')
   const operator=await read(m,testnet.mandate,'operator')
   const native=BigInt(await raw('eth_getBalance',testnet.roles.treasury,b.number))
   assert.equal((await raw('eth_getBlockByNumber',b.number,false)).hash,b.hash)
   print('testnet',{chain:99801,amm:testnet.amm,owner:testnet.roles.treasury,block:+b.number,hash:b.hash,paused,tokens,minMargin,operator,native})
  }),
  run('funding',async()=>print('funding',await http(root+'/api/v5/funding?network=mainnet'))),
  run('quorum',async()=>{const x=await http(root+'/api/v5/quorum?network=mainnet');print('quorum',{chain:x.chain,mode:x.mode,ready:x.ready,enabled:x.marketPolicy?.enabled,members:x.members})})
 ])
}
async function independent(index=0){
 // Address for a read-only ordinary trader quote. No signer or funds are supplied.
 const trader=E.getAddress(E.id('PROMMX public quote check 2.3.7A'+(index?' / '+index:'')).slice(-40))
 assert(!Object.values(p.roles).includes(trader))
 const pause=require('../../vault/review235.cjs').candleWait()
 if(pause)await sleep(pause)
 const proof=await http(root+'/api/v5/quote',{chain:p.chain,planHash:p.planHash,trader,buy:false,size:'1000000000000000'})
 assert(proof.order.trader===trader&&proof.publicGrant&&!proof.grant&&proof.signatures.length===4&&proof.expires>Date.now())
 const raw=rpc(providers[1]),state={marketId:p.genesis.marketId}
 for(const k of ['roleEpoch','epoch','operator','expiry','maxOrder','lastObservation']){
  const [iface,to]=k==='roleEpoch'?[a,p.amm]:[m,p.mandate]
  state[k]=iface.decodeFunctionResult(k,await raw('eth_call',{to,data:iface.encodeFunctionData(k)},proof.block.number))[0]
 }
 assert.equal((await raw('eth_getBlockByNumber',proof.block.number,false)).hash,proof.block.hash)
 const typed=require('../v5/typed.cjs').messages(p,proof.order,proof.pair,proof.prices,state)
 const signers=['witness','reconciler','reporter','verifier'].map((k,i)=>{
  const t=typed[k],who=E.verifyTypedData(t.domain,t.types,t.value,proof.signatures[i])
  assert.equal(who,p.roles[k]);return who
 })
 print('ordinary',{trader,order:proof.order,signers,validWhenReceived:true,margin:[proof.pair.info.freeMargin,proof.pair.read.freeMargin],broadcasts:0})
}
async function browser(){
 const {check}=require('./swap237a.browser.cjs')
 const [side,surface]=process.argv.slice(3)
 await check(side,p.roles.treasury,side==='buy'?'0.074':'0.001',surface).then(x=>print('adapter',x))
}
;(process.argv[2]==='browser'?browser():process.argv[2]==='ordinary'?independent():process.argv[2]==='concurrent'?Promise.all([independent(1),independent(2)]):read()).catch(e=>{console.error(clean(e),e.stack.split('\n').slice(1,4));process.exitCode=1})
