'use strict'
// A separate gate for a previously refused, *never broadcast* sell.
// It cannot send, sign, delete, or reset anything. No default permission.
// The original stop, digest, fee, setup and timing rows stay in the journal.
const {check,predict}=require('../../vault/intent239.cjs')
const E=require('../../vault/node_modules/ethers')
const c=require('./release.json'),p=require('./acceptance.json')
const net=require('./network.cjs')
const setup=[
 {
  "hash": "0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2",
  "block": 32129791,
  "blockHash": "0x88019fd460c59e2ea83d28a966a6d29b510c2976c8ddf1efad3f9d51574f7a64",
  "gas": "57648",
  "cost": "28881648000000",
  "owner": "0x6903eB5d8796f60554f8AD9cfD64C920F6230C57",
  "nonce": 0
 },
 {
  "hash": "0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1",
  "block": 32129814,
  "blockHash": "0x1b64e2f8391ec6f25727ec75f30a35e2390162048e8f1d9e0eeec9d4b4e70d41",
  "gas": "53414",
  "cost": "26760414000000",
  "owner": "0x6903eB5d8796f60554f8AD9cfD64C920F6230C57",
  "nonce": 1
 },
 {
  "hash": "0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896",
  "block": 32129802,
  "blockHash": "0xad914543a45dc3b3027c7485b9abc699e4af3049fe3712c8be84229236d2fd0d",
  "gas": "56351",
  "cost": "28231851000000",
  "owner": "0x003337e5FC6E292518Fe382F549ea3233e5Cc98a",
  "nonce": 0
 }
]
function eligible({approval,old,row,stop,prepared,setupRecords,orderCount,hasSecond,alreadyUsed}){
 check(!alreadyUsed&&!prepared&&!hasSecond&&orderCount===1&&stop?.reason==='ACCEPTANCE_FAILED','REFUSAL_STATE')
 check(E.isHexString(approval,32)&&approval===old?.digest&&approval===row?.id&&
   old.intent.owner===p.addresses[1]&&old.intent.buy===false&&old.intent.size===p.trade&&old.intent.nonce==='0'&&
   old.intent.marketNonce==='0'&&Number.isSafeInteger(+old.intent.expires)&&+old.intent.expires>0,'REFUSAL_DIGEST')
 check(row.owner===old.intent.owner&&row.nonce==='0'&&row.stage==='REFUSED'&&row.reason==='PROOF_REFUSED'&&
   row.hash===null&&row.tries===1&&Number.isSafeInteger(row.proofStart)&&row.proofStart>0&&
   [row.proofEnd,row.sent,row.ack,row.included,row.final].every(v=>v===null),'AMBIGUOUS')
 check(setup.every(({hash,owner,nonce,block,blockHash,cost},j)=>{
  const a=setupRecords[j]
  return a?.owner===owner&&a.nonce===nonce&&a.hash===hash&&a.block===block&&
   a.blockHash===blockHash&&a.gasCost===cost&&a.included>0
 }),'SETUP_CHANGED')
}
function wallets(states){
 check(states.length===3,'ACCOUNTS')
 for(const [j,v] of states.entries()){
  const fees=setup.filter(s=>s.owner===p.addresses[j]).reduce((n,r)=>n+BigInt(r.cost),0n)
  const g=BigInt(p.funded[j])-fees-(j===1?BigInt(p.wrap):0n)
  check(v.nonce===[0,2,1][j]&&v.pending===v.nonce&&v.auth===0n&&v.gas===g&&v.amounts.length===2&&
   v.amounts[0].length===2&&v.amounts[1].length===2&&v.amounts[0].every(a=>a===(j===1?BigInt(p.wrap):0n))&&
   v.amounts[1].every(a=>a===(j===2?BigInt(p.buyMax):0n)),'BALANCES_CHANGED')
 }
}
async function proven(rpcs,expires){
 const blocks=await Promise.all(rpcs.map(r=>r.getBlock('finalized')))
 const height=Math.min(...blocks.map(b=>b.number))
 if(blocks.some(b=>b.timestamp<=expires)||height<Math.max(...setup.map(r=>r.block)))return null
 const final=await net.paired(rpcs,async r=>{
  const b=await r.getBlock(height)
  check(b.number===height&&b.timestamp>expires,'FINALITY')
  await Promise.all(setup.map(async item=>{
   const [rc,header]=await Promise.all([r.getTransactionReceipt(item.hash),r.getBlock(item.block)])
   check(rc?.status===1&&rc.hash===item.hash&&rc.from===item.owner&&rc.blockNumber===item.block&&
     rc.blockHash===item.blockHash&&rc.fee===BigInt(item.cost)&&rc.gasUsed===BigInt(item.gas)&&
     header.hash===rc.blockHash&&header.transactions[rc.index]===rc.hash,'REORG')
  }))
  return {height,stamp:b.timestamp,hash:b.hash}
 })
 const h=await net.head(rpcs)
 check(h.time>expires&&h.number>=height,'FINALITY')
 const [accounts]=await Promise.all([Promise.all(p.addresses.map(w=>net.balances(rpcs,w,h))),net.pinCode(rpcs,h),
  net.paired(rpcs,async r=>{
   const amm=new E.Contract(c.amm,['function nonces(address) view returns(uint256)','function paused() view returns(bool)'],r)
   const opts={blockTag:h.number}
   const ns=await Promise.all(p.addresses.slice(1).map(w=>amm.nonces(predict(c.router,c.implementation,w),opts)))
   check(ns.every(n=>n===0n)&&!await amm.paused(opts)&&(await r.getBlock(h.number)).hash===h.hash,'MARKET_CHANGED')
   return true
  })])
 wallets(accounts)
 return final
}
module.exports={eligible,wallets,proven}
