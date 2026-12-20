# Balança Protocol · Revalidação da Fase 1.1

**PARCIALMENTE APROVADA · 20/12/2026 · rotação e ativação suspensas**

Referência [2a3a151](https://github.com/julenosinger/BalancaProtocol/blob/2a3a151b544b2d9fe0d3bed5c04a9b316d118478/AUTOMATION-TEST-REPORT.md), revisão técnica [49ffc5e](https://github.com/julenosinger/BalancaProtocol/commit/49ffc5e951bc00e3c6127b85e3b27d030d55e1e3) na branch feature/autonomous-protocol-engine. O commit deste relatório contém apenas documentação adicional. Horários de Brasília, UTC−3. O recorte D1 vai da primeira entrada até 16:34:12 e contém 46 registros distintos, todos com writes=0. Os resultados são de preparação. Não há autorização de operação pública.

## Identidade e cadastro

A repetição de endereço na página 7 do PDF anterior afetou a linha do AMM. A versão corrigida preserva as demais páginas e os links. No código inicial e final, nas variáveis dos três Workers, na ABI e nas leituras encadeadas, os contratos são distintos.

| Rede Elysium Testnet 99801 | Endereço |
|---|---|
| BalancaAMM V4 | 0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8 |
| HedgeMandate V4 | 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC |
| Treasury | 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d |
| Guardian e Witness antes da rotação | 0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12 |
| Reconciler autorizado | 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 |
| Witness dedicado sem papel atual | 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 |
| Operator ainda autorizado | 0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f |

O mercado 0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067 estava pausado. No bloco 37.318.332 a leitura mostrou revisão 6, epoch e sequência 1, nenhuma ordem aberta, nenhuma primeira observação e nenhum hedge pendente. A chamada de teste de rotateObserver da Treasury manteve o Reconciler e indicou o Witness dedicado, retornou 0x e estimou 110.204 unidades de gas a 100.000.000 wei por unidade. Custo estimado de 0,0000110204 HYPE, sem assinatura, envio, recibo ou efeito. O perfil preparado exige o mesmo Guardian e o Operator nulo. Uma mudança bloqueia o perfil atual. Não se restaura o Operator automaticamente.

O diagnóstico privado identityMatch, armazenado uma vez por versão, comparou dentro de cada Worker o endereço derivado com o endereço público esperado. Ambos corresponderam. A resposta não leva chave, desafio ou assinatura. A autorização contratual é avaliada à parte. A chave dedicada do Witness continua sem permissão. A permissão do Reconciler não concede ao motor direito de assinar. Os valores dos dois Secrets foram preservados. Não cadastrar outros.

## Monitor em Cloudflare

Os primeiros 12 registros tinham 0 simulações, como no relatório anterior. Até o primeiro deployment desta revisão a versão antiga já tinha 10 sucessos em 37 registros, inclusive quatro seguidos até 16:15:35. A falha era intermitente. Uma ocorrência histórica de BAD_OBSERVATION às 15:52:58 não contém dados para distinguir atraso de origem ou identidade inválida. As verificações de conta, mercado, ativo, fonte e validade continuam obrigatórias.

A versão de diagnóstico 1 falhou às 16:17:44 e simulou às 16:19:08. A versão 2 recusou observação vencida às 16:21:45 e retornou RPC_THROTTLED às 16:22:57. A espera por item multiplicava o atraso de um único lote. Na versão 3 há no máximo três operações por lote, um transporte simultâneo por origem, espaçamento mínimo de 1.050 ms e recuo por resposta. O prazo maior de Retry-After atravessa alarmes. A coleta do signatário é independente e ocorre após a leitura inicial. O circuito reabre para falhas e só volta ao estado fechado após sucesso. O DO serializa cron e alarmes por mercado. Nenhum timestamp é renovado.

### Todos os registros da versão phase11-preflight-3 até o corte

| Fim BRT | Bloco da simulação | Duração s | HTTP 429 | Itens −32017 | Maior idade s | Gas ou motivo | Circuito |
|---|---:|---:|---:|---:|---:|---|---|
| 16:25:20 | 37319516 | 23,332 | 1 | 5 | 10,410 | 217334 | CLOSED |
| 16:27:47 | 37319846 | 27,256 | 1 | 6 | 11,710 | 217335 | CLOSED |
| 16:30:16 | 37320219 | 28,626 | 3 | 3 | 10,381 | 217334 | CLOSED |
| 16:32:51 | — | 34,834 | 2 | 15 | — | STALE_OBSERVATION | OPEN |
| 16:34:12 | 37320782 | 21,457 | 1 | 2 | 8,721 | 217326 | CLOSED |

Resultado de 4/5, maior série consecutiva de 3. As contagens agregam Elysium no coordenador e na política, por resposta HTTP e por item JSON-RPC. A idade é medida no fim do ciclo para a mais antiga das duas fontes. A duração inclui as leituras preliminares. Continua valendo idade estritamente inferior a 15 s, adiantamento máximo de 1,5 s e janela contratual de 300 s. Às 16:32:51 a quarta tentativa descartou evidência vencida na simulação e abriu o circuito por 60 segundos. Às 16:34:12 a tentativa seguinte fechou o circuito sem intervenção. Não há garantia contra nova limitação do provedor.

Cada sucesso confirmou posição 0 HYPE, margem 0 USDC, piso 10 USDC, ordens zero, AMM pausado e permissão de escrita zero. Hyperliquid Info e HyperEVM L1Read na rede externa 998 foram observados separadamente. O eth_call de attestPosition usou o endereço do atual Witness como remetente simulado. A ausência de first impossibilita uma simulação pública legítima de reconcilePosition. Não se obteve crédito, alteração de estado ou finalidade pública. O teste workerd local com fontes públicas passou separadamente com 20 pedidos do coordenador e 22 da política.

## Regressões e segurança

| Prova | Antes | Depois |
|---|---|---|
| Testes Node do app | 254 | 254 |
| Testes Node de automação | 75 | 90 |
| Total de testes Node | 329 | 344, sem falhas ou saltos |
| Suítes de navegador | 10/10 | 10/10 |
| Comparações RGB e geometria com c93fac8 | 128/128 | 128/128 |
| Painel isolado remoto | Fora da contagem | 12 combinações aprovadas |

Além dos testes Node, passaram D1, build, workerd com três módulos, verificação e replay, reconciliação manual, vault com 32 invariantes parametrizadas e integração de trading local. A primeira tentativa de trading anterior à alteração não tinha o runtime necessário. A repetição com o runtime verificado e a execução final passaram. O navegador de laboratório do painel precisou aceitar o certificado do proxy local. Na leitura direta do aplicativo o snapshot do bloco 37.316.912 foi verificado, mas o histórico completo não carregou. Os dois checkpoints antigos constam como FINALIZED no D1, separados da simulação atual. O status por HTTPS e os módulos via API tiveram verificação independente. As capturas usam o mesmo Chromium, dados controlados e carteira de teste. Consulte [preservação da UI](UI-PRESERVATION-REPORT.md).

- Em Anvil, o ensaio de tempo real mediu 1063 s de relógio e 1064 s de cadeia. Cinco pares chegaram à finalidade, com intervalos de 233, 232, 232 e 232 s entre as primeiras observações. Foram minerados 66 blocos por confirmação. A sessão usou o transporte local e atravessou a revisão de transporte RPC da nuvem. O teste acelerado foi repetido sobre o código final e concluiu seis pares em 1.501 s simulados, alternando 0 e −0,1 HYPE. As fontes locais são controladas.
- A política estima cada etapa com coleta, RPC, inclusão, confirmação e reserva. Recusa duas etapas a partir de 300 s ou tempo residual insuficiente. O teste local controlado cobre atraso, perda de respostas após envio, retomada de SQLite, recibo ausente, assinatura antes de falha de envio, operação incerta, stop, expiração e repetição de sequência. A bateria cobre reorg, nonce, falhas de papel e chave, origens divergentes, limitação, emergência e sigilo. Nada disso mede a finalidade real futura da Elysium.
- O ensaio comum negou a margem de 9 USDC. Uma sessão local específica, pausada, com Operator revogado, admitiu uma única observação por papel com posição e margem zero, terminando em 160 s da cadeia. O mandato manteve marginDeficit e riskBreach, sem renovação ou permissão para ampliar risco. No teste normal os limites locais são oito ações Witness e seis Reconciler, com reserva individual de custo de 0,1 e 0,05 unidade nativa por dia UTC. O teto público de ambos permanece zero.
- A rotação, a invalidação e a eventual restauração separada do Operator ocorreram só no Anvil. O caso com saldo zero manteve a revogação. A integração preservou o Guardian e verificou eventos e estado final. A reserva de nonce e custo é persistente no laboratório. Não há emissor público ou nonce público consumido pelo motor.

## Correspondência da publicação

| Serviço | Versão 100% | SHA-256 do módulo |
|---|---|---|
| balanca-automation-testnet | de6698a758484466aca5372cbe5086b8 | 2b9856d74748afa776d06e25d2bfdd6f37bceb6d9d0b8e55f673dc7d5bda9c75 |
| balanca-witness-testnet | 3f003f31c5304c23997a69648959060b | 7f863fa3678f1116005d26be3d470d05bf7918b664384685d5157b4ec5a954e0 |
| balanca-reconciler-testnet | 7cf0a1cf72714760ac444eb798838629 | ecda3b50960e36778253a8f8f8d1055402e0e9dcf3ed6f8d2c3fe5cc88864932 |

O coordenador usa CYCLES (MarketCycle), DB (balanca-automation-testnet-db, fd685b1c-7eec-401b-a9c5-079cd9f17a4e), WITNESS e RECONCILER. O cron de cinco minutos é de recuperação, há alarmes do Durable Object entre os disparos. Os signatários não têm cron nem URL workers.dev ativa. Os módulos recuperados foram comparados com a compilação de 49ffc5e. Os dois previews manuais permaneceram binariamente iguais. Nos três Workers, AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false, MAX_DAILY_WRITES=0 e GAS_CEILING=500000. D1 com stopped=1, emergency_stop=0, generation=1.

Os dois Workers de política têm um Secret cada e HTTP 404 fixo. O coordenador não tem Secret de carteira. Verificados Service Bindings, referências, domínios da conta, URLs de preview, aliases, observabilidade e limites do build. As consultas a rotas por zona, administração da conta e contagens em Workers Observability retornaram HTTP 403. Registros históricos completos de telemetria não foram auditados. Permanece pendente verificar as tabelas por zona e a separação de privilégios de publicação. Os dois serviços compartilham uma conta. Não aprovar a rotação até concluir esta verificação. Não iniciar a Fase 2. Ver [segurança](SIGNER-SECURITY.md) e [rollback](AUTOMATION-ROLLBACK.md).

## Alterações de código a partir de 2a3a151

- automation/chain.cjs
- automation/config.cjs
- automation/cycle.cjs
- automation/key-preflight.cjs
- automation/policy.cjs
- automation/preflight.cjs
- automation/private.mjs
- automation/telemetry.cjs
- automation/test/automatic.cjs
- automation/test/local-session.cjs
- automation/test/reliability.test.cjs
- automation/test/runtime.cjs

Documentação atualizada em AUTOMATION-ARCHITECTURE.md, AUTOMATION-SETUP.md, AUTOMATION-TEST-REPORT.md, SIGNER-SECURITY.md, WITNESS-ROTATION.md, AUTOMATION-ROLLBACK.md e UI-PRESERVATION-REPORT.md. Nenhum contrato ou arquivo do aplicativo foi alterado. A [medição anterior](https://github.com/julenosinger/BalancaProtocol/blob/2a3a151b544b2d9fe0d3bed5c04a9b316d118478/AUTOMATION-TEST-REPORT.md) fica preservada no histórico.

## Reprodução

Usar Node 24, Anvil 1.7.1 e dependências do lock de vault. Os testes que exigem manifesto e captura dependem de BALANCA_MANIFEST e RPC_CAPTURE com os arquivos validados. Para a integração automática, iniciar uma instância nova de Anvil na porta de loopback 18676, chain ID 99801, contas descartáveis e execução silenciosa. Não apontar esses testes para RPC remoto.

```sh
npm ci --prefix vault
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node worker/local-check.cjs
node automation/test/automatic.cjs
node automation/build.cjs /tmp/balanca-worker-build
node automation/test/runtime.cjs /tmp/balanca-worker-build
```

O teste workerd exige Miniflare instalado separadamente. Os navegadores e integrações publicamente acessíveis são descritos no [roteiro](AUTOMATION-SETUP.md). O código com envio local não integra nenhum Worker.

Repetir o ensaio automático com --realtime e --zero-audit, cada um com nova instância local de Anvil e chaves descartáveis. Não introduzir chaves existentes em testes.
