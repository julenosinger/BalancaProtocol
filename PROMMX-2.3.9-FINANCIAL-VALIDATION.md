# PROMMX 2.3.9 · O que foi comprovado

**Nenhum swap foi transmitido a uma rede pública.** Não existe hash de compra ou venda real desta fase para conferir em explorador. A verificação de fundos e de assinatura não equivale à transferência desses fundos.

## Leituras públicas em 26 de dezembro de 2026

[Coleta inicial](https://github.com/julenosinger/BalancaProtocol/actions/runs/51998180061) e [coleta após os ensaios](https://github.com/julenosinger/BalancaProtocol/actions/runs/52004335823). Na Mainnet, Elysium RPC e PublicNode concordaram quanto ao mesmo bloco e hash em ambas as leituras. O bloco mais recente desta conferência foi 32.030.269, hash 0x715f4e2d1327b16d3b2ad45cda6ce274762d3ebefc2208ad7d513a137c26e551. Os valores de tokens e autorizações observados também coincidiram com o bloco 32.013.251. Não afirmar que permanecem iguais depois desses blocos.

| Mainnet 99901 | Observado |
|---|---|
| Conta consultada | 0x228DD6CfE98D736B2EF5e21e3E9e520528549822 |
| Saldos | 0,09 WHYPE, 1,357064 USDC e 0,093338079071401793 HYPE |
| Autorizações para o AMM anterior | 0,003 WHYPE e 0 USDC |
| Reservas V5 | 0,01 WHYPE e 0,70 USDC |
| Mercado | Aberto, tamanho máximo 0,005 WHYPE, revisão 8, sequência 1 |
| Conta dedicada | 0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF |
| Hyperliquid Info e HyperEVM 999 L1Read | Registrada, livre 11,8 USDC, patrimônio 11,8 USDC, utilizada 0, mínimo 10 USDC |
| Posição e ordens | Posição 0 HYPE, sem ordens abertas. Operator revogado |
| Estado gravado no mandato | Margem 0 no checkpoint on-chain. A leitura externa e a última reconciliação gravada são estados distintos |
| Signatários | 4/4 identidades correspondentes, política pública contínua ativa |

Não há evidência nesta leitura de necessidade de novo depósito Mainnet. O número 0,003 é a autorização ao AMM. O futuro adaptador é outro spender. Não fazer aprovação agora. Confirmar o endereço ainda inexistente somente depois de uma implantação autorizada.

Na Testnet 99801, bloco 38.441.689, mercado V5 pausado, reservas zeradas, mínimo de 10 USDC, conta 0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73 sem registro, margem livre 0, Operator revogado. A consulta HyperEVM 998 retornou ACCOUNT_NOT_REGISTERED. Mark 77,532 e oracle 110,50 divergiam substancialmente. Foram observadas quatro identidades de serviço correspondentes. Não foi obtida uma ordem executável de teste público. Não usar fundos da Mainnet para sanar esses bloqueios.

## Quatro provas e cópia do estado real

[Interoperabilidade](https://github.com/julenosinger/BalancaProtocol/actions/runs/51998918810). Venda e compra de tamanho base 0,0005 WHYPE para endereços previstos sem saldo nem aprovação. A recuperação criptográfica dos quatro papéis a partir dos domínios, ordem, par e preços ocorreu nos blocos 32.015.251 e 32.015.293. Os identificadores, signatários e blocos de pré-verificação estão em [public-state.json](evidence/prommx239/public-state.json).

[Primeira venda no fork](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003583786) e [teste de espera e limite do titular](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897680). Foi usado o bytecode original do mercado no bloco da respectiva ordem, com o pai validado por dois provedores. O laboratório substitui somente a superfície ArbSys pelo número, rede e hash do pai do fork e cria a fábrica de teste. Ledger da pool, reservas, contratos dos tokens e assinaturas não foram sintetizados. O saldo nativo descartável foi fornecido pela VM. O depósito local no contrato WHYPE gerou o token do ensaio. Nenhuma carteira real foi usada ou personificada.

| Bloco do fork | Condição | Resultado exclusivamente local |
|---|---|---|
| 32.028.447 | Venda de 0,0005 WHYPE | Crédito de 0,034740 USDC, taxa de pool de 0,000035 USDC |
| 32.029.761 | Espera real de 120.096 ms antes da assinatura e da coleta, venda de 0,0005 WHYPE | Quatro provas, 9.362 ms disponíveis ao receber a resposta. Crédito de 0,034769 USDC, taxa de 0,000035 USDC, revisão local 14 e saldos reconciliados |
| 32.029.893 | Mesmos valores econômicos informados pelo titular, venda de 0,002 WHYPE e mínimo 0,139328 USDC | Saída assinada de 0,139103 USDC, 0,000225 USDC abaixo do mínimo. Reversão por limite com nonce, autorização, fundos e revisão preservados |

O último teste teve 9.921 ms de evidência restante ao receber a resposta. A causa da recusa desse novo teste foi o preço. O episódio anterior do titular foi uma expiração. Não se pode atribuir a ele o preço observado em um bloco posterior. Não foi reduzido o mínimo autorizado.

O fork é uma execução contra um estado fixo. O tempo de prova, as assinaturas e os dados vieram dos serviços reais. Não foram modificados os prazos das ordens. A passagem de tempo entre simulação e inclusão pública, a disponibilidade de um relayer financiado e a confirmação de uma carteira real não foram comprovadas. A compra foi executada no sistema local, com provas públicas de compra verificadas em consulta separada. Não houve compra no fork público com saldo USDC do proprietário.

## Próxima validação financeira

A primeira implantação candidata é a da Testnet descrita no [plano](PROMMX-2.3.9-DEPLOYMENT-PLAN.md). Somente depois de sanar as pendências, definir custo vigente e obter autorização específica, registrar para cada sentido conta, rede, bloco, verificador, clone, limites, dois nonces, recibos de autorização separados, quatro assinaturas recuperadas, hash da execução, status 1, Settled, Swap, AtomicTrade e Transfer. Conferir em dois provedores a cadeia canônica e a finalidade. Calcular taxas da pool, recompensa, gas efetivo, mudança de allowance, saldos líquidos e reservas. Conferir a entrada correspondente em Activity. Repetir com usuário independente e extensão real antes de submeter o plano Mainnet.
