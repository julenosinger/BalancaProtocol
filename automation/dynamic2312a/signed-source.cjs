'use strict'
// Inputs are collected independently by the four services. Never sign or send here.
// HyperCore Info is timestamped. A witness commits to its response and to a
// separate HyperEVM header. Info itself does not return a finalized EVM block.
const E=require('../../vault/node_modules/ethers')
const {observe}=require('./observation.cjs')
const abi=E.AbiCoder.defaultAbiCoder()
const hash=(types,values)=>E.keccak256(abi.encode(types,values))
const check=(ok,s)=>{if(!ok)throw Error(s)}
const word=x=>E.isHexString(x,32)&&BigInt(x)!==0n
const id=x=>typeof x==='string'&&x.trim()===x&&x.length>0
const amount=x=>typeof x==='bigint'&&x>0n&&x<1n<<128n
const address=x=>E.getAddress(x)
const distinct=(a,b)=>id(a)&&id(b)&&a.toLowerCase()!==b.toLowerCase()
function frame(policy,packet,now){
 const {info,read,book,candles,anchor,revision,action,buy,size}=packet
 const account=address(policy.hedge)
 check(policy.mode==='SIGNED'&&policy.chain===99901&&word(policy.market)&&word(policy.mandate)&&
  account!==E.ZeroAddress&&policy.excluded.length>0&&!policy.excluded.some(x=>address(x)===account)&&
  Number.isInteger(policy.maxAge)&&policy.maxAge>0&&policy.maxAge<=15,'Policy')
 check(distinct(info.provider,read.provider)&&info.provider===policy.infoProvider&&read.provider===policy.readProvider&&
  info.origin==='Info'&&read.origin==='L1Read','Sources')
 const stamps=[info.time,info.ordersTime,read.time,book.time]
 check(Number.isSafeInteger(now)&&stamps.every(t=>Number.isSafeInteger(t)&&t>0&&t<=now&&
  now-t<policy.maxAge*1000&&Math.floor(t/60000)===Math.floor(now/60000)),'Expired evidence')
 check(word(action)&&typeof revision==='bigint'&&revision>=0n&&typeof buy==='boolean'&&
  typeof size==='bigint'&&size>=0n&&anchor.chain===99901&&word(anchor.hash)&&
  typeof anchor.height==='bigint'&&anchor.height>0n,'Action or anchor')
 for(const x of [info,read]){
  check(x.market===policy.market&&x.asset===159&&address(x.account)===account&&
   x.pending===false&&x.openOrders===0n&&x.reconciled===true&&amount(x.free)&&
   typeof x.position==='bigint'&&x.position>=-(1n<<127n)&&x.position<1n<<127n&&
   x.header.chain===999&&x.header.finalized===true&&word(x.header.hash)&&
   typeof x.header.height==='bigint'&&x.header.height>0n&&x.header.time<=x.time&&
   Number.isSafeInteger(x.header.time)&&now-x.header.time<policy.maxAge*1000,'Hedge or anchor')
 }
 check(info.header.height<read.header.height&&info.header.hash.toLowerCase()!==read.header.hash.toLowerCase()&&
  info.header.time<=read.header.time&&word(info.responseHash)&&word(info.ordersHash)&&
  info.position===read.position&&word(read.responseHash),'Source conflict')
 const oldest=Math.min(...stamps,info.header.time,read.header.time)
 check(amount(read.oracle)&&book.coin==='HYPE'&&book.asset===159&&amount(book.hedgeDepth)&&
  Number.isInteger(book.costBps)&&book.costBps>=policy.minimumCostBps&&book.costBps<40&&
  Number.isInteger(read.marginBps)&&read.marginBps>=policy.minimumMarginBps&&read.marginBps<=10000,'Risk')
 const price=observe({sourceChain:999,asset:159,size,buy,now,observed:oldest,pages:candles,bids:book.bids,
  asks:book.asks,oracle:read.oracle,readBlock:read.header.hash})
 check(price.bestBid===read.bid&&price.bestAsk===read.ask,'Book conflict')
 const until=price.observed+BigInt(policy.maxAge)
 if(until<price.validUntil)price.validUntil=until
 check(price.validUntil*1000n>BigInt(now),'Expired evidence')
 const infoBlock=hash(['bytes32','address','bytes32','bytes32','uint64','uint64','bytes32','bytes32','bytes32'],
  [policy.market,account,policy.mandate,info.header.hash,info.time,info.ordersTime,info.responseHash,info.ordersHash,read.responseHash])
 return {...price,revision,action,anchor:anchor.hash,height:anchor.height,first:info.header.height,second:read.header.height,
  infoBlock,infoPosition:info.position,readPosition:read.position,freeInfo:info.free,freeRead:read.free,
  hedgeDepth:book.hedgeDepth,openOrders:0n,costBps:book.costBps,marginBps:read.marginBps}
}
// Each signer reconstructs from verified raw inputs. The independent verification
// here prevents substituting roles, deployment, policy or another proof transcript.
function verify(policy,contractAbi,f,sigs){
 check(policy.mode==='SIGNED'&&policy.chain===99901&&sigs.length===4&&policy.observers.length===4&&
  new Set(policy.observers.map(address)).size===4,'Observers')
 const tuple=new E.Interface(contractAbi).getFunction('firm').inputs[1]
 const digest=hash([tuple],[f])
 const domain={chainId:99901,verifyingContract:policy.pool,name:'PROMMX Dynamic',version:'2.3.12A'}
 const types={IndependentObservation:['bytes32 mode','bytes32 mandate','address hedge','bytes32 market','uint8 role','bytes32 frame','bytes32 previous']
  .map(x=>{const [type,name]=x.split(' ');return {name,type}})}
 let previous=E.ZeroHash
 for(let role=0;role<4;role++){
  const fields={mode:E.id('PROMMX_2312A_INDEPENDENT_OBSERVATIONS'),mandate:policy.mandate,market:policy.market,
   hedge:policy.hedge,frame:digest,role,previous}
  previous=E.TypedDataEncoder.hash(domain,types,fields)
  check(E.recoverAddress(previous,sigs[role])===address(policy.observers[role]),'Wrong observer')
 }
 return digest
}
// Public read-only feasibility check. A single RPC's finalized tag is a
// necessary capability, never sufficient evidence of provider independence.
async function headerWindow(call,clock=Date.now){
 const top=await call('eth_getBlockByNumber',['finalized',false])
 check(word(top?.hash)&&word(top.parentHash)&&BigInt(top.number)>1n,'Finalized unavailable')
 const height=BigInt(top.number)-1n
 const parent=await call('eth_getBlockByNumber',[E.toQuantity(height),false])
 check(word(parent?.hash)&&BigInt(parent.number)===height&&parent.hash.toLowerCase()===top.parentHash.toLowerCase()&&
   parent.hash.toLowerCase()!==top.hash.toLowerCase(),'Parent mismatch')
 const start=Number(BigInt(parent.timestamp))*1000,end=Number(BigInt(top.timestamp))*1000,now=clock()
 check([start,end,now].every(t=>Number.isSafeInteger(t)&&t>0)&&start<=end&&end<=now,'Header time')
 const remaining=Math.min(start+15000,Math.floor(start/60000)*60000+59000)-now
 return {height:height.toString(),oldestMs:now-start,latestMs:now-end,
  remainingMs:Math.max(0,remaining),status:remaining>0?'WITHIN_WINDOW':'OUTSIDE_WINDOW'}
}
module.exports={frame,verify,headerWindow}
