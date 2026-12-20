// All quantities remain integers. Observations are scoped to one mandate and one exchange market.
const {AbiCoder,keccak256,toUtf8Bytes,parseUnits,formatUnits,getAddress,ZeroHash}=require('ethers')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const coder=AbiCoder.defaultAbiCoder()
const digest=x=>keccak256(toUtf8Bytes(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v)))
const max=(a,b)=>a>b?a:b
const fresh=(time,now=Date.now())=>Number.isSafeInteger(time)&&time>0&&time<=now+1500&&now-time<15000
function amount(value){
 check(typeof value==='string'&&/^-?\d{1,38}(\.\d{1,18})?$/.test(value),'Invalid exchange balance')
 return parseUnits(value,18)
}
function accountState(data,coin){
 check(fresh(data?.time)&&Array.isArray(data.assetPositions)&&data.marginSummary,'Missing or stale account')
 const seen=new Set()
 let position=0n
 for(const item of data.assetPositions){
  const row=item?.position
  check(typeof row?.coin==='string'&&row.coin.length>0&&!seen.has(row.coin),'Ambiguous exchange position')
  seen.add(row.coin)
  const size=amount(row.szi)
  if(row.coin===coin)position=size
 }
 const m=data.marginSummary,used=amount(m.totalMarginUsed)
 check(used>=0n&&(!('totalNtlPos' in m)||data.assetPositions.length>0||amount(m.totalNtlPos)===0n),'Inconsistent margin summary')
 return {position,margin:amount(m.accountValue)-used,time:data.time}
}
function instrument(net){
 const id=net.env==='testnet'?998:999
 check(net.chain===id||net.chain===id*100+1,'No verified HYPE mapping')
 return {id,index:id===998?135:159}
}
// Hyperliquid L1Read.sol. For Elysium this is a separate HyperEVM observation.
async function native(net,call,user){
 const {id,index}=instrument(net)
 const [block,chain]=await Promise.all([call('eth_getBlockByNumber',['latest',false]),call('eth_chainId',[])])
 check(BigInt(chain)===BigInt(id)&&/^0x[0-9a-f]{64}$/i.test(block?.hash)&&/^0x[0-9a-f]+$/i.test(block.number),'Wrong HyperEVM network or block')
 const time=Number(BigInt(block.timestamp))*1000
 const read=async(address,types,args,output)=>{
  const to='0x'+address.padStart(40,'0'),data=coder.encode(types,args)
  const raw=await call('eth_call',[{to,data},block.number])
  const values=coder.decode(output,raw)
  check(coder.encode(output,values)===raw.toLowerCase(),'Malformed L1Read response')
  return values
 }
 const [[instrumentInfo],[lots],[equity,used]]=await Promise.all([
  read('80a',['uint32'],[index],['tuple(string,uint32,uint8,uint8,bool)']),
  read('800',['address','uint16'],[user,index],['int64','uint64','int64','uint32','bool']),
  read('80f',['uint32','address'],[0,user],['int64','uint64','uint64','int64'])])
 check(instrumentInfo[0]==='HYPE'&&instrumentInfo[2]===2n,'HYPE instrument or precision changed')
 const [verify,endChain]=await Promise.all([call('eth_getBlockByNumber',[block.number,false]),call('eth_chainId',[])])
 check(verify?.hash===block.hash&&verify.number===block.number&&verify.timestamp===block.timestamp&&fresh(time)&&
  BigInt(endChain)===BigInt(id),'Reorganized or stale HyperEVM observation')
 return {source:'HyperEVM L1Read',id,index,user:getAddress(user),coin:'HYPE',height:block.number,hash:block.hash,
  time,position:lots*10n**16n,free:max(0n,equity-used)}
}
async function capture(c,post,user,signal){
 const {id,index}=instrument(c)
 const [data,orders]=await Promise.all(['clearinghouseState','openOrders'].map(type=>post(c.infoURL,{type,user},signal)))
 check(Array.isArray(orders)&&orders.length===0,'Resolve outstanding exchange orders first')
 const state=accountState(data,'HYPE')
 check(state.position%10n**16n===0n,'Unexpected HYPE lot size')
 return {source:'Hyperliquid Info',id,index,user:getAddress(user),coin:'HYPE',time:state.time,position:state.position,
  free:max(0n,state.margin/10n**12n),responseHash:digest(data)}
}
function observation({c,h,guard,info,l1,first}){
 const {id,index}=instrument(c)
 check(guard.active===ZeroHash,'Settle the active proposal before resetting position')
 const source=l1||info
 for(const sample of [info,source]){
  check(sample.id===id&&sample.index===index&&sample.coin==='HYPE'&&sample.user===getAddress(h.values.account)&&fresh(sample.time),'Wrong or expired account observation')
 }
 check(info.source==='Hyperliquid Info'&&(!l1||l1.source==='HyperEVM L1Read'),'Wrong source')
 const time=BigInt(Math.floor(source.time/1000)),next=guard.sequence+1n
 check(time>guard.lastObservation,'Obtain a later observation and retry')
 if(l1){
  check(first?.evidence&&first.evidence!==ZeroHash&&first.next===next&&first.market===h.values.marketId&&first.user===source.user,'Witness a new observation first')
  check(BigInt(Math.floor(Date.now()/1000))<=first.observedAt+h.values.maxAge,'Witness window expired')
  check(time>first.observedAt,'HyperEVM block must follow Witness')
  check(l1.position===info.position&&first.size===l1.position,'Position changed. Repeat independent observations.')
 }
 const free=l1&&info.free<l1.free?info.free:source.free
 const proof={domain:'Balanca.Position.v1',chain:c.chain,mandate:h.address,market:h.values.marketId,next,epoch:guard.roleEpoch,
  source,free,first:l1?first.evidence:undefined,info:l1?info:undefined}
 const args=[source.user,h.values.marketId,next,source.position,free,time,digest(proof)]
 return {proof,args:l1?[first.evidence,args]:[args]}
}
function status(guard,reported,core,now=Date.now()){
 const valid=guard.marginFresh&&guard.nativeAligned&&guard.positionAt>0n&&Math.floor(now/1000)<=Number(guard.positionAt+guard.maxAge)
 const observed=core&&fresh(core.observedAt,now)
 const delta=observed?core.position-reported.position:null
 const matches=delta===0n
 return {valid,observed,delta,matches,label:!observed?'Unavailable · refresh exchange data':
   (matches?'Matched':'Divergent')+' · '+formatUnits(delta,18)+' HYPE (exchange − contract)',
   protection:!valid?'Expired or unconfirmed · reconcile':!matches?'Unverified · compare observations':'Current at last check'}
}
module.exports={digest,native,capture,observation,accountState,status,fresh}
