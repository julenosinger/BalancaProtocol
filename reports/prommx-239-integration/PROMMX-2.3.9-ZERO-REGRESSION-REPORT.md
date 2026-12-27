# Regressões · resultado qualificado

A [última suíte pública](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990114) corresponde à revisão `00ebb2d9f6c84780f7685a16877644259011bbaf`. A [verificação principal](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990114/job/161223222669) passou e a nova compilação de live.mjs correspondeu ao SHA-256 em produção. O [job histórico](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990114/job/161223222897) terminou com oito casos aprovados e uma falha. A execução combinada ficou reprovada. A [execução anterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52128510041) em cb39fe23c20632a33bec8f8830963da53ec92269 teve os mesmos totais e a mesma falha. Não há certificação de zero regressões.

| Conjunto | Resultado observado |
|---|---|
| Node no job verify | 1.266 passaram, 0 falhas, 0 omitidos |
| Foundry | 135 no V5 e 12 de participação, 147 no total |
| Fuzzing dentro do Foundry | 8 testes com 256 casos, 2.048 no total |
| Invariantes dentro do Foundry | 2 séries de 64 rodadas, 4.096 chamadas, zero reversões |
| Replay V4 | 82 leituras recuperadas do bloco 37.512.000 |
| UX local | 60 verificações com larguras 390, 768, 1.440 e 1.920 px |
| Observação privada | 589 asserções dos auxiliares e 175 sobre as funções dos Workers |
| Política e recuperação privadas | 326 asserções para aceitação e 348 na versão LIVE. Os resultados se sobrepõem |
| Verificação de rota e leitura antecipada | 10 cenários com serviços controlados |

O caso margin237 na linha 27 espera a mensagem para uma conta ainda sem cadastro. O estado real agora tem registered e verified verdadeiros com mode disabled. A mensagem esperada não apareceu em 45 segundos. A verificação complementar de cadastro e modo passou. A asserção original está intacta. Para retestar a mensagem, usar uma conta efetivamente não cadastrada ou uma captura histórica identificada em um teste separado, sem movimentar a margem da conta ativa. O cenário legado continua reprovado, sem evidência de regressão nova nesse fluxo.

Também passaram os cenários de cards, saldos, inglês, português, preview239, mercados e prova de taxas. O Foundry cobriu compra com digest pré-aprovado, venda com assinatura longa, cancelamento e rejeição de digest ou signatário inválido em carteira de contrato. A revisão incluiu controles de expiração, concorrência, nonces, reconciliação, repetição de assinatura, limites de gas e falhas nos provedores. O navegador leu os dois recibos com sucesso na [verificação dos dois RPCs](https://github.com/julenosinger/BalancaProtocol/actions/runs/52132753629).

O teste da primeira rota publicada falhou porque o caminho trading não contém o painel do Swap. O redirecionamento foi corrigido para overview. O Chrome passou a exigir explicitamente o painel atômico visível. A operação financeira testada foi iniciada pelo executor privado. A execução end-to-end com uma extensão real e com conta de contrato não foi observada na publicação. O ambiente local de shell ficou indisponível. A compilação pública ocorreu no GitHub Actions e a implantação privada na Cloudflare. Os testes de SQLite e dos auxiliares foram executados separadamente. Os resultados são discriminados por ambiente.
