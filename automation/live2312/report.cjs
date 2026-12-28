'use strict'
// Report an unavailable reading explicitly. Do not infer a pass from a missing artifact.
const fs=require('node:fs'),path=require('node:path')
const home='evidence/final'
const files=fs.readdirSync(home,{recursive:true})
const find=(name,group='')=>files.find(p=>p.includes(group)&&path.basename(p)===name)
const read=(name,group='')=>{
 const target=find(name,group)
 return target?fs.readFileSync(path.join(home,target),'utf8'):''
}
const data=(n,g)=>{try{return JSON.parse(read(n,g))}catch{return null}}
const metric=v=>v==null?'sem medição':String(v)
const stats=data('read-metrics.json')?.stats,soak=data('summary.json','soak2311b')
const owners=data('attempts.json','Owner-reads')||[]
const reviews=owners.filter(row=>!row.history&&Number.isFinite(row.ms)).map(x=>x.ms).sort((a,b)=>a-b)
const percentile=reviews[Math.ceil(reviews.length*.95)-1]
const results=JSON.parse(fs.readFileSync('evidence/outcomes.json','utf8'))
const node=read('node.log'),forge=read('foundry.log')+'\n'+read('participation.log')
const matches=(regex)=>Array.from(forge.matchAll(regex),m=>Number(m[1])).reduce((a,b)=>a+b,0)
const legacy=read('legacy.log')
const activity=data('owner-activity.json','Live-2312')
const ledger=data('final-ledger.json','Live-2312')
const suite=[
 'Node aprovados '+metric(node.match(/^# pass (\d+)/m)?.[1])+' de '+metric(node.match(/^# tests (\d+)/m)?.[1]),
 'Foundry aprovados '+matches(/Ran \d+ test suites? in [^\n]*?: (\d+) tests? passed/g),
 'Casos de fuzzing '+matches(/testFuzz[^\n]*?\(runs: (\d+),/g),
 'Chamadas de invariantes '+matches(/invariant\w*\(\) \(runs: \d+, calls: (\d+)/g),
 'Históricos de navegador aprovados '+(legacy.match(/^PASS_239 /gm)||[]).length+' de 9',
 'Imagens '+metric(read('visual.log').trim()||null),
 'Testes RPC de origem '+metric(read('verifyC.log').match(/ℹ pass (\d+)/)?.[1]),
 'Testes RPC e novos controles '+metric(read('verify12.log').match(/ℹ pass (\d+)/)?.[1])
]
const drafts=data('draft.json','Owner-reads')
const incident=data('incident.json','Live-2312')
const summary=[
 '# PROMMX 2.3.12 · Resultado observado',
 '',
 'Commit '+process.env.GITHUB_SHA,
 '',
 ...Object.entries(results).map(([name,info])=>'- '+name+' — '+info.result),
 '',
 ...suite.map(x=>'- '+x),
 '',
 '## Preview',
 '',
 'Amostras completas '+metric(stats?.all.ok)+' de '+metric(stats?.all.total)+'. Falhas '+metric(stats?.all.failed)+'.',
 'Primeiras cotações '+metric(stats?.first.ok)+' de '+metric(stats?.first.total)+'. P95 entre sucessos '+metric(stats?.first.p95)+' ms.',
 'Reutilização p95 '+metric(stats?.reused.p95)+' ms. Saldos p95 '+metric(stats?.balances.p95)+' ms.',
 'Revisão p95 '+metric(percentile)+' ms em '+reviews.length+' aberturas com adaptador de recusa.',
 'Rascunhos unidos em leituras públicas '+metric(drafts?.rows?.filter(r=>r.received).length)+'.',
 'Falhas HTTP de tarifa '+metric(stats?.feeErrors)+' de '+metric(stats?.feeReads)+'.',
 'Observação prolongada '+metric(soak?.observedMs)+' ms. Perdas de saída '+metric(soak?.lostOutput)+', perdas de detalhamento '+metric(soak?.lostBreakdown)+', variações de tamanho '+metric(soak?.sizeChanges)+'.',
 'Cotações prontas em até oito segundos '+metric(soak?.readyWithin8s)+' de '+metric(soak?.attempts)+'. Cotações obtidas ao longo dos ciclos '+metric(soak?.eventuallyReady)+'. Recuperações automáticas '+metric(soak?.automaticRecoveries)+'.',
 'Botões indevidamente habilitados '+metric(soak?.unsafeButton)+'. Erros JavaScript '+metric(soak?.pageErrors)+'.',
 'Atividade com registros finalizados únicos '+metric(activity?.records?.filter(v=>v.shown===1).length)+' de 3.',
 'Nonce incluído '+metric(ledger?.included?.nonce)+', pendente '+metric(ledger?.pending)+', finalizado '+metric(ledger?.finalized?.balance?.nonce)+'.',
 '',
 '## Ordem recusada · nonce 7',
 '',
 'Resposta '+metric(incident?.order?.stage)+' · motivo público '+metric(incident?.order?.reason)+' · hash de liquidação '+(incident?.order?.hash||'não informado')+'.',
 'Verificação completa '+metric(incident?.complete)+' · expiração finalizada '+metric(incident?.finalExpiry)+' · sem liquidação até o vencimento '+metric(incident?.noFillThroughExpiry)+'.',
 'O recibo de aprovação é uma transação separada. As leituras ficam em incident.json. Nenhuma ordem é retransmitida.',
 '',
 'Os resultados dos testes financeiros anteriores estão em owner-receipt.json. O adaptador usado na 2.3.12 recusa assinaturas. Não foi medida a latência de quatro provas reais nesta versão. A política unitária nova e a implantação de liquidez permanecem desativadas. Não houve auditoria profissional externa.',
 '',
 'Os diretórios de tentativa inicial e diagnóstico preservam falhas e medições de outros commits. As medições de disponibilidade não eliminam as falhas. Consulte docs para comparar custos, condições de ativação e recuperação.'
]
console.log(summary.join('\n'))
fs.writeFileSync('evidence/RESULTADO.md',summary.join('\n')+'\n')
