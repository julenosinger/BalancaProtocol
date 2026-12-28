'use strict'
// An executor refusal cannot revoke a signature. Only a verified cancellation,
// settlement or expiry in the canonical ledger can release this journal entry.
const labels=[
 ['SHORT_WINDOW EXPIRED_PROOF EXPIRED FEE_EXPIRED','The execution window was too short','Janela de execução insuficiente'],
 ['OUTSIDE_LIMITS PRICE_CHANGED SLIPPAGE','Execution outside the signed limits','Execução fora dos limites assinados'],
 ['GAS_PRICE GAS_CAP GAS_LIMIT GAS_UNITS UNDERFUNDED_FEE UNFUNDED INSUFFICIENT_FUNDS GAS_RESERVED','Gas or executor coverage check failed','Falha na verificação de gas ou cobertura do executor'],
 ['SIGNATURE_RESERVED GAS_ACCOUNT_PENDING','Executor reservation pending','Reserva do executor pendente'],
 ['PROOF_REFUSED EVIDENCE SIGNER_UNAVAILABLE','Proof verification did not complete','Verificação de provas não concluída'],
 ['RPC_THROTTLED BUSY','Read service rate limited','Serviço de leitura limitado'],
 ['NETWORK_ERROR TIMEOUT SERVER_ERROR RPC_TIMEOUT RPC_UNAVAILABLE SOURCE_UNAVAILABLE HYPER_RPC_UNAVAILABLE','Source unavailable','Fonte indisponível'],
 ['CANDLE_ROLLOVER STALE_CANDLES CANDLES_UNAVAILABLE CONTEXT_UNAVAILABLE STALE_READING STALE_BLOCK STALE_PRICE','Market reading unavailable or stale','Leitura de mercado indisponível ou vencida'],
 ['SIMULATION CALL_EXCEPTION','Contract check failed','Falha na verificação do contrato'],
 ['STATE_CHANGED WRONG_CHAIN REORG SOURCE_IDENTITY BLOCK_MISMATCH MARKET_CHANGED NONCE_CHANGED NONCE MARKET_NONCE','State or identity check failed','Falha na verificação de estado ou identidade'],
 ['BALANCE ALLOWANCE','Balance or allowance check failed','Falha na verificação de saldo ou aprovação'],
 ['PAUSED AMM_PAUSED','Market paused','Mercado pausado'],
 ['SIGNATURE INVALID_SIGNATURE SIGNER','Signature verification failed','Falha na verificação de assinatura']
]
function describe(row,pt){
 if(!row?.id||row.hash||row.cancelHash||row.reason!=='REFUSED'||!['AUTHORIZED','DELIVERY_UNCERTAIN','EXPIRED'].includes(row.stage))return ''
 const t=(en,br)=>pt?br:en
 const group=labels.find(r=>r[0].split(' ').includes(row.refusalCode))
 const info=group?group[1+Number(!!pt)]+' ('+row.refusalCode+')':''
 const final=row.stage==='EXPIRED'
 const suffix=final?t('Expiry verified. No fill found.','Expiração confirmada. Nenhuma liquidação encontrada.'):
  t('No transaction hash. Finality pending. Track the order in Activity. Do not resend.',
    'Sem hash de transação. Acompanhe a Atividade até confirmar a expiração. Não reenvie.')
 return [t('Executor refused the order','Executor recusou a ordem'),info,suffix].filter(Boolean).join(' · ')
}
module.exports={describe}
