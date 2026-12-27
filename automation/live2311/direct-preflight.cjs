'use strict'
// Private read-only preflight. No signer, key, send, approval, queue or CLI.
// The caller must load an independently reviewed deployment manifest and
// provider pair from trusted configuration, never from the proof producer.
const E=require('../../vault/node_modules/ethers')
const fs=require('node:fs'),path=require('node:path')
const {ceremony,fixture}=require('./ceremony.cjs')
const {quote}=require('../../vault/gas2311.cjs')
const check=(ok,id)=>{if(!ok)throw Error(id)}
const eq=(a,b)=>E.getAddress(a)===E.getAddress(b)
const number=x=>{check(typeof x==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(x),'INTEGER');return BigInt(x)}
const hash=x=>E.isHexString(x,32)&&BigInt(x)>0n
const abi=new E.Interface(JSON.parse(fs.readFileSync(path.resolve(__dirname,
 '../v5/out/AtomicAMM.sol/AtomicAMM.json'),'utf8')).abi)
const controllerABI=new E.Interface(['function pool() view returns(address)','function mandate() view returns(address)'])
const encode=E.AbiCoder.defaultAbiCoder()
const namesFor=revised=>['controller','market','mandate','proofs','inert',...(revised?['review']:[])]
function inspect(deployment,order,data,revised){
 const names=namesFor(revised)
 const planner=revised?require('./ceremony2311a.cjs'):{ceremony,fixture}
 const {input,manifestHash,runtimes}=deployment
 const p=planner.ceremony(input),c=p.profile,sample=planner.fixture(p.chain)
 check(p.manifestHash===manifestHash&&!Object.values(p.roles).some(x=>Object.values(sample).includes(x)),'UNPINNED')
 check(names.every(n=>hash(runtimes[n]))&&new Set(names.map(n=>runtimes[n])).size===names.length,'RUNTIME_PINS')
 check(p.chain===order.chain&&eq(c.market,order.market)&&eq(c.controller,order.controller)&&eq(c.proofs,order.proofs),'DOMAIN')
 check(E.isHexString(data)&&data.length<20000&&E.keccak256(data)===order.payloadHash,'PAYLOAD')
 const opening=revised&&order.operation==='prime'
 check(opening||order.operation==='swapAtomic'||order.operation==='reconcileAtomic','METHOD')
 const trade=order.operation==='swapAtomic'
 const iface=opening?new E.Interface(require('../v5/out/PublicLiquidity2311A.sol/PublicLiquidity2311A.json').abi):abi
 const args=iface.decodeFunctionData(order.operation,data)
 check(iface.encodeFunctionData(order.operation,args)===data.toLowerCase(),'NONCANONICAL')
 const [o,pair]=args
 check(eq(o.trader,order.trader)&&o.trader!==E.ZeroAddress&&o.buy===order.buy,'TRADER')
 for(const name of ['size','minOut','maxIn','deadline','version','sequence','nonce'])
  check(o[name]===number(order[name]),'REVIEW_'+name)
 if(trade){
  check(o.size>0n&&o.size<=5000000000000000n&&o.maxIn>0n&&o.minOut>0n,'SIZE')
  check(o.buy?o.minOut===o.size:o.maxIn===o.size,'UNITS')
  const m=args[2]
  check(m.sourceBlock===pair.nextBlock&&m.time===pair.read.observedAt&&m.feed.time>=pair.info.observedAt&&hash(m.book),'PRICE_ANCHOR')
 }else check(!o.buy&&o.size===0n&&o.maxIn===0n&&o.minOut===0n,'CHECKPOINT')
 if(opening){
  const m=args[2]
  check(eq(o.trader,c.controller)&&E.isAddress(order.payer)&&BigInt(order.payer)>65535n&&!names.some(k=>eq(order.payer,c[k])),'TRADER')
  check(m.sourceBlock===pair.nextBlock&&m.time===pair.read.observedAt&&m.feed.time>=pair.info.observedAt&&
    hash(m.book)&&m.price===number(order.price)&&m.price<=BigInt(c.priceCeiling),'PRICE_ANCHOR')
 }
 const sigs=trade||opening?args[3]:args.slice(2)
 check(sigs.length===(trade||opening?4:2)&&sigs.every(x=>E.isHexString(x,65))&&new Set(sigs).size===sigs.length,'PROOFS')
 check(hash(o.anchor)&&pair.sourceChain===BigInt(c.externalChain)&&pair.asset===BigInt(c.asset),'SOURCE')
 for(const x of [pair.info,pair.read])check(eq(x.user,c.account)&&x.market===c.marketId&&x.next===o.sequence&&
  x.size===0n&&x.freeMargin>=10000000n&&hash(x.evidence),'EXTERNAL_ACCOUNT')
 check(pair.read.observedAt>pair.info.observedAt&&pair.read.evidence!==pair.info.evidence&&
  pair.nextHeight>pair.firstHeight&&hash(pair.firstBlock)&&hash(pair.nextBlock)&&pair.firstBlock!==pair.nextBlock,'OBSERVATIONS')
 const expected=trade?E.keccak256(encode.encode(['uint256','address','address','uint256'],
  [p.chain,c.market,o.trader,o.nonce])):'0x'
 const capWei=number(order.capWei),capPrice=number(order.capPrice),capUnits=number(order.capUnits)
 check(capWei>0n&&capPrice>0n&&capUnits>0n,'GAS_BUDGET')
 return {chain:p.chain,c,runtimes,expected,tx:{from:opening?E.getAddress(order.payer):o.trader,to:opening?c.controller:c.market,data,value:'0x0'},
  feed:trade||opening?args[2].feed.time:pair.read.observedAt,deadline:o.deadline,first:pair.info.observedAt,last:pair.read.observedAt,capWei,capPrice,capUnits}
}
async function preflight({deployment,order,data,rpc},revised){
 const names=namesFor(revised)
 order={...order}
 deployment={...deployment,runtimes:{...deployment.runtimes}}
 const {chain,c,runtimes,expected,tx,feed,deadline,first,last,capWei,capPrice,capUnits}=inspect(deployment,order,data,revised)
 const gas=await quote({chain,rpc,tx,capWei,capPrice,capUnits})
 const tag=E.toQuantity(BigInt(gas.block))
 const results=await Promise.all(rpc.map(async read=>{
  const view=async key=>{
   const out=await read('eth_call',[{to:c.controller,data:controllerABI.encodeFunctionData(key)},tag])
   return controllerABI.decodeFunctionResult(key,out)[0]
  }
  // eth_call executes the complete existing AtomicAMM checks including the
  // role-bound EIP-712 digests, Elysium fork, revision, limits and both transfers.
  const [header,pool,mandate,result,codes,balance,review]=await Promise.all([
   read('eth_getBlockByNumber',[tag,false]),view('pool'),view('mandate'),
   read('eth_call',[{...tx,gas:E.toQuantity(BigInt(gas.limit))},tag]),
   Promise.all(names.map(n=>read('eth_getCode',[c[n],tag]))),
   read('eth_getBalance',[tx.from,tag]),
   revised?read('eth_call',[{to:c.controller,data:E.id('review()').slice(0,10)},tag]):null
  ])
  check(header.hash===gas.hash&&BigInt(header.number)===BigInt(gas.block),'BLOCK')
  check(/^0x[0-9a-f]{1,64}$/i.test(header.timestamp)&&/^0x[0-9a-f]{1,64}$/i.test(balance),'RPC_QUANTITY')
  const now=BigInt(header.timestamp)
  check(first>0n&&feed<=now&&last<=now&&first+15n>=now&&deadline>=now+5n&&deadline<=now+30n,'WINDOW')
  check(eq(pool,c.market)&&eq(mandate,c.mandate)&&(!revised||review===E.zeroPadValue(c.review,32).toLowerCase()),'LINKS')
  check(names.every((n,i)=>codes[i]!=='0x'&&E.keccak256(codes[i])===runtimes[n]),'RUNTIME')
  check(result===expected,'SIMULATION')
  check(BigInt(balance)>=BigInt(gas.ceiling),'GAS_BALANCE')
  return now
 }))
 check(results[0]===results[1],'TIME_DIVERGENCE')
 // Re-read the latest header after the paired checks so a slow simulation
 // cannot hide that the intent or observation window has already elapsed.
 const heads=await Promise.all(rpc.map(read=>read('eth_getBlockByNumber',['latest',false])))
 for(const h of heads){
  check(/^0x[0-9a-f]{1,64}$/i.test(h.timestamp)&&/^0x[0-9a-f]{1,64}$/i.test(h.number),'RPC_QUANTITY')
  const height=BigInt(h.number),clock=BigInt(h.timestamp)
  check(height>=BigInt(gas.block)&&height<=BigInt(gas.block)+8n&&hash(h.hash)&&
   (height!==BigInt(gas.block)||h.hash===gas.hash),'HEAD_MOVED')
  check(clock>=results[0]&&first+15n>=clock+(revised?5n:0n)&&deadline>=clock+5n,'WINDOW')
 }
 check(heads[0].number!==heads[1].number||heads[0].hash===heads[1].hash,'BLOCK')
 return Object.freeze({status:'PREFLIGHT_ONLY',chain,market:c.market,operation:order.operation,
  payloadHash:order.payloadHash,proofCount:order.operation==='reconcileAtomic'?2:4,gas,deadline:String(deadline)})
}
// Decoders and RPC clients may attach the entire signed calldata to an error.
// Never forward arbitrary messages or nested RPC exceptions.
async function checked(request,revised){
 try{return await preflight(request,revised)}
 catch(e){
  const safe=/^(?:INTEGER|UNPINNED|RUNTIME_PINS|DOMAIN|PAYLOAD|METHOD|NONCANONICAL|TRADER|REVIEW_(?:size|minOut|maxIn|deadline|version|sequence|nonce)|SIZE|UNITS|PRICE_ANCHOR|CHECKPOINT|PROOFS|SOURCE|EXTERNAL_ACCOUNT|OBSERVATIONS|BLOCK|WINDOW|LINKS|RUNTIME|SIMULATION|GAS_(?:BALANCE|BUDGET|RPC|TX|CHAIN|HEAD|CAP|BLOCK|QUANTITY|EMPTY|DIVERGENCE)|TIME_DIVERGENCE|HEAD_MOVED|RPC_QUANTITY)$/
  throw Error(safe.test(e?.message)?e.message:'PREFLIGHT_REJECTED')
 }
}
const verify=request=>checked(request,false)
const verify2311a=request=>checked(request,true)
module.exports={verify,verify2311a}
