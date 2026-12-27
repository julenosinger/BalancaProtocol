'use strict'
// V5 is a proprietary reserve vault. No shares and no mandatory exchange rate.
// The two amounts are suggestions, each must pass the original reserve checks.
const O=require('./operations.cjs')
const max128=(1n<<128n)-1n
const token={base:'WHYPE',quote:'USDC'}, dp={base:18,quote:6}
const other=k=>k==='base'?'quote':'base'
const fmt=(k,v)=>O.fmt(v,dp[k]).replace(/\.0$/,'')
const positive=n=>typeof n==='bigint'&&n>0n&&n<=max128
const ceil=(n,d)=>(n+d-1n)/d
function valid(s,now=Date.now()){
 const stamp=s?.b?.time??s?.stamp
 return !!s&&Number.isSafeInteger(stamp)&&stamp<=now+2000&&stamp>now-30000&&['base','quote'].every(k=>{
  const v=s[k]
  return v&&typeof v.reserves==='bigint'&&v.reserves>=0n&&v.reserves<=max128
 })
}
function pair(s,k,n){
 O.ensure(token[k]&&positive(n),'AMOUNT')
 const B=s.base.reserves,Q=s.quote.reserves
 O.ensure(positive(B)&&positive(Q),'EMPTY')
 const m=k==='base'?ceil(n*Q,B):ceil(n*B,Q)
 O.ensure(positive(m),'LIMIT')
 return {[k]:n,[other(k)]:m}
}
function maximum(s,w){
 const b=O.maximum(s,'base','deposit',w.base.balance),q=O.maximum(s,'quote','deposit',w.quote.balance)
 const B=s.base.reserves,Q=s.quote.reserves
 O.ensure(positive(B)&&positive(Q),'EMPTY')
 const limiting=b*Q<=q*B?'base':'quote'
 const result=b&&q?pair(s,limiting,limiting==='base'?b:q):{base:0n,quote:0n}
 O.ensure(result.base<=b&&result.quote<=q,'LIMIT')
 return {...result,limiting,capped:(limiting==='base'?b:q)<w[limiting].balance}
}
function quote(s,inputs,lead){
 const read=k=>O.amount(inputs[k],dp[k])
 if(!s.base.reserves||!s.quote.reserves)return {base:read('base'),quote:read('quote')}
 return pair(s,lead,read(lead))
}
function key(s){return [s.base.reserves,s.quote.reserves].join('/')}
function problem(s,w,account,values,step){
 if(!valid(s))return 'STALE'
 if(!account||!w?.base||!w.quote)return 'WALLET'
 if(s.c?.chain!==99901||!s.plan||s.a?.address!==require('../automation/live239/release.json').amm||
    w.base.from!==account||w.quote.from!==account||s.base.dp!==18||s.quote.dp!==6)return 'SCOPE'
 if(account!==s.treasury)return 'TREASURY'
 if(s.paused)return 'PAUSED'
 for(const k of step===2?['quote']:['base','quote']){
  if(!positive(values[k]))return 'AMOUNT'
  if(s[k].actual<s[k].tracked)return 'DEFICIT'
  if(w[k].balance<values[k])return token[k]
  if(values[k]>O.maximum(s,k,'deposit',w[k].balance))return 'LIMIT'
  if(w[k].allowance==null)return 'WALLET'
 }
 return ''
}
function receiptMatches(row,ticket){
 if(!ticket||row?.kind!=='deposit'||!row.included||row.reverted||row.chain!==99901||
    row.hash!==ticket.hash||row.amm!==ticket.amm||row.tx?.to!==ticket.amm||row.tx.from!==ticket.from||
    row.tx.data!==ticket.data||row.blockHash==null||BigInt(row.tx.value)!==0n)return false
 const [asset,qty]=O.abi.decodeFunctionData('deposit',row.tx.data)
 return asset===ticket.asset&&qty===ticket.qty
}
async function verify(fresh,account,job){
 O.ensure(job?.from===account&&job.amm===fresh.a.address&&key(fresh)===job.reserves,'Reserve change. Check the two amounts again.')
 const [base,quote,prior]=await Promise.all([O.wallet(fresh,'base',account),O.wallet(fresh,'quote',account),
  job.first?require('./operation-log.cjs').receipt(fresh.raw,job.first):null])
 if(job.first)O.ensure(prior?.included&&!prior.reverted&&prior.blockHash===job.first.blockHash&&
   fresh.b.height>=Number(prior.block),'Check the first deposit in Activity.')
 const reason=problem(fresh,{base,quote},account,job.values,job.step)
 O.ensure(!reason,'Deposit unavailable · '+reason)
 return {base,quote}
}
module.exports={fmt,token,dp,positive,other,key,valid,quote,pair,maximum,problem,receiptMatches,verify}
