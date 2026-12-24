'use strict'
// Per-operation review only. Never spend an unused deployment budget.
// Separate estimated network cost, wallet request, signed ceiling and receipt.
const {toQuantity,formatUnits}=require('ethers')
const F=require('../automation/v5/fees233a.cjs')
const {check}=require('../automation/v5/finality.cjs')
const max=(x,y)=>x>y?x:y
const asHype=n=>formatUnits(n,18)+' HYPE'
function estimate(gas,price,block,balance,value){
 const used=F.uint(gas),suggestion=F.uint(price),base=F.uint(block?.baseFeePerGas)
 const available=F.uint(balance),native=F.uint(value)
 check(available!==null&&native!==null,'Missing native balance or transaction value.')
 const remaining=available-native
 check(used>0n&&suggestion>0n&&remaining>0n,'Missing network estimate or native gas balance.')
 const london=base!==null
 const target=london?max(base,suggestion):suggestion
 check(remaining>=target*used,'Insufficient HYPE for the current estimate and native value.')
 // Same 15% execution headroom as gas233a. Reserve one base-fee change
 // for EIP-1559, within spendable funds. This is a quote, never a grant.
 const padded=used+(used*15n+99n)/100n
 const limit=remaining/target<padded?remaining/target:padded
 const proposal=london?target+(base+7n)/8n:target
 const cap=remaining/limit<proposal?remaining/limit:proposal
 const fields=london?{gas:toQuantity(limit),type:'0x2',maxFeePerGas:toQuantity(cap),maxPriorityFeePerGas:toQuantity(target-base)}:
  {gas:toQuantity(limit),gasPrice:toQuantity(cap)}
 return {model:london?'EIP-1559':'Legacy',fields,estimated:String(used),expectedWei:String(used*target),
  worstWei:String(limit*cap),priceWei:String(target),priceCap:String(cap)}
}
function display(q){
 return {'Fee model':q.model,'Requested gas':BigInt(q.fields.gas),'Estimated network fee':asHype(q.expectedWei),
  'Maximum network fee':asHype(q.worstWei),'Maximum gas price':formatUnits(q.priceCap,9)+' gwei',
  'Wallet limits':'Reject increases in the wallet. Actual cost follows the receipt.'}
}
function within(original,q){
 check(original.model===q.model&&BigInt(q.estimated)<=BigInt(original.fields.gas)&&
  BigInt(q.priceWei)<=BigInt(original.priceCap),'Gas requirements changed. Review the new estimate.')
}
async function verify(raw,row,tx,r,b){
 const f=F.evidence(0,r,tx),base=F.uint(b.baseFeePerGas)
 const price=f.kind===2n?F.effective1559(base,f.max,f.tip):f.gp
 const cap=f.kind===2n?f.max:f.gp
 const plan={chain:row.chain,actions:[{...row.tx,nonce:row.nonce}]}
 check(price>0n&&cap>=price&&f.gas>=f.used&&F.binds(plan,0,row.hash,f,f.sig)&&
  b.transactions?.[+r.transactionIndex]?.toLowerCase()===row.hash.toLowerCase()&&F.uint(tx.transactionIndex)!==null&&
  F.uint(tx.transactionIndex)===F.uint(r.transactionIndex),
  'Unproven signed fee envelope.')
 const deviation=cap>BigInt(row.fees.priceCap)||f.gas>BigInt(row.fees.fields.gas)
 let evidence='SIGNED_TRANSACTION_AND_RECEIPT'
 if(f.kind===2n&&f.gp!==null)check(f.gp===price||f.gp===cap||f.gp===base,'Unproven transaction price.')
 if(f.price!==price){
  // A mismatched RPC projection requires an independent exact balance
  // equation. An unrelated transfer in this block makes the fee unresolved.
  const n=BigInt(b.number),prev=toQuantity(n-1n),owner=row.tx.from
  const [[prior,after],[a,z],parent]=await Promise.all(['eth_getBalance','eth_getTransactionCount'].map(m=>
   Promise.all([prev,b.number].map(tag=>raw(m,[owner,tag]).then(BigInt)))).concat(raw('eth_getBlockByNumber',[prev,false])))
  const unwrapped=row.kind==='unwrap'&&r.status==='0x1'?BigInt('0x'+tx.input.slice(10)):0n
  const value=r.status==='0x1'?BigInt(row.tx.value):0n
  check(parent?.hash===b.parentHash&&a===BigInt(row.nonce)&&z===a+1n&&prior-after+unwrapped-value===f.used*price,
   'Receipt price and account debit disagree.')
  evidence='SIGNED_TRANSACTION_AND_DEBIT'
 }
 return {evidence,gasLimit:String(f.gas),gasUsed:String(f.used),capWei:String(cap),effectiveWei:String(price),
  chargedWei:String(price*f.used),projectionWei:f.price===null?null:String(f.price),deviation}
}
module.exports={estimate,within,display,verify,asHype}
