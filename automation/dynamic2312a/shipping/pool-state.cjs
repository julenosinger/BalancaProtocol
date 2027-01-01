'use strict'
// One pinned, read-only holder snapshot for the signed Mainnet route.
// No history, fee, price, or proof dependency for an exit.
const {isDeepStrictEqual:same}=require('node:util')
const E=require('../../../vault/node_modules/ethers')
const ok=(b,k)=>{if(!b)throw Error(k)}
async function height(routes,clock){
 const heads=await Promise.all(routes.map(({rpc})=>rpc.getBlock('latest')))
 const now=clock()
 ok(heads.length===2&&Number.isSafeInteger(now)&&heads.every(h=>Number.isSafeInteger(h?.number)&&
  h.number>0&&E.isHexString(h.hash,32)&&h.hash!==E.ZeroHash&&Number.isSafeInteger(h.timestamp)&&
  h.timestamp>0&&h.timestamp*1000<=now&&now-h.timestamp*1000<15000),'STALE_BLOCK')
 const h=Math.min(...heads.map(x=>x.number))
 if(heads[0].number===heads[1].number)ok(heads[0].hash===heads[1].hash,'FORK')
 return {height:h,hash:heads.find(x=>x.number===h).hash}
}
function holder(routes,clients,cfg,abi,clock){
 let pending
 const pools=routes.map(({rpc})=>new E.Contract(cfg.pool,abi,rpc))
 async function read(){
  const pin=await height(routes,clock)
  const rows=await Promise.all(clients.map(async(c,i)=>{
   const [s,trading]=await Promise.all([c.snapshotAt(pin.height),pools[i].tradingEnabled({blockTag:pin.height})])
   ok(s.block===pin.hash&&s.at.blockTag===pin.height&&typeof trading==='boolean'&&
    (!trading||!s.paused&&s.supply>0n),'FORK')
   return {...s,trading}
  }))
  const s=rows[0]
  ok(same(s,rows[1])&&s.shares<=s.supply&&(s.supply?s.x>0n&&s.y>0n:s.x===0n&&s.y===0n),'STATE_CHANGED')
  const age=BigInt(clock())-s.now*1000n
  ok(age>=0n&&age<15000n,'STALE_BLOCK')
  return Object.freeze({...s,at:Object.freeze(s.at)})
 }
 return ()=>pending??=read().finally(()=>{pending=null})
}
const w=n=>E.formatUnits(n,18),u=n=>E.formatUnits(n,6)
function position(s){
 const ratio=n=>s.supply?n*s.shares/s.supply:0n
 const amount=ratio(s.x),cash=ratio(s.y)
 const release=s.paused?'Deposits and swaps paused':s.trading?'Trading enabled on chain':'Deposits open · Trading closed'
 return {shares:w(s.shares),block:s.block,
  balances:'Block '+s.at.blockTag+' · '+release+' · Reserves '+w(s.x)+' WHYPE / '+u(s.y)+' USDC'+
   ' · Supply '+w(s.supply)+' PMX-LP · Your shares '+w(s.shares)+' PMX-LP ('+E.formatUnits(ratio(1000000n),4)+'%)'+
   ' · Redeemable '+w(amount)+' WHYPE + '+u(cash)+' USDC'+
   (s.shares>0n&&amount+cash===0n?' · Below redemption precision':'')+
   ' · Lifetime pool fees '+u(s.fee)+' USDC (already included in reserves)',
  hedge:'Coverage and net exposure unverified',activity:''}
}
function statement(v){
 ok(v.evidenceOnly===true&&v.executable===false&&v.feesAlreadyInReserves===true&&v.additionalClaimUSDC===0n,'LP_HISTORY')
 return 'Deposited '+w(v.depositedWHYPE)+' WHYPE + '+u(v.depositedUSDC)+' USDC · Redeemed '+
  w(v.redeemedWHYPE)+' WHYPE + '+u(v.redeemedUSDC)+' USDC · PMX-LP transferred in '+w(v.incomingShares)+
  ' / out '+w(v.outgoingShares)+' · Historical fee share (rounded down per trade) '+u(v.attributedFeeFloorUSDC)+
  ' USDC · Included in reserves, no separate claim or realized return.'
}
module.exports={height,holder,position,statement}
