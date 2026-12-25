'use strict'
const {Interface,getAddress,keccak256,parseUnits}=require('../readonly-ethers.mjs')
const {check,hash}=require('../v5/finality.cjs')
const {record}=require('../v5/releases234.cjs')
// Circle CoreDepositWallet. Pin both proxies and implementation runtimes.
// A proxy upgrade requires a fresh review, never a fallback to a token transfer.
const pinned={
 "mainnet": {
  "chain": 99901,
  "source": 999,
  "token": {
   "address": "0xb88339CB7199b77E23DB6E890353E22632Ba630f",
   "hash": "0xa119f674d44072e257f162aee49c7aba9b7a04fe2e8c84fcefddb366ab6d40cd",
   "implementation": "0x003f73f58ca78880da3642c5cb71d7459b3fe4f8",
   "runtime": "0x8cfef4ac48d43548c119ca5858411f006f968896d98d7ed43d4ccad2ae9d355e"
  },
  "wallet": {
   "address": "0x6B9E773128f453f5c2C60935Ee2DE2CBc5390A24",
   "hash": "0x8bbad775c45ea26fc39d4a38b48269e140641fa9684f6732470a54e388f83dee",
   "implementation": "0x7537af00779cc053a696e47ebd451b5bc4790da3",
   "runtime": "0xc8b7e007fd37d4da0857b06d78c202be3029dc4f335e0207d2819455322f45f2"
  }
 },
 "testnet": {
  "chain": 99801,
  "source": 998,
  "token": {
   "address": "0x2B3370eE501B4a559b57D449569354196457D8Ab",
   "hash": "0x6da4aa9904515e9c7a4f4f5815c6532dd28a27c403310a1ac96869ec4a8ea516",
   "implementation": "0x667454c82b1ddac283ce360f34ba8dee4c22f768",
   "runtime": "0x139ca8378c052ccf4f089bf68b399d0d30cdd6d4325ca01a359c98a2ad1b86e5"
  },
  "wallet": {
   "address": "0x0B80659a4076E9E93C7DbE0f10675A16a3e5C206",
   "hash": "0x8bbad775c45ea26fc39d4a38b48269e140641fa9684f6732470a54e388f83dee",
   "implementation": "0x49808bcf68fc2e26fa2986aa9b08615181ae19d3",
   "runtime": "0xd825fd2d83ba1bd24ac874e22f22cbbcc2a24d70dae277fac802ca5c3264cff5"
  }
 }
}
const walletSlot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
const tokenSlot='0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3'
const exists='0x0000000000000000000000000000000000000810'
const abi=new Interface(['function token() view returns(address)','function decimals() view returns(uint8)',
 'function isDexForwardingDisabled() view returns(bool)','function enabledDestinationDexes(uint32) view returns(bool)',
 'function newCoreAccountFee() view returns(uint64)','function paused() view returns(bool)',
 'function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)','function depositFor(address,uint256,uint32)',
 'event SendAsset(address indexed coreRecipient,uint64 coreAmount,uint32 destinationDex)',
 'event Approval(address indexed owner,address indexed spender,uint256 amount)',
 'event Transfer(address indexed from,address indexed to,uint256 amount)'])
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
function scope(network){
 const pin=pinned[network]
 check(pin&&['mainnet','testnet'].includes(network),'WRONG_NETWORK')
 const r=record(pin.chain)
 return {...pin,network,plan:r.planHash,user:r.input.account,treasury:r.input.treasury,amm:r.history[0].to,
  mandate:r.history[1].to,operator:r.input.operator,min:r.input.minMargin}
}
function quantity(s){
 check(typeof s==='string'&&/^(0|[1-9]\d{0,11})([.,]\d{1,6})?$/.test(s),'Enter a USDC amount with up to six decimals.')
 const n=parseUnits(s.replace(',','.'),6)
 check(n>0n&&n*100n<(1n<<64n),'Invalid USDC amount.')
 return n
}
function userCall(r){
 return {to:exists,data:'0x'+r.user.slice(2).toLowerCase().padStart(64,'0')}
}
async function probe(raw,r,b,who){
 check(+await raw('eth_chainId',[])===r.source&&hash(b.hash),'WRONG_SOURCE_CHAIN')
 const tag=b.number
 const code=async(a,h)=>check(keccak256(await raw('eth_getCode',[a,tag]))===h,'CONTRACT_CHANGED')
 const proxy=async(x,slot)=>{
  const [ptr]=await Promise.all([raw('eth_getStorageAt',[x.address,slot,tag]),code(x.address,x.hash),code(x.implementation,x.runtime)])
  check(/^0x[\da-f]{64}$/i.test(ptr)&&BigInt(ptr)===BigInt(x.implementation),'IMPLEMENTATION_CHANGED')
 }
 async function read(to,name,args=[]){
  const out=await raw('eth_call',[{to,data:abi.encodeFunctionData(name,args)},tag])
  const [v]=abi.decodeFunctionResult(name,out)
  check(eq(abi.encodeFunctionResult(name,[v]),out),'INVALID_ROUTE_DATA')
  return v
 }
 const t=r.token.address,w=r.wallet.address
 const [token,dp,paused,offline,dex,fee,registered,balance,allowance,native]=await Promise.all([
  read(w,'token'),read(t,'decimals'),read(w,'paused'),read(w,'isDexForwardingDisabled'),
  read(w,'enabledDestinationDexes',[0]),read(w,'newCoreAccountFee'),
  raw('eth_call',[userCall(r),tag]),read(t,'balanceOf',[who]),read(t,'allowance',[who,w]),
  raw('eth_getBalance',[who,tag]),proxy(r.wallet,walletSlot),proxy(r.token,tokenSlot)])
 check(token===t&&dp===6n,'WRONG_TOKEN')
 check(!paused&&!offline&&dex===true,'PERPS_FORWARDING_UNAVAILABLE')
 check(/^0x0{63}[01]$/.test(registered),'UNVERIFIED_REGISTRATION')
 check((await raw('eth_getBlockByNumber',[tag,false])).hash===b.hash,'REORG')
 return {balance,allowance,native:BigInt(native),fee8:fee,exists:BigInt(registered)===1n,block:b}
}
function payload(r,from,amount,kind){
 check([r.user,r.treasury].includes(getAddress(from))&&amount>0n&&amount*100n<1n<<64n,'INVALID_FUNDING_SCOPE')
 check(['approve','deposit'].includes(kind),'WRONG_METHOD')
 const w=r.wallet.address
 return {from:getAddress(from),value:'0x0',to:kind==='approve'?r.token.address:w,
  data:kind==='approve'?abi.encodeFunctionData('approve',[w,amount]):abi.encodeFunctionData('depositFor',[r.user,amount,0])}
}
function intent(r,who,amount,a,v,control,now=Date.now()){
 check(a?.account===r.user&&a.chain===r.chain&&a.plan===r.plan&&a.hyper===r.source&&a.verified===true,'UNVERIFIED_MARGIN')
 check([a.at,a.l1At,+v.block.timestamp*1000].every(x=>Number.isSafeInteger(x)&&x<=now+1500&&now-x<15000),'STALE_SOURCE')
 check(a.registered===true&&v.exists===true&&a.mode==='default','ACCOUNT_NOT_READY')
 check(who===r.user||who===r.treasury&&control===true,'VERIFY_ACCOUNT_CONTROL')
 check(v.balance>=amount,'INSUFFICIENT_BALANCE')
 check(v.native>0n,'INSUFFICIENT_GAS')
 check(v.allowance===0n||v.allowance>=amount,'RESET_PARTIAL_ALLOWANCE')
 const kind=v.allowance>=amount?'deposit':'approve'
 return {kind,tx:payload(r,who,amount,kind),chain:r.source,account:r.user,plan:r.plan,
  amount:String(amount),before:String(a.free),net:String(BigInt(a.free)+amount),allowance:String(v.allowance)}
}
function checkReceipt(r,item,tx,receipt,block){
 const {kind,amount}=item
 const expected=payload(r,item.tx.from,BigInt(amount),kind)
 check(item.plan===r.plan&&item.chain===r.source&&item.account===r.user&&hash(item.hash)&&tx.hash===item.hash&&
  tx.blockHash===block.hash&&tx.blockNumber===block.number&&+tx.chainId===r.source&&tx.input===expected.data&&
  eq(tx.to,expected.to)&&eq(tx.from,expected.from)&&BigInt(tx.value)===0n&&BigInt(tx.nonce)===BigInt(item.nonce)&&
  receipt.transactionHash===item.hash&&eq(receipt.from,expected.from)&&eq(receipt.to,expected.to)&&
  receipt.blockHash===block.hash&&receipt.blockNumber===block.number&&block.transactions?.[+receipt.transactionIndex]===item.hash,'RECEIPT_MISMATCH')
 if(receipt.status==='0x0')return false
 check(receipt.status==='0x1','INVALID_STATUS')
 const logs=receipt.logs.filter(l=>eq(l.address,r.token.address)&&l.transactionHash===item.hash&&
  l.blockHash===block.hash&&!l.removed).map(l=>{try{return abi.parseLog(l)}catch{return null}})
 check(logs.filter(e=>e?.name===(kind==='approve'?'Approval':'Transfer')&&eq(e.args[0],expected.from)&&
  eq(e.args[1],r.wallet.address)&&e.args[2]===BigInt(amount)).length===1,'TOKEN_EVENT_MISSING')
 // A fallback to Spot emits Transfer(recipient, system, amount), not Transfer(wallet,...).
 if(kind==='deposit')check(receipt.logs.some(l=>{
  if(!eq(l.address,r.wallet.address)||l.removed||l.transactionHash!==item.hash||l.blockHash!==block.hash)return false
  try{const e=abi.parseLog(l);return e?.name==='Transfer'&&eq(e.args[0],r.wallet.address)&&e.args[2]===BigInt(amount)}catch{return false}
 }),'FORWARDING_NOT_CONFIRMED')
 if(kind==='deposit')check(receipt.logs.filter(l=>{
  if(!eq(l.address,r.wallet.address)||l.removed||l.transactionHash!==item.hash||l.blockHash!==block.hash)return false
  try{const e=abi.parseLog(l);return e?.name==='SendAsset'&&eq(e.args[0],r.user)&&e.args[1]===BigInt(amount)*100n&&e.args[2]===0n}catch{return false}
 }).length===1,'PERPS_COMMAND_MISSING')
 return true
}
function credit(r,item,d,events,ledger){
 if(item.kind!=='deposit'||!item.finalized||!item.confirmed||item.plan!==r.plan||item.account!==r.user||
  item.chain!==r.source||!hash(item.hash)||!d?.verified||d.account!==r.user||d.plan!==r.plan||d.chain!==r.chain||
  d.hyper!==r.source||!d.registered||d.mode!=='default'||!(d.at>=item.includedAt&&d.l1At>=item.includedAt))return 'Pending Confirmation'
 const rows=events.filter(e=>e.hash===item.hash&&e.kind==='Perps credit'&&e.amount===item.amount&&
   e.time>=item.includedAt&&e.time<=d.at&&e.user===r.user)
 if(rows.length!==1||BigInt(d.free)<BigInt(item.net))return 'Recovery Required'
 return ledger?.account===r.user&&ledger.amm===r.amm&&ledger.mandate===r.mandate&&ledger.marginFresh===true&&
  ledger.positionFresh===true&&Number(ledger.marginAt)*1000>=rows[0].time&&Number(ledger.positionAt)*1000>=rows[0].time&&
  BigInt(ledger.margin)===BigInt(d.free)&&BigInt(ledger.position)===BigInt(d.perp)?'Reconciled':'Credited'
}
module.exports={scope,probe,abi,userCall,payload,quantity,intent,checkReceipt,credit,eq}
