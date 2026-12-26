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
  assert(['eth_chainId','eth_getBalance','eth_getBlockByNumber','eth_getTransactionByHash','eth_getTransactionReceipt','eth_call','eth_getCode'].includes(method))
  const id=++n,r=await http(url,{method,params,jsonrpc:'2.0',id})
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
  const [dp,balance,allowance,reserve]=await Promise.all([getter(token,erc,'decimals'),getter(token,erc,'balanceOf',owner),getter(token,erc,'allowance',owner,p.amm),getter(p.amm,a,'ledger',token)])
  tokens.push({token,dp,balance,allowance,reserve})
 }
 const chain={owner,amm:p.amm,tokens,block:+b.number,hash:b.hash,native:BigInt(await raw('eth_getBalance',owner,b.number))}
 for(const name of ['paused','maxSize','revision'])chain[name]=await getter(p.amm,a,name)
 for(const name of ['sequence','operator','position','minMargin','margin','pending','maxOrder'])chain[name]=await getter(p.mandate,m,name)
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
   const block=await rpc(providers[0])('eth_getBlockByNumber','latest',false)
   for(const owner of new Set(owners)){
    const states=await Promise.all(providers.map(url=>state(url,owner,block.number)))
    assert.deepEqual(...states)
   }
  }),
  run('deposit',async()=>{
   const rows=await Promise.all(['https://arb1.arbitrum.io/rpc','https://arbitrum-one-rpc.publicnode.com'].map(url=>receipt(url,42161,hashes[0])))
   assert.deepEqual(...rows)
  }),
  ...['mainnet','testnet'].map(network=>run('margin '+network,async()=>{
   const x=await http(root+'/api/v5/margin?network='+network)
   print('margin',x)
   assert.equal(x.account,network==='mainnet'?p.roles.account:testnet.roles.account)
   assert(x.verified)
  })),
  run('info',async()=>{
   const user=p.roles.account,info=type=>http('https://api.hyperliquid.xyz/info',{type,user})
   const [cs,open,mode]=await Promise.all(['clearinghouseState','openOrders','userAbstraction'].map(info))
   print('info',{user,mode,time:cs.time,margin:cs.marginSummary,positions:cs.assetPositions.map(x=>[x.position.coin,x.position.szi]),openOrders:open.length})
  }),
  run('funding',async()=>print('funding',await http(root+'/api/v5/funding?network=mainnet'))),
  run('quorum',async()=>{const x=await http(root+'/api/v5/quorum?network=mainnet');print('quorum',{chain:x.chain,mode:x.mode,ready:x.ready,enabled:x.marketPolicy?.enabled,members:x.members})})
 ])
}
async function browser(){
 const {check}=require('./swap237a.browser.cjs')
 await check('sell',p.roles.treasury,'0.001','overview').then(x=>print('adapter',x))
}
;(process.argv[2]==='browser'?browser():read()).catch(e=>{console.error(clean(e),e.stack.split('\n').slice(1,4));process.exitCode=1})
