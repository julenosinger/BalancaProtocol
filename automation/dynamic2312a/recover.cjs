'use strict'
const transient=new Set(['RPC_THROTTLED','QUOTE_THROTTLED','QUOTE_BUSY','QUOTE_STALE','QUOTE_TIMEOUT',
 'CANDLE_ROLLOVER','INCOMPLETE_CANDLES','CANDLES_UNAVAILABLE','TRANSPORT','NETWORK_ERROR','TIMEOUT','HTTP_429','HTTP_503'])
function failure(error,now=Date.now()){
 const status=Number(error?.status??error?.response?.status)
 const code=String(error?.reasonCode||error?.code||error?.message||'')
 const header=error?.response?.headers?.get?.('Retry-After')??error?.retryAfter
 let delay=Number(error?.retryAfterMs??error?.retryMs??0)
 if(header!=null){
  const raw=String(header).trim()
  const ms=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-now
  if(Number.isFinite(ms))delay=Math.max(delay,ms)
  else if(/^\d+$/.test(raw))delay=Infinity
 }
 const retryAfterMs=delay>=0?delay:0
 let reason=code
 if(['NO_MARKET','QUOTE_NO_MARKET'].includes(code)&&error?.temporaryCandles===true)reason='CANDLES_UNAVAILABLE'
 if(['Expired evidence','Review changed','Expired'].includes(code))reason='QUOTE_STALE'
 const terminal=['GAS_REVIEW','DELIVERY_UNCERTAIN','NO_MARKET','QUOTE_NO_MARKET','CALL_EXCEPTION',
  'BAD_CANDLES','CONFLICTING_CANDLES','V5_BOOK_LIMIT','INSOLVENT','UNSUPPORTED_METHOD','WRONG_NETWORK',
  'CAPACITY','ACTION_REJECTED','CANCELLED'].includes(reason)||/missing revert data/i.test(reason)
 if(!terminal&&!transient.has(reason)&&[429,503].includes(status))reason='HTTP_'+status
 const messages={
  GAS_REVIEW:'Gas terms changed. A new review is required.',
  DELIVERY_UNCERTAIN:'Check the original order in Activity. Do not resend.',
  NO_MARKET:'No verified market for this route.',QUOTE_NO_MARKET:'No verified market for this route.',
  V5_BOOK_LIMIT:'The market price is outside the protected range.',
  CALL_EXCEPTION:'The contract simulation failed. No transaction sent.',
  CONFLICTING_CANDLES:'Price observations disagree. Trading is unavailable.',
  CAPACITY:'Amount exceeds current liquidity.'
 }
 return {retryAfterMs,transient:!terminal&&transient.has(reason),
  publicReason:messages[reason]||(status===409?'The market state changed. No order was sent.':
   transient.has(reason)?'A fresh quote is unavailable. No order was sent.':'No valid review. Check the amount, balance and market capacity.')}
}
module.exports={failure}
