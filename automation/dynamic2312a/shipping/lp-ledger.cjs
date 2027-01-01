'use strict'
// Supplemental, read-only attribution. Pool fees are included in reserves.
// Never present historical attribution as a second redeemable asset.
const E=require('../../../vault/node_modules/ethers')
const ok=(v,k)=>{if(!v)throw Error('LP_'+k)}
const zero=E.ZeroAddress
function ledger(cfg,abi,s,logs){
 const pool=E.getAddress(cfg.pool),holder=E.getAddress(cfg.owner)
 const blocked=[pool,cfg.hedge,cfg.executor].map(E.getAddress)
 const iface=new E.Interface(abi)
 ok(cfg.chain===99901&&holder!==zero&&Array.isArray(logs)&&logs.length,'SCOPE')
 const balances=new Map(),balance=h=>balances.get(h)||0n
 const transfer=(who,delta)=>{
  const after=balance(who)+delta
  ok(who!==zero&&!blocked.includes(who)&&after>=0n,'BALANCE')
  balances.set(who,after)
 }
 let supply=0n,x=0n,y=0n,fees=0n,rev=-1n,capital=0n,paused=true,enabled=false
 let pending=null,height=-1,index=-1,anchor
 const totals={depositedWHYPE:0n,depositedUSDC:0n,redeemedWHYPE:0n,redeemedUSDC:0n,
  incomingShares:0n,outgoingShares:0n,attributedFeeFloorUSDC:0n,fractionalEvents:0}
 for(const l of logs){
  ok(l.removed===false&&E.getAddress(l.address)===pool&&E.isHexString(l.transactionHash,32)&&
   E.isHexString(l.blockHash,32)&&Number.isSafeInteger(l.blockNumber)&&l.blockNumber>0&&
   l.blockNumber<=s.at.blockTag&&Number.isSafeInteger(l.index)&&l.index>=0&&
   (l.blockNumber>height||l.blockNumber===height&&l.blockHash===anchor&&l.index>index),'ORDER')
  height=l.blockNumber;anchor=l.blockHash;index=l.index
  if(height===s.at.blockTag)ok(anchor===s.block,'ANCHOR')
  const decoded=iface.parseLog(l)
  ok(decoded,'EVENT')
  const {name,args:v}=decoded
  if(rev===-1n)ok(name==='Halt'&&v.paused===true,'GENESIS')
  if(pending)ok(pending.hash===l.transactionHash&&pending.block===anchor&&pending.event===name&&
    pending.account===v.owner&&pending.amount===v.shares&&v.shares>0n,'PAIR')
  if(name==='Approval'||name==='Cancelled')continue
  if(name==='Transfer'){
   const [from,to,n]=v
   if(from===zero||to===zero){
    const mint=from===zero
    pending={event:mint?'Joined':'Exited',hash:l.transactionHash,block:anchor,account:mint?to:from,amount:n}
   }else{
    // A zero ERC-20 transfer can originate from a non-holder. Still
    // validate its recipient exactly as the signed vault does.
    if(n)transfer(from,-n)
    transfer(to,n)
    if(from!==to&&from===holder)totals.outgoingShares+=n
    if(from!==to&&to===holder)totals.incomingShares+=n
   }
   continue
  }
  ok(v.revision===++rev,'REVISION')
  if(name==='Halt'){
   ok(rev===0n||v.paused!==paused,'HALT')
   paused=v.paused;enabled=false;continue
  }
  if(name==='TradingEnabled'){
   ok(supply>0n&&!paused&&!enabled,'ACTIVATION')
   enabled=true;continue
  }
  capital++
  if(name==='Settled'){
   ok(!paused&&enabled&&supply>0n&&v.input>0n&&v.output>0n,'TRADE')
   const fraction=v.poolFee*balance(holder)
   totals.attributedFeeFloorUSDC+=fraction/supply
   if(fraction%supply!==0n)totals.fractionalEvents++
   fees+=v.poolFee
   x+=v.buy?-v.output:v.input
   y+=v.buy?v.input:-v.output
  }else{
   ok(pending,'UNPAIRED')
   const join=name==='Joined',d=join?1n:-1n
   const {owner,shares,amountBase:w,amountUSD:u}=v
   if(join){
    ok(!paused&&w>0n&&u>0n&&(supply===0n?shares===w:
      w===(x*shares+supply-1n)/supply&&u===(y*shares+supply-1n)/supply),'DILUTION')
   }else ok(supply>=shares&&w===x*shares/supply&&u===y*shares/supply,'EXIT')
   if(owner===holder){
    totals[join?'depositedWHYPE':'redeemedWHYPE']+=w
    totals[join?'depositedUSDC':'redeemedUSDC']+=u
   }
   transfer(owner,d*shares);supply+=d*shares;x+=d*w;y+=d*u
   if(!supply)enabled=false
   pending=null
  }
  ok(supply>0n?x>0n&&y>0n:x===0n&&y===0n,'RESERVES')
 }
 ok(!pending&&rev===s.rev&&capital===s.capital&&paused===s.paused&&x===s.x&&y===s.y&&
  supply===s.supply&&balance(holder)===s.shares&&fees===s.fee,'RECONCILIATION')
 return {...totals,shares:s.shares,supply,block:s.block,market:cfg.market,
  redeemableWHYPE:supply?x*s.shares/supply:0n,redeemableUSDC:supply?y*s.shares/supply:0n,
  poolFeesUSDC:fees,feesAlreadyInReserves:true,additionalClaimUSDC:0n,tradingEnabled:enabled,
  evidenceOnly:true,executable:false}
}
module.exports={ledger}
