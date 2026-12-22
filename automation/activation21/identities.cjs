'use strict'
// Shared with readiness.plan. Only public, checksummed identities can leave the wizard.
const {getAddress,getCreateAddress,ZeroAddress,parseUnits}=require('./public-ethers.mjs')
const {pins,nominated,check}=require('../config.cjs')
const {config}=require('../../balances/common.js')
const labels={treasury:'Treasury',guardian:'Guardian',recoveryAdmin:'Recovery Admin',reporter:'Reporter',verifier:'Verifier',
 account:'Dedicated Account',reconciler:'Reconciler',witness:'Witness',operator:'Operator'}
const roles=Object.keys(labels)
const workers=['reporter','verifier','witness','reconciler']
const names={target:'Target inventory',maxSize:'Maximum swap',minInventory:'Minimum inventory',maxInventory:'Maximum inventory',
 maxGrossExposure:'Gross exposure ceiling',maxSkew:'Maximum inventory deviation',dailyVolumeLimit:'Daily swap volume',
 maxPosition:'Position ceiling',maxResidual:'Maximum residual',minMargin:'Minimum margin',dailyLimit:'Daily hedge volume'}
const limits=Object.keys(names)
function address(key,value){
 const c=config[key]
 check(c&&typeof value==='string'&&/^0x[0-9a-f]{40}$/i.test(value),'PUBLIC_ADDRESS_REQUIRED')
 let a
 try{a=getAddress(value)}catch{check(false,'BAD_CHECKSUM')}
 const forbidden=[ZeroAddress,c.eUsdc,c.eWrap]
 if(key==='mainnet')forbidden.push(...roles.map(k=>pins[k]),nominated,pins.amm,pins.mandate,pins.base,pins.usd)
 check(BigInt(a)>65535n&&!forbidden.some(d=>a===getAddress(d)),'ROLE_ISOLATION')
 return a
}
function identities(key,input){
 check(config[key]?.chain===input.chain,'WRONG_CHAIN')
 const out={}
 for(const k of roles){
  const a=address(key,input[k])
  check(!Object.values(out).includes(a),'ROLE_ISOLATION')
  out[k]=a
 }
 return out
}
function amounts(input){
 const q=Object.fromEntries([...limits,'nonce'].map(k=>{
  check(typeof input[k]==='string'&&/^(0|[1-9]\d{0,77})$/.test(input[k]),'RAW_INTEGER_REQUIRED')
  const n=BigInt(input[k])
  check(n<(1n<<BigInt(k==='dailyVolumeLimit'?256:128)),'INVALID_LIMITS')
  return [k,n]
 }))
 check(q.nonce+8n<2n**64n&&q.minInventory<=q.target&&q.target<=q.maxInventory&&q.maxInventory<=q.maxGrossExposure&&
  q.maxSize>0n&&q.dailyVolumeLimit>=q.maxSize&&q.maxSkew>0n&&q.minMargin>0n&&q.maxPosition>0n&&q.dailyLimit>0n,'INVALID_LIMITS')
 return q
}
function human(data){
 return Object.fromEntries(limits.map(k=>{
  const dp=k==='minMargin'?6:18,s=String(data[k]).trim().replace(',','.')
  check(/^(?:0|[1-9]\d{0,76})(?:\.\d+)?$/.test(s)&&(s.split('.')[1]?.length||0)<=dp,'AMOUNT_PRECISION')
  return [k,String(parseUnits(s,dp))]
 }))
}
function predicted(treasury,nonce){
 return {amm:getCreateAddress({from:treasury,nonce}),mandate:getCreateAddress({from:treasury,nonce:nonce+1n})}
}
async function treasuryView(owner,call,now=Date.now){
 const treasury=address('mainnet',owner)
 const [id,head]=await Promise.all([call('eth_chainId',[]),call('eth_getBlockByNumber',['latest',false])])
 check(Number(id)===99901,'WRONG_CHAIN')
 const tag=head?.number
 check(/^0x[\da-f]+$/i.test(tag)&&/^0x[\da-f]{64}$/i.test(head.hash),'BAD_BLOCK')
 const uint=s=>{check(/^0x(0|[1-9a-f][0-9a-f]*)$/i.test(s),'BAD_RPC');return BigInt(s)}
 const [raw,balance,code,gas]=await Promise.all([call('eth_getTransactionCount',[treasury,tag]),
  call('eth_getBalance',[treasury,tag]),call('eth_getCode',[treasury,tag]),call('eth_gasPrice',[])])
 check(code==='0x','TREASURY_MUST_BE_EOA')
 const nonce=uint(raw)
 check(nonce+8n<2n**64n&&uint(gas)>0n,'BAD_RPC')
 const pair=predicted(treasury,nonce)
 await Promise.all(Object.values(pair).map(async a=>{
  const [c,n]=await Promise.all([call('eth_getCode',[a,tag]),call('eth_getTransactionCount',[a,tag])])
  check(c==='0x'&&uint(n)===0n,'ADDRESS_COLLISION')
 }))
 const [latest,pending,b]=await Promise.all([call('eth_getTransactionCount',[treasury,'latest']),
  call('eth_getTransactionCount',[treasury,'pending']),call('eth_getBlockByNumber',[tag,false])])
 check(uint(latest)===nonce&&uint(pending)===nonce,'NONCE_BUSY')
 check(b?.number===tag&&b.hash===head.hash&&b.timestamp===head.timestamp,'REORG')
 const time=Number(uint(b.timestamp))*1000
 check(time<=now()+1500&&now()-time<15000,'STALE_BLOCK')
 return {treasury,chain:99901,nonce:String(nonce),height:Number(tag),hash:b.hash,stamp:time,...pair,
  balance:String(uint(balance)),price:String(uint(gas)),maySign:false,writes:0}
}
module.exports={labels,roles,workers,names,limits,identities,amounts,human,address,predicted,treasuryView}
