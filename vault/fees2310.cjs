'use strict'
// Display only. No output of this module sets transaction limits or fees.
// Token amounts and proportional shares are always integer quantities.
const GAS_CEILING=1420000n*507000000n
function natural(n){
 if(typeof n!=='bigint'||n<0n)throw Error('AMOUNT')
 return n
}
function amount(n,decimals,pt){
 const raw=String(natural(n)).padStart(decimals+1,'0')
 const fraction=raw.slice(-decimals).replace(/0+$/,'')
 return raw.slice(0,-decimals)+(fraction?(pt?',':'.')+fraction:'')
}
const token=(n,usdc,pt)=>amount(n,usdc?6:18,pt)+(usdc?' USDC':' WHYPE')
const gas=(n,pt)=>amount(n,18,pt)+' HYPE'
// An estimate may be absent on an older endpoint. Never infer gas from
// the compensation charged to the user, which includes recovery costs.
function estimates(pair){
 if(pair===undefined||pair===null)return null
 if(!Array.isArray(pair)||pair.length!==2)throw Error('GAS_ESTIMATE')
 return Object.freeze([pair[0],pair[1]].map(v=>{
  if(typeof v!=='string'||!/^[1-9][0-9]{0,14}$/.test(v)||BigInt(v)>GAS_CEILING)throw Error('GAS_ESTIMATE')
  return BigInt(v)
 }))
}
function tooSmall(buy,fee,pt){
 const value=token(fee,buy,pt)
 return pt?'A taxa do executor é '+value+'. Esse valor não deixa saldo para negociar.':
  'The executor fee is '+value+'. This amount leaves nothing to trade.'
}
function breakdown({buy,size,reference,fee,estimate},pt=false){
 if(typeof buy!=='boolean'||!natural(size)||!natural(reference))throw Error('AMOUNT')
 // A buy sends the V5 input, including the pool fee. A sale deducts
 // the pool fee from USDC proceeds. Do not count either fee twice.
 const traded=buy?reference:size
 const debit=traded+natural(fee)
 const bps=(fee*10000n+debit/2n)/debit
 const percentage=String(bps/100n)+(pt?',':'.')+String(bps%100n).padStart(2,'0')+'%'
 // 20% is an informational comparison, never a minimum enforced on-chain.
 const high=5n*fee>debit,threshold=token(5n*fee,buy,pt)
 const warning=high?(pt?
  'Taxa alta. O executor recebe cerca de '+percentage+' do débito estimado. Com esta taxa, uma participação de 20% equivale a um débito total de '+threshold+'.':
  'High fee. The executor receives about '+percentage+' of the estimated debit. At this fee, a 20% share corresponds to a total debit of '+threshold+'.'):''
 if(estimate!=null&&(!natural(estimate)||estimate>GAS_CEILING))throw Error('GAS_ESTIMATE')
 const gasText=estimate==null?(pt?'Indisponível':'Unavailable'):gas(estimate,pt)
 return {debit,traded,bps,high,threshold,warning,percentage,gasText,
  totalText:token(debit,buy,pt),tradedText:token(traded,buy,pt),feeText:token(fee,buy,pt)}
}
// Only add the receipt fields supplied by both RPCs. A wallet approval
// and a settlement never share a gas payer label.
function receiptText(row,pt){
 const parts=[]
 const valid=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(s)
 if(Number.isSafeInteger(row.block)&&row.block>0)parts.push((pt?'Bloco ':'Block ')+row.block)
 if(Number.isSafeInteger(row.blockTime)&&row.blockTime>0&&row.blockTime<8640000000000)
  parts.push(new Date(row.blockTime*1000).toISOString())
 if(row.id&&typeof row.buy==='boolean'&&valid(row.poolFee)&&valid(row.executorFee)){
  parts.push((pt?'Taxa da pool ':'Pool fee ')+token(BigInt(row.poolFee),true,pt))
  parts.push((pt?'Taxa do executor ':'Executor fee ')+token(BigInt(row.executorFee),row.buy,pt))
 }
 const projection=row.gasQuote?.projected??row.gasProjection
 if(valid(projection))parts.push((pt?'Estimativa ':'Estimate ')+gas(BigInt(projection),pt))
 if(valid(row.gasUsed)&&valid(row.gasLimit))parts.push((pt?'Gas usado / limite ':'Gas used / limit ')+row.gasUsed+' / '+row.gasLimit)
 if(valid(row.effectivePrice))parts.push((pt?'Preço efetivo ':'Effective price ')+amount(BigInt(row.effectivePrice),9,pt)+' gwei')
 if(valid(row.gas))parts.push((row.id?(pt?'Gas do executor ':'Executor gas '):(pt?'Gas da aprovação ':'Approval gas '))+gas(BigInt(row.gas),pt))
 return parts.join(' · ')
}
module.exports={estimates,breakdown,tooSmall,receiptText}
