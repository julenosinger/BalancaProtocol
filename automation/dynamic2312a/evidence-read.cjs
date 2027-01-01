'use strict'
// Per-observer read adapter. Only caller-supplied read-only, budgeted transports.
// No private Worker, endpoint, signer, retry, cache, funding or order submission.
const E=require('../../vault/node_modules/ethers')
const Signed=require('./signed-source.cjs')
const coder=E.AbiCoder.defaultAbiCoder()
const check=(ok,m)=>{if(!ok)throw Error(m)}
const equal=(a,b)=>E.getAddress(a)===E.getAddress(b)
const word=v=>E.isHexString(v,32)&&v!==E.ZeroHash
const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
const commit=raw=>E.keccak256(E.toUtf8Bytes(raw))
function parse(raw){
 check(typeof raw==='string'&&raw.length>0&&raw.length<=1048576,'Raw response')
 return JSON.parse(raw)
}
function decimal(s,n){
 check(typeof s==='string'&&/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(s),'Decimal')
 return E.parseUnits(s,n)
}
function infoState(raw,orders){
 const s=parse(raw),o=parse(orders)
 check(Array.isArray(o)&&o.length===0&&Array.isArray(s.assetPositions)&&s.assetPositions.length<=1,'Outstanding exposure')
 const p=s.assetPositions[0]?.position
 check(!s.assetPositions.length||p?.coin==='HYPE','Other asset')
 const free=decimal(s.withdrawable,6)
 check(free>0n&&Number.isSafeInteger(s.time)&&s.time>0,'Margin')
 return {position:p?decimal(p.szi,18):0n,time:s.time,free,
  responseHash:commit(raw),ordersHash:commit(orders),openOrders:0n}
}
// Parent and successor must be canonical through two separate RPC sources.
async function canonical(sources,highest){
 check(sources.length===2&&sources[0].rpc!==sources[1].rpc&&sources.every(s=>typeof s.origin==='string'&&s.origin.trim())&&
  sources[0].origin.trim().toLowerCase()!==sources[1].origin.trim().toLowerCase(),'Distinct origins')
 const tips=await Promise.all(sources.map(async s=>{
  check(BigInt(await s.rpc.send('eth_chainId',[]))===999n,'HyperEVM only')
  const t=await s.rpc.send('eth_getBlockByNumber',['finalized',false])
  check(t&&word(t.hash)&&BigInt(t.number)>1n,'No finality')
  return t
 }))
 const min=tips.map(x=>BigInt(x.number)).reduce((a,b)=>a<b?a:b)
 const h=highest??min
 check(typeof h==='bigint'&&h>1n&&h<=min,'Unfinalized')
 const rows=await Promise.all(sources.map(async(s,i)=>{
  const at=n=>s.rpc.send('eth_getBlockByNumber',[E.toQuantity(n),false])
  const [a,b]=await Promise.all([at(h-1n),at(h)])
  check(a&&b&&BigInt(a.number)===h-1n&&BigInt(b.number)===h&&word(a.hash)&&word(b.hash)&&
   a.hash===b.parentHash&&a.hash!==b.hash&&(BigInt(tips[i].number)!==h||tips[i].hash===b.hash),'Header fork')
  return [a,b].map(t=>({chain:999,finalized:true,height:BigInt(t.number),hash:t.hash,time:Number(BigInt(t.timestamp))*1000}))
 }))
 for(let i=0;i<2;i++)check(rows[0][i].hash===rows[1][i].hash&&rows[0][i].time===rows[1][i].time,'Header conflict')
 return rows[0]
}
async function l1(policy,source,header){
 const rpc=source.rpc,tag=E.toQuantity(header.height)
 const calls=[]
 async function data(target,input,types){
  const encoded=await rpc.send('eth_call',[{to:addr(target),data:input},tag])
  check(E.isHexString(encoded)&&encoded!=='0x','Missing L1Read')
  const decoded=coder.decode(types,encoded)
  check(coder.encode(types,decoded)===encoded,'L1Read ABI')
  return {decoded,wire:[target,input,encoded]}
 }
 const asset=coder.encode(['uint32'],[159])
 const record=reply=>{calls.push(reply.wire);return reply.decoded}
 const [meta]=record(await data(0x80a,asset,['tuple(string,uint32,uint8,uint8,bool)']))
 check(meta[0]==='HYPE'&&meta[2]<=6n&&meta[3]*BigInt(policy.minimumMarginBps)>=10000n,'Asset identity or leverage')
 const factor=10n**meta[2]
 // The metered transport owns admission. Pair independent calls at the
 // same finalized tag and commit in canonical order, not completion order.
 const [priceRow,bookRow]=await Promise.all([
  data(0x807,asset,['uint64']),data(0x80e,asset,['uint64','uint64'])])
 const [positionRow,cashRow]=await Promise.all([
  data(0x813,coder.encode(['address','uint32'],[policy.hedge,159]),['int64','uint64','int64','uint32','bool']),
  data(0x803,coder.encode(['address'],[policy.hedge]),['uint64'])])
 const [[price],[bid,ask],[lots],[free]]=[priceRow,bookRow,positionRow,cashRow].map(record)
 check(free>0n&&price>0n&&bid>0n&&ask>=bid,'Unavailable price or collateral')
 check((await rpc.send('eth_getBlockByNumber',[tag,false]))?.hash===header.hash,'Header changed')
 return {oracle:price*factor,bid:bid*factor,ask:ask*factor,position:lots*(10n**18n/factor),free,
  responseHash:commit(JSON.stringify([header.hash,calls]))}
}
// The canonical issuer supplies the observation window and the order identity.
// Each observer re-reads data. Conflicting reads cannot be silently merged.
async function collect(policy,action,inputs,clock=Date.now){
 const {sources,info,risk,registry}=inputs
 const account=E.getAddress(policy.hedge)
 check(policy.chain===99901&&policy.mode==='SIGNED'&&account!==E.ZeroAddress&&
  policy.excluded.length&&!policy.excluded.some(x=>equal(x,account)),'Segregation')
 check([info,...sources].every(s=>typeof s.origin==='string'&&s.origin===s.origin.trim()&&s.origin)&&
  sources[1].origin===policy.readProvider&&info.origin===policy.infoProvider&&
  Array.isArray(policy.headerProviders)&&policy.headerProviders.length===2&&
  sources.every((s,i)=>policy.headerProviders[i]===s.origin)&&
  !sources.some(s=>s.origin.toLowerCase()===info.origin.toLowerCase()),'Source policy')
 const start=clock()
 const [first,second]=await canonical(sources,action.second)
 check(Number.isSafeInteger(first.time)&&first.time>0&&first.time<=second.time&&second.time<=clock()&&
  clock()-first.time<policy.maxAge*1000,'Stale headers')
 // Use the selected finalized header as the conservative lower bound for
 // the open-orders query. All observers must agree on this exact time.
 const ordersTime=second.time
 const [raw,orders,pair,bookRaw,candles,ledger]=await Promise.all([
  info.read({type:'clearinghouseState',user:account}),info.read({type:'openOrders',user:account}),
  Promise.all(sources.map(s=>l1(policy,s,second))),info.read({type:'l2Book',coin:'HYPE'}),
  inputs.closedCandles(Math.floor(start/60000)*60000),registry(account,policy.market)])
 const [peer,read]=pair
 check(['responseHash','free','position','oracle','bid','ask'].every(k=>read[k]===peer[k]),'Hedge sources disagree')
 const accountState=infoState(raw,orders)
 const margin=read.free<accountState.free?read.free:accountState.free
 check(ledger.chain===99901&&ledger.market===policy.market&&equal(ledger.account,account)&&ledger.exclusive===true&&
  ledger.reconciled===true&&ledger.pending===false&&ledger.openOrders===0n&&ledger.position===accountState.position&&
  ledger.position===read.position&&
  word(ledger.anchor)&&ledger.anchor===action.anchor.hash&&Number.isSafeInteger(ledger.time)&&ledger.time>=first.time&&
  ledger.time<=clock()&&!equal(ledger.legacyAccount,account)&&equal(ledger.legacyAccount,policy.excluded[0]),'Hedge reconciliation')
 const b=parse(bookRaw)
 check(b.coin==='HYPE'&&b.levels?.length===2,'Book')
 const [bids,asks]=b.levels.map(side=>side.map(x=>[decimal(x.px,6),decimal(x.sz,18)]))
 const limit=await risk({market:policy.market,account,anchor:second.hash,bookHash:commit(bookRaw),
  position:read.position,margin})
 check(limit.position===read.position&&limit.margin===margin&&
  limit.mandate===policy.mandate&&limit.market===policy.market&&limit.anchor===second.hash&&
  limit.bookHash===commit(bookRaw)&&equal(limit.account,account)&&limit.hedgeDepth>0n,'Mandate mismatch')
 const common={account,market:policy.market,asset:159,reconciled:true,pending:false,openOrders:0n}
 const packet={action:action.action,revision:action.revision,anchor:action.anchor,size:action.size,buy:action.buy,candles,
  info:{...common,...accountState,ordersTime,header:first,origin:'Info',provider:info.origin},
  read:{...common,...read,time:second.time,header:second,origin:'L1Read',provider:sources[1].origin,marginBps:limit.marginBps},
  book:{coin:b.coin,time:b.time,bids,asks,asset:159,hedgeDepth:limit.hedgeDepth,costBps:limit.costBps}}
 const now=clock()
 check(now>=start&&Math.floor(start/60000)===Math.floor(now/60000),'CANDLE_ROLLOVER')
 const f=Signed.frame(policy,packet,now)
 check(f.hedgeDepth<=f.bidDepth&&f.hedgeDepth<=f.askDepth,'Hedge exceeds book')
 return {packet,frame:f,submissionEnabled:false}
}
module.exports={collect,canonical,infoState}
