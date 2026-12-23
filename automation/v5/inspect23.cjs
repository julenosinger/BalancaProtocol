'use strict'
// Public read-only checkpoint. eth_call and eth_estimateGas only for the first CREATE.
const E=require('../../vault/node_modules/ethers'),{check,fresh}=require('./finality.cjs')
const {plan,artifact,runtime}=require('./plan.cjs')
const {config,post}=require('../../balances/common'),{pins}=require('../config.cjs')
async function inspect(){
 const p=plan('testnet',require('./testnet23.json')),from=p.roles.treasury
 async function batch(...q){
  const res=await post(config.testnet.elysium,q.map(([method,...params],i)=>({method,params,jsonrpc:'2.0',id:i+1})),undefined,24000)
  return q.map((v,i)=>{const r=res.find(x=>x.id===i+1);check(!r?.error&&r?.result!=null,v[0]+' '+r?.error?.code);return r.result})
 }
 const [chain,h]=await batch(['eth_chainId'],['eth_getBlockByNumber','latest',false])
 check(+chain===p.chain,'WRONG_CHAIN')
 const t=h.number,tx={from,data:p.actions[0].data,value:'0x0'}
 const addresses=[p.amm,p.proofs,p.mandate]
 const [nonce,pending,balance,price,...codes]=await batch(['eth_getTransactionCount',from,t],
  ['eth_getTransactionCount',from,'pending'],['eth_getBalance',from,t],['eth_gasPrice'],
  ...[...addresses,...Object.values(p.roles)].map(a=>['eth_getCode',a,t]),...addresses.map(a=>['eth_getTransactionCount',a,t]))
 check(BigInt(nonce)===p.limits.nonce&&nonce===pending&&codes.slice(0,12).every(x=>x==='0x')&&codes.slice(12).every(x=>x==='0x0'),'OCCUPIED')
 const token=new E.Interface(['function balanceOf(address) view returns (uint256)'])
 const [wh,us,w,u]=await batch(...[pins.base,pins.usd].map(a=>['eth_getCode',a,t]),
  ...[pins.base,pins.usd].map(to=>['eth_call',{to,data:token.encodeFunctionData('balanceOf',[p.amm])},t]))
 check(E.keccak256(wh)===pins.code.base&&E.keccak256(us)===pins.code.usd&&[w,u].every(v=>/^0x[0-9a-f]{64}$/.test(v)),'TOKEN')
 const [code,gas,again]=await batch(['eth_call',tx,t],['eth_estimateGas',tx,t],['eth_getBlockByNumber',t,false])
 check(again.hash===h.hash,'REORG')
 const observedAt=Date.now()
 let stale=false
 try{fresh(h,observedAt)}catch{stale=true}
 return {scope:'PUBLIC_ETH_CALL_ONLY',observedAt,chain:+chain,hash:h.hash,number:+t,time:+h.timestamp,stale,planHash:p.planHash,
  nonce:+nonce,pending:+pending,treasury:from,balanceWei:String(BigInt(balance)),gasPriceWei:String(BigInt(price)),
  emptyAccounts:addresses,emptyV5TokenBalances:!BigInt(w)&&!BigInt(u),untracked:[String(BigInt(w)),String(BigInt(u))],rolesWithoutCode:9,creationGas:+gas,runtime:runtime(artifact('AtomicAMM'),code),
  txSent:0,maySign:false}
}
if(require.main===module)inspect().then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(String(e.message).slice(0,120));process.exitCode=1})
module.exports={inspect}
