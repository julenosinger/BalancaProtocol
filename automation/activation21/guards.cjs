'use strict'
const {check}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const C=require('../chain.cjs')
const {fresh}=require('../../vault/positions.cjs')
const lanes=Object.freeze({reporter:'observe',verifier:'attest',witness:'attestPosition',reconciler:'reconcilePosition'})
function locked(env,key,role){
 const n=profiles[key]?.network
 check(n&&env.CHAIN_ID===String(n.chain)&&env.ENVIRONMENT===key&&env.AUTOMATION_ENABLED==='false'&&
  env.AUTO_HEDGE_ENABLED==='false'&&env.DRY_RUN==='true'&&env.MAX_DAILY_WRITES==='0','RELEASE_LOCKED')
 const allowed=Object.hasOwn(lanes,role)?role.toUpperCase()+'_PRIVATE_KEY':null
 check(Object.keys(env).every(k=>!/(?:SECRET|SEED|PRIVATE|MNEMONIC|PASSWORD|TOKEN|_API_KEY)/i.test(k)||k===allowed),'ROLE_ISOLATION')
 return n.chain
}
function budget(estimate,gasPrice,balance){
 const gas=BigInt(estimate),price=BigInt(gasPrice),available=BigInt(balance)
 check(gas>0n&&price>0n&&available>=0n,'INVALID_GAS')
 const ceiling=(gas*12n+9n)/10n
 check(ceiling<=500000n,'GAS_LIMIT')
 const cost=ceiling*price
 return {estimate:String(gas),ceiling:String(ceiling),priceWei:String(price),costWei:String(cost),
  deficitWei:String(cost>available?cost-available:0n),bareWei:String(gas*price)}
}
function windowAt(latest,finalized){
 for(const b of [latest,finalized]){
  check(C.hash(b?.hash)&&C.quantity(b.number)>0n&&C.quantity(b.timestamp)>0n,'BAD_HEADER')
 }
 const gap=Number(BigInt(latest.timestamp)-BigInt(finalized.timestamp))
 check(Number.isSafeInteger(gap)&&gap>=0&&BigInt(latest.number)>=BigInt(finalized.number)&&
  (latest.number!==finalized.number||latest.hash===finalized.hash),'FINALITY_INCONSISTENT')
 return {gapSeconds:gap,withinPriceWindow:gap<30,withinPositionWindow:gap<300,provesNextInclusion:false}
}
function inspectTape(tape,spec,now=Date.now()){
 const ctx=tape?.context,ext=tape?.external,idx=spec.index
 check(tape?.chain===spec.network.chain&&tape.key===spec.network.env&&tape.coin==='HYPE'&&tape.index===idx&&
  ctx?.index===idx&&ctx.szDecimals===2&&ext?.index===idx&&ext.chain===spec.hyper.chain&&C.hash(ext.hash),'SOURCE_IDENTITY')
 check([tape.started,ctx.received,ext.time].every(t=>fresh(t,now)),'STALE_SOURCE')
 const m=BigInt(ctx.mark),o=BigInt(ctx.oracle),lm=BigInt(ext.mark),lo=BigInt(ext.oracle)
 for(const n of [m,o,lm,lo])check(n>0n&&n%1000000000000n===0n,'BAD_UNITS')
 const gap=(a,b)=>(a>b?a-b:b-a)*10000n
 const agree=(a,b)=>gap(a,b)<=b*100n
 return {asset:'HYPE',index:idx,szDecimals:2,hyperChain:ext.chain,block:ext.height,hash:ext.hash,
  time:ext.time,infoAt:ctx.received,mark:String(m),oracle:String(o),externalMark:String(lm),externalOracle:String(lo),
  funding:ctx.funding,divergenceBps:Number((gap(m,o)+o-1n)/o),agree:agree(m,lm)&&agree(o,lo),
  validSpread:agree(m,o)&&agree(lm,lo),sameEconomicSource:true}
}
function checkIdentity(key,role,profile,account,derive){
 if(!profile)return 'NO_VERIFIED_DEPLOYMENT'
 if(!Object.hasOwn(lanes,role)||account!==profile[role])return 'ROLE_MISMATCH'
 if(!key)return 'NOT_CONFIGURED'
 try{return /^0x[a-fA-F0-9]{64}$/.test(key)&&derive(key)===account?'MATCH':'KEY_MISMATCH'}
 catch{return 'KEY_MISMATCH'}
}
module.exports={lanes,locked,budget,windowAt,inspectTape,checkIdentity}
