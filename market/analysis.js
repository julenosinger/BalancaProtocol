const MarketAnalysis=(()=>{
'use strict'
const {SCALE, check, fresh} = typeof module==='object'?require('./sources'):MarketSources
const BPS = 10000n
const abs = x => x<0n ? -x : x
const ceil = (x,y) => (x+y-1n)/y
const magnitude = (x,y) => ceil(abs(x)*BPS,y)
const signedBps = (x,y) => x<0n ? -magnitude(x,y) : magnitude(x,y)
function integerRoot(n) {
  if (n<2n) return n
  let x=n, next=(x+1n)/2n
  while (next<x) { x=next; next=(x+n/x)/2n }
  return x
}

// Comparable, regularly spaced historical midpoints only. No annualization.
function volatility(samples, book) {
  if (!samples.length) return null
  check(samples.length>=3 && samples.length<=256 && book.value, 'history length')
  const step=samples[1].time-samples[0].time
  let squares=0n
  for (const [i,s] of samples.entries()) {
    check(s.source===book.source && s.env===book.env && s.asset===book.asset &&
      Number.isSafeInteger(s.time) && s.time>0 && typeof s.mid==='bigint' && s.mid>0n &&
      step>0 && (!i || s.time-samples[i-1].time===step), 'history mismatch')
    if (i) {
      const previous=samples[i-1].mid
      const change=(s.mid-previous)*SCALE/previous
      squares+=change*change
    }
  }
  const last=samples.at(-1), {bids,asks,time}=book.value
  check(last.time===time && last.mid===(bids[0].price+asks[0].price)/2n,'history endpoint')
  return {intervalMs:step,rmsBps:integerRoot(squares/BigInt(samples.length-1))*BPS/SCALE,
    latestBps:signedBps(last.mid-samples.at(-2).mid,samples.at(-2).mid)}
}

function estimate(levels, size, buy) {
  let remaining=size, gross=0n
  for (const level of levels) {
    const fill=remaining<level.size ? remaining : level.size
    gross+=level.price*fill
    remaining-=fill
    if (!remaining) break
  }
  const filled=size-remaining
  if (!filled) return {filled,remaining,vwap:null,slippageBps:null,impactCost:null,quote:null}
  const reference=levels[0].price*filled
  const impact=abs(gross-reference)
  return {filled,remaining,vwap:buy?ceil(gross,filled):gross/filled,
    slippageBps:magnitude(impact,reference),impactCost:ceil(impact,SCALE),
    quote:buy?ceil(gross,SCALE):gross/SCALE}
}

// Cross-provider observations are comparable only at a matching attested source point.
function reconcile(left,right,at=Date.now()) {
  if (!left?.source || !right?.source || left.source===right.source ||
    !fresh(left.time,at) || !['testnet','mainnet'].includes(left.env) ||
    left.venue!=='default perp' || left.unit!=='USD/base Q18' ||
    !['bid','ask','mark','oracle'].includes(left.field) ||
    !['env','asset','venue','field','unit','time'].every(k=>left[k]!=null && left[k]===right[k]) ||
    typeof left.value!=='bigint' || typeof right.value!=='bigint' || left.value<=0n || right.value<=0n) return {status:'uncomparable'}
  return {status:left.value===right.value?'match':'conflict', delta:left.value-right.value,left,right}
}

function analyze(observed, order, policy, history=[]) {
  const {book,context,rpc,el1}=observed
  const {side,size}=order
  check(['buy','sell'].includes(side) && typeof size==='bigint' && size>0n,'invalid order')
  const issues=[]
  const metrics=['spreadBps','basisBps','slippageBps','rmsBps','latestBps','funding']
  check(Object.keys(policy??{}).every(key=>metrics.includes(key)),'unknown policy')

  for (const item of [book,context,rpc]) {
    if (!item.value) issues.push(item.source+' '+item.error)
    for (const field of item.value?.issues||[]) issues.push('invalid '+field)
  }
  const ctx=context.value
  const bid=book.value?.bids[0]?.price??null
  const ask=book.value?.asks[0]?.price??null
  const mid=bid && ask ? (bid+ask)/2n : null
  const spreadBps=mid ? magnitude(ask-bid,mid) : null
  const basisBps=ctx?.mark && ctx.oracle ? signedBps(ctx.mark-ctx.oracle,ctx.oracle) : null
  // A dislocation larger than the full inside spread is a diagnostic, never an execution threshold.
  if (mid && ctx?.oracle && ctx.mark && abs(ctx.mark-ctx.oracle)>ask-bid) {
    issues.push('oracle-mark gap exceeds inside spread')
  }
  const depth=levels=>levels.reduce((sum,l)=>sum+l.size,0n)
  const liquidity=book.value ? {bid:depth(book.value.bids),ask:depth(book.value.asks)} : null
  if (!mid) issues.push('no two-sided midpoint')
  const lot=ctx ? 10n**BigInt(18-ctx.szDecimals) : null
  const validLot=lot && size%lot===0n && (!book.value ||
    [...book.value.bids,...book.value.asks].every(l=>l.size%lot===0n))
  if (!validLot) issues.push('unverified size increment')
  const execution=book.value && validLot ? estimate(side==='buy'?book.value.asks:book.value.bids,size,side==='buy') : null
  if (execution?.remaining) issues.push('insufficient visible depth')
  let movement=null
  try { movement=volatility(history,book) } catch { issues.push('invalid history') }
  for (const [name,value] of Object.entries({spreadBps,basisBps,slippageBps:execution?.slippageBps,
    rmsBps:movement?.rmsBps,latestBps:movement?.latestBps,funding:ctx?.funding})) {
    if (!Object.hasOwn(policy??{},name)) continue
    const limit=policy[name]
    check(typeof limit==='bigint' && limit>=0n,'invalid policy')
    if (value==null) issues.push(name+' unavailable')
    else if (abs(value)>limit) issues.push(name+' exceeds limit')
  }
  const comparisons={}
  for (const [field,value] of Object.entries({bid,ask,mark:ctx?.mark,oracle:ctx?.oracle})) {
    const record=['bid','ask'].includes(field)?book:context
    const peer={source:record.source,env:record.env,asset:record.asset,field,
      time:record.value?.time,venue:'default perp',unit:'USD/base Q18',value}
    comparisons[field]=reconcile(el1.value?.[field],peer)
    if (comparisons[field].status==='conflict') issues.push('source conflict '+field)
  }
  // No protocol inventory reader or confirmed position exists in the baseline.
  const degraded=issues.length>0
  const unavailable=!book.value && !ctx
  return {observed,order:{side,size},derived:{bid,ask,mid,spreadBps,basisBps,liquidity,movement},
    estimates:{execution},comparisons,issues,quality:unavailable?'unavailable':degraded?'degraded':'API only',
    hedge:{inventory:null,target:null,net:null,confirmedPosition:null,residual:null,
      availableMargin:null,protectionCost:null,executionRisk:'blocked',canExecute:false,
      blockers:['unverified EL1Read','unverified protocol inventory and account',...issues]}}
}

// Offline scenario arithmetic. Live reports never accept a caller-supplied inventory.
function scenario(input) {
  const {env,inventory,target,position,margin,required}=input
  check(env==='simulation' && [inventory,target,position,margin,required].every(x=>typeof x==='bigint') &&
    [inventory,target,margin,required].every(x=>x>=0n),'invalid simulation')
  const net=inventory+position
  return {env,net,residual:net-target,insufficientMargin:margin<required,canExecute:false}
}
function candleVolatility(history){
    const last=history.at(-1)
    return volatility(history,{...last,value:{time:last.time,bids:[{price:last.mid}],asks:[{price:last.mid}]}})
  }
  return {analyze,reconcile,scenario,candleVolatility,estimate}
})()
if(typeof module==="object")module.exports=MarketAnalysis
