// Exchange observations never use HedgeMandate.position as the source of a live position.
const {parseUnits,formatUnits,keccak256,solidityPacked,Interface}=require('ethers')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const Q=10n**18n,abs=x=>x<0n?-x:x,decimal=x=>parseUnits(String(x),18)
const human=x=>formatUnits(x,18)
const wrapped='0x5555555555555555555555555555555555555555'
function coinFor(c,base,unit){
 const whype=c.family==='HyperEVM'?wrapped:c.family==='Elysium'?c.wrapped:null
 return whype&&base.toLowerCase()===whype.toLowerCase()&&unit===Q?'HYPE':null
}
function exposure(base,position){
 const hundredths=base?-position*10000n/base:0n
 const ratio=(hundredths<0n?'-':'')+abs(hundredths)/100n+'.'+String(abs(hundredths)%100n).padStart(2,'0')+'%'
 return {absolute:base,residual:base+position,ratio:base?ratio:'—'}
}
function reconcileFills(rows,order,coin){
 const seen=new Map()
 let total=0n,fees=0n
 for(const r of rows){
  if(r.coin!==coin||r.oid!==order.oid)continue
  const key=String(r.tid)
  check(/^\d+$/.test(key)&&r.side===order.side&&decimal(r.sz)>0n,'Unexpected fill')
  if(seen.has(key)){check(seen.get(key)===JSON.stringify(r),'Conflicting fill');continue}
  seen.set(key,JSON.stringify(r))
  check(r.feeToken==='USDC','Unexpected fee asset')
  total+=decimal(r.sz);fees+=decimal(r.fee)
 }
 const expected=decimal(order.origSz)
 check(total<=expected,'Excess fills')
 return {status:total===0n?'No confirmed fills':total<expected?'Partial':'Filled',observed:human(total),expected:human(expected),fees:human(fees),trades:[...seen.keys()]}
}
async function observe(c,post,user,coin,signal){
 const query=(type,args={})=>post(c.infoURL,{type,...args},signal)
 const [meta,book,account,orders,fills,history,funding]=await Promise.all([
  query('metaAndAssetCtxs'),query('l2Book',{coin}),query('clearinghouseState',{user}),query('openOrders',{user}),
  query('userFills',{user}),query('historicalOrders',{user}).catch(()=>null),
  query('userFunding',{user,startTime:Date.now()-86400000}).catch(()=>null)])
 const index=meta[0].universe.findIndex(a=>a.name===coin&&!a.isDelisted)
 const now=Date.now(),fresh=t=>Number.isSafeInteger(t)&&Math.abs(now-t)<15000
 check(index>=0&&book.coin===coin&&fresh(book.time)&&fresh(account.time),'Stale or missing exchange snapshot')
 const asset=meta[0].universe[index],ctx=meta[1][index]
 check(Number.isInteger(asset.szDecimals)&&asset.szDecimals>=0&&asset.szDecimals<=6,'Unknown lot precision')
 const lot=10n**BigInt(18-asset.szDecimals)
 const state=require('./positions.cjs').accountState(account,coin)
 const pos=account.assetPositions.map(x=>x.position).filter(p=>p.coin===coin)
 check(pos.length<=1&&Array.isArray(orders)&&Array.isArray(fills),'Ambiguous position or history')
 const position=state.position, margin=account.marginSummary
 const [bid,ask]=book.levels.map(x=>x.length?decimal(x[0].px):null), mark=decimal(ctx.markPx),oracle=decimal(ctx.oraclePx)
 check(mark>0n&&oracle>0n&&book.levels.length===2&&[bid,ask].every(x=>x===null||x>0n)&&(bid===null||ask===null||ask>bid),'Invalid price')
 const trades=new Map()
 for(const f of fills.filter(x=>x.coin===coin)){
  check(/^\d+$/.test(f.tid)&&(!trades.has(f.tid)||JSON.stringify(trades.get(f.tid))===JSON.stringify(f)),'Invalid trade id')
  trades.set(f.tid,f)
 }
 const sum=(rows,fn)=>rows.length?human(rows.reduce((n,r)=>n+decimal(fn(r)),0n)):'—'
 const rows=[...trades.values()],funds=funding?.filter(r=>r.delta?.coin===coin)
 return {query,user,coin,index,lot,bid,ask,position,mark,oracle,orders,rows,observedAt:Math.min(book.time,account.time),
  margin:state.margin,
  metrics:{'Oracle / mark USD':ctx.oraclePx+' / '+ctx.markPx,'Bid / ask USD':(bid?human(bid):'no bid')+' / '+(ask?human(ask):'no ask'),'Funding rate':ctx.funding,
  'Perp position':human(position)+' '+coin,'Margin used USD':margin.totalMarginUsed,'Account value USD':margin.accountValue,
  'Unrealized P&L USD':pos[0]?.unrealizedPnl??'—','Realized P&L · recent fills USD':sum(rows,r=>r.closedPnl),
  'Funding · last 24 h USD':funds?sum(funds,r=>r.delta.usdc):'—','Open orders':orders.filter(r=>r.coin===coin).length,
  'Recent fills':rows.length,'Historical orders returned':history?.filter(r=>r.order?.coin===coin).length??'—'},
  history:history?.filter(r=>r.order?.coin===coin).slice(0,20)}
}
function withinBand(oracle,mark){
 return oracle>0n&&mark>0n&&abs(mark-oracle)*100n<=oracle
}
function decision(market,base,qty,floor){
 const {residual}=exposure(base,market.position)
 check(abs(residual)>0n&&qty>0n&&qty<=abs(residual)&&qty%market.lot===0n,'Use whole lots within the verified residual')
 check(market.orders.length===0,'Resolve open orders first')
 check((residual>0n?market.bid:market.ask)>0n,'No executable liquidity on this side')
 check(market.margin>=floor*10n**12n||abs(market.position+(residual>0n?-qty:qty))<abs(market.position),'Restore margin or reduce the position')
 check(withinBand(market.oracle,market.mark),'Mark deviates from oracle by over 1%')
 const order=residual>0n?-qty:qty
 check(market.position*order>=0n||qty<=abs(market.position),'Close the existing position first')
 return order
}
const orderId=(chain,mandate,id)=>keccak256(solidityPacked(['uint256','address','bytes32'],[chain,mandate,id])).slice(0,34)
function ticket(core,order,limit,mandate,id,chain,preview){
 const fillPrice=order>0n?core.ask:core.bid
 check(limit>0n&&abs(limit-core.mark)*100n<=core.mark,'Limit must be within 1% of mark')
 const cloid=orderId(chain,mandate,id)
 const p={order,position:core.position,index:core.index,lot:core.lot,limit,fillPrice}
 const exchange=preview('Exchange API',p,cloid)
 const writer=preview('HyperEVM',p,cloid)
 const iface=new Interface(['function sendRawAction(bytes)'])
 return {cloid,exchange,target:writer.target,data:iface.encodeFunctionData('sendRawAction',[writer.sendRawAction])}
}
module.exports={withinBand,observe,exposure,coinFor,ticket,decision,reconcileFills}

module.exports.orderId=orderId
