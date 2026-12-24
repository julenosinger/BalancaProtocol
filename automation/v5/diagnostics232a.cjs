'use strict'
// Display only local labels and numeric RPC metadata. Never echo provider
// messages, calldata, stack traces, RPC URLs or extension configuration.
function context(r){
 if(!r)return ''
 return [r.stage,r.source,r.method,r.tag,r.selector,r.http&&'HTTP '+r.http,
  r.code!=null&&'RPC '+r.code,r.ms!=null&&r.ms+' ms',r.attempt&&'attempt '+r.attempt].filter(Boolean).join(' · ')
}
const action={
 RPC_THROTTLED:'Rate limit reached. Wait before checking again. Keep the journal and do not resend.',
 RPC_TIMEOUT:'Read timed out. Check the provider and retry the review.',
 RPC_UNAVAILABLE:'Read unavailable. Check the selected RPC and retry the review.',
 RPC_INCOMPLETE:'Incomplete or mismatched RPC response. Retry with a healthy provider.',
 RPC_REJECTED:'Read rejected. Check the RPC for this chain and its supported methods.',
 WALLET_UNAVAILABLE:'Unlock or reconnect the Treasury and resolve any open wallet prompt.',
 UNSUPPORTED_READ:'This provider cannot perform the required read. Select a compatible Elysium RPC.',
 SIMULATION_REVERTED:'Simulation reverted. Recheck the plan and contract state before continuing.',
 CHECK_FINALITY:'Finalized checkpoint unavailable. Check the Elysium RPC and retry. Do not resend.',
 FINALITY_NOT_VERIFIED:'Waiting for finalized inclusion on both views. Check again later. Do not resend.',
 FINALITY_REGRESSED:'Finalized height moved backwards. Stop and verify both providers.',
 REORG:'Block or receipt changed. Stop and verify the transaction in the explorer.',
 INVALID_FINALITY:'Inconsistent chain headers. Wait for coherent finality before checking again.',
 STALE_BLOCK:'The live block exceeded its freshness window. Check your clock and RPC latency, then review again.',
 NONCE_BUSY_OR_ALREADY_SENT:'Nonce changed or pending. Check the Treasury in the explorer. Recover by hash, never resend.',
 WRONG_CODE_OR_DUPLICATE:'Unexpected contract code. Check for an existing deployment before continuing.',
 RECEIPT_PENDING:'Transaction not found on both providers. Verify the hash and wait. Do not resend.',
 TRANSACTION_MISMATCH:'Transaction does not match this step. Verify the hash, chain and Treasury.',
 REVERTED_STOP:'Transaction reverted. Stop and check the nonce. Do not resend.',
 INVALID_HASH:'Enter a new transaction hash for this step only.',
 DEPLOYMENT_RECORDED:'Deployment already exists. Compare the journal hashes with the explorer. Do not send another transaction.',
 GAS_EVIDENCE_CONFLICT:'Fee records disagree between providers. Verify the receipt before continuing. Never resend.',
 UNPROVEN_GAS_FIELDS:'Fee details missing or the signed envelope could not be verified. Check the wallet RPC. Never resend.',
 BASE_FEE_CONFLICT:'Base fees disagree at the same block. Check both RPC providers before reviewing again.',
 EIP1559_UNAVAILABLE:'Both providers must report the block base fee. Check the RPC or review a legacy request.',
 BUDGET_EXHAUSTED:'The next request would exceed the remaining deployment budget. No transaction was sent.',
 PRICE_SCOPE_CHANGED:'This Mainnet plan has a 0.6 gwei ceiling. Import the original file with that ceiling.',
 BAD_GAS_EVIDENCE:'Malformed fee evidence. Verify the receipt with another provider.',
 BAD_HANDOFF:'Wallet request differs from the authorized plan. Review again.',
 GAS_LIMIT:'Gas or price outside the approved limits. Review again when network conditions allow.',
 INSUFFICIENT_BUDGET:'Insufficient Treasury balance for the maximum fee of this request.',
 REVIEW_AGAIN:'Review changed or expired. Check & simulate again.',
 PARAMETERS_CHANGED_REVIEW_AGAIN:'Transaction parameters changed. Check & simulate again.',
 RECOVER_BY_HASH:'Submission uncertain. Recover this step by hash. No retry.',
 RECONNECT_TREASURY:'Reconnect the authorized Treasury before continuing.',
 OTHER_TAB_ACTIVE:'Another tab is reviewing this deployment. Return to that tab.'
}
function explain(e){
 if(e?.code===4001)return 'Wallet request rejected.'
 const m=e?.message
 const msg=Object.hasOwn(action,m)?action[m]:
  /^STATE_CHANGED_[a-zA-Z]+\(\)$/.test(m)?'Contract state mismatch · '+m.slice(14):
  /^(?:BAD_|WRONG_|SWITCH_TO_|CONNECT_THE_|UNEXPECTED_|INVALID_)[A-Z_]+$/.test(m)||
  /^(?:DUPLICATE|CAPITAL_PRESENT|TX_NOT_IN_BLOCK|MULTICALL_CHANGED|GAS_OUT_OF_SCOPE|TOKEN_CHANGED|IMPLEMENTATION_CHANGED|PROXY_CHANGED|SIMULATION_FAILED|STORAGE_REQUIRED|BROWSER_LOCKS_REQUIRED|EVENT_MISMATCH|DIFFERENT_PLAN_PENDING)$/.test(m)?
  m.replaceAll('_',' '):'Unable to validate this step. Check the journal and provider before reviewing again.'
 const at=e?.pending?'Included '+e.pending.included+' · finalized '+e.pending.finalized:''
 const fee=e?.fee
 const conflict=m==='GAS_EVIDENCE_CONFLICT'&&Number.isInteger(fee?.step)&&fee.step>=1&&fee.step<=8&&
  ['type','gasLimit','gasUsed','gasPrice','maxFeePerGas','maxPriorityFeePerGas','effectiveGasPrice','baseFeePerGas'].includes(fee.field)?
  'Step '+fee.step+' · '+fee.field:''
 if(conflict){
  const lag=e.checkpointLag
  if(lag&&[lag.finalized,lag.included].every(n=>Number.isSafeInteger(n)&&n>0)&&lag.finalized<lag.included)
   return conflict+' — Explorer unavailable. Alchemy finalized block '+lag.finalized+
    ' is behind inclusion '+lag.included+'. Wait for the checkpoint and use Check & simulate again. Never resend.'
  if(e.checkpointMissing)return conflict+' — Explorer and independent finalized checkpoint unavailable. Check again later. Never resend.'
 }
 const b=e?.bounds
 const limits=m==='GAS_LIMIT'&&b&&[b.estimate,b.limit,b.price,b.cap].every(n=>/^\d{1,78}$/.test(n))?
  'Estimate '+b.estimate+' / '+b.limit+' gas · price '+b.price+' / '+b.cap+' wei per gas':''
 return [context(e?.rpc||e?.view),at,conflict,limits,msg].filter(Boolean).join(' — ')
}
module.exports={context,explain}
