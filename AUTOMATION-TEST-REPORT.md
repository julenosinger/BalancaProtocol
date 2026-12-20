# Balança Protocol · Relatório técnico da Fase 1.1

**Classificação da preparação em 20/12/2026 · PARCIALMENTE APROVADA**

A revisão de rotação, a reconciliação em Anvil e o pacote de consulta passaram nas condições descritas. O endereço do novo Witness ainda não está ativo. Nenhuma assinatura pública do motor é possível. Os dois serviços possuem os nomes esperados de Secrets. O cadastro não comprova a identidade das chaves. Não liberar o ciclo assinado nem iniciar a Fase 2 com este resultado.

## Decisão operacional

A preparação técnica passou nas suítes locais. A operação automática na Elysium permanece bloqueada. Os recursos publicados aceitam apenas consultas e simulações. Os módulos não incluem um emissor de transações públicas, mesmo com os dois nomes de Secrets presentes.

| Pendência | Condição objetiva para avançar |
|---|---|
| Monitoramento remoto | Investigar a limitação do RPC com telemetria de leitura e comprovar ciclos completos, com margem de tempo suficiente. Não desativar o circuito ou dilatar o prazo. Se o RPC continuar insuficiente, revisar um provedor Elysium autorizado antes de alterar qualquer URL. |
| Rotas e custódia | Conferir as rotas das zonas e a segregação administrativa. Não duplicar os Secrets. A identidade das duas carteiras ainda não foi aferida nos serviços de Testnet. |
| Separação do Witness | Renovar a simulação, revisar manualmente a rotação e exigir recibo, finalidade e papéis. Manter o Operator revogado. Não alterar o Guardian. |
| Envio controlado | A versão publicada não tem um mecanismo de envio. Levar os controles locais aos signatários isolados, auditar as políticas e validar com uma sessão autorizada de uso único. A mudança das variáveis por si só é insuficiente. |
| Proteção de margem | A posição zerada não compensa margem abaixo de 10 USDC. Não liberar aumento de risco. O proprietário mantém o controle do capital. |
| Próximas fases | Fase 2, hedge, operações recorrentes, gestão de capital e retomada do mercado permanecem sem autorização. |

## Histórico e escopo

| Referência | Originais | Motor | Navegador Python | Região visual protegida |
|---|---:|---:|---:|---|
| c93fac8f428b2539e6a7e2fc7c410a5156b3c2be | 254 | 0 | 10/10 | 128 referências |
| 47a9056 · arquitetura inicial | 254 | 3 | 10/10 | 128 sem diferença |
| 8916c8df0c17706aee9c1062a892fcb620df4a52 · entrada consolidada | 254 | 42 | 10/10 | 128 referências novamente comparadas |
| 81b822a389ded03fa87829f76ebf1110ac411f5e · primeira rodada 1.1 | 254 | 66 | 10/10 | 128/128 iguais |
| 08f5406d58a8e87a45c430e2f77a832ac6914f47 · diagnóstico | 254 | 68 | 10/10 | 128/128 iguais |
| b34d4088dab05f20d2ae68d65c67164dbdb7d86a · cadência e reserva | 254 | 73 | 10/10 | 128/128 iguais |
| 982f6283238b62087bee4f72ff94005a2c9f5bc5 · versão publicada | 254 | 75 | 10/10 | 128/128 iguais |

A branch remota foi identificada em 5485fe6 antes de consolidar as últimas correções de runtime e a documentação da Fase 1 em 8916c8d. O commit de código 81b822a contém 18 arquivos alterados em relação a essa consolidação. Em 08f5406 o diagnóstico e o isolamento das chamadas passaram a abranger 19 arquivos acumulados de código e testes. A versão b34d408 acrescentou espaçamento de requisições, bloqueio por epoch divergente e reserva local prévia de nonce. O código 982f628 unificou o cálculo da renovação, ajustou o agendamento do próximo slot e acrescentou a opção de ensaio em tempo real. O fechamento posterior só altera os sete documentos. A referência da main observada é c13b7aaad84aa97a4abfe9ce69c70b7058310cbc. Não houve merge.

Os totais Node passam de **296 para 329**, com 33 casos adicionais, zero falhas e zero ignorados nas rodadas completas. As contagens não somam provas auxiliares ou suítes de navegador. O primeiro ensaio sem a captura de implantação só abrangia os 239 casos da raiz. Os 15 casos adicionais do replay passaram com o manifesto reconstruído e os dados coletados no bloco 37298403. O hash do manifesto foi novamente conferido. A reconstrução utiliza os dois blocos de criação e os artefatos fixados. Não se deve considerar o replay prova de um saldo presente.

## Resultado por área

- **Navegador**. As dez suítes environments, execution, hardening, live, multi, position, reserve, review, unified e verify terminaram com código zero antes e depois. trading.browser.js também passou no Anvil com runtime do livro conferido por hash. A revisão manual inclui rejeição, envio incerto, carteira trocada e recuperação. Em [UI-PRESERVATION-REPORT.md](UI-PRESERVATION-REPORT.md) constam a matriz, os detalhes de captura e as limitações.
- **Resiliência**. Foram verificados 429, Retry-After, -32017 parcial com repetição apenas dos IDs recusados, timeout, cancelamento, concorrência, agrupamento indisponível, identidade do lote, indeferimento de redirecionamento, indisponibilidade de cada fonte, reorg, recibo ausente, revert e parada. As leituras individuais e agrupadas coincidiram integralmente no bloco 37298881. O ensaio histórico de paridade não dá crédito operacional. O monitor exige leituras novas.
- **Integração V4**. Uma rede local com contas descartáveis reproduziu a revisão, a rotação pela Treasury local, revogação do Operator e restauração separada com cap de 0,5 HYPE e expiração intocada. Foram conferidos eventos, revisão, epochs, função Guardian, roles, bytecodes, recibos, finalidade e ausência de first após a reconciliação. Os ensaios auxiliares de posição, liquidação parcial, quarentena IOC, reinicialização e invalidação passaram. Os testes do Vault verificaram 32 invariantes gerados, segregação, recuperação e limites. As redes 998 e 999 eram instâncias Anvil com ABI controlada.
- **Sessão automática local**. Seis pares de transações, 12 recibos finalizados nas sequências 2 a 7. Alternância entre posição zero e −0,1 HYPE. Foram transcorridos 1.500 segundos de tempo de cadeia local acelerado na rodada final. Os blocos avançaram junto do relógio local de teste. Não se trata de 25 minutos de operação remota em tempo real. A origem de mercado do ensaio local era sintética. A primeira execução revelou que o índice único bloqueava uma duplicata tarde demais no processo de assinatura. Agora a verificação também precede a assinatura. Uma intervenção local explícita isola o ensaio de perda anterior ao envio. Nenhum hash incerto foi retransmitido.
- **Segurança dos papéis**. Foram exercitados Secret ausente, entrada inválida, chave trocada, colisão, permissão alterada, chain ID e contrato incorretos, ABI, teto de gas, orçamento diário inteiro, nonce divergente e administração indevida. O dry-run não acessou o valor de uma propriedade Secret instrumentada. Foram recusadas tentativas de fornecer calldata ao Worker. Dois agendamentos concorrentes no workerd local com emergency_stop=1 produziram somente um bloqueio e zero saída de rede. O stop remoto não foi acionado.
- **D1 e recuperação**. Uma falha de gravação preservou o registro pendente para entrega idempotente. Houve teste de reabertura de SQLite entre as etapas, respostas perdidas do Witness e do Reconciler, bloqueio pela margem, expiração durante a recuperação, entrega tardia de uma lease vencida, três recuperações sem reenvio e interrupção de emergência. O journal manual usa banco separado e passou em worker/local-check.cjs.
- **RPC público**. No workerd local com conectividade pública permitida somente para leitura, 16 requisições externas do coordenador e 21 do Witness, em comparação com 25 e 29 antes do agrupamento. Bloco 37303953, simulação de attestPosition no bloco 37303985, estimativa 217.338, nonces 3 e 3. Info e HyperEVM deram posição zero e margem livre zero. Não havia first real para simular publicamente reconcilePosition. A rotação administrativa em eth_call foi revalidada no bloco 37306027. Ver [WITNESS-ROTATION.md](WITNESS-ROTATION.md).

## Achados corrigidos e limitações da medição

O primeiro ensaio em tempo real foi interrompido antes da segunda operação Witness. O agendador calculava 70 segundos de antecedência e a política usava 60. Com 68 segundos restantes, o motor recusou com WRONG_ACTION. Não houve envio dessa tentativa. O teste acelerado havia pulado o intervalo. A política e o agendador agora usam a mesma função. Um teste adicional confere cada segundo de 0 a 301 e outro verifica o despertar depois de um slot já processado.

Na versão de entrega, uma leitura no workerd local registrou BAD_OBSERVATION no controle da simulação. Entre o início da coleta e o bloqueio transcorreram cerca de 17,4 segundos, suficientes para exceder a tolerância de 15 segundos. Não há registro que permita atribuir uma causa de rede específica. O monitor recusou essa amostra sem assinatura. A prova de sucesso usa uma execução separada, com dados novos. Os dois resultados são preservados no pacote.

## Sessão adicional em tempo real

Depois da correção, uma nova cadeia Anvil concluiu cinco pares consecutivos, das sequências 2 a 6, com quatro renovações e dez recibos distintos finalizados. A etapa de pares durou 1063 segundos de relógio e 1064 segundos da cadeia local. Não houve aceleração do relógio nessa execução. Os intervalos usaram a decisão do agendador. Cada par teve os dois papéis, com reabertura do SQLite e recuperação de resposta perdida. Os dez hashes constam em realtime.log. As duas séries de ensaios são independentes e não correspondem a transações na Elysium pública.

## Histórico público independente

Os recibos [Witness no bloco 37272613](https://testnet.elysium.kinetiq.xyz/tx/0x5a30a243e363c62738e114ca6909fcaf4b5e605df6113457302a395230fb1ecc) e [Reconciler no bloco 37272927](https://testnet.elysium.kinetiq.xyz/tx/0x63b38bf895b7289a65f1610da2b91fe4408b0600b9c49c506c391190361909fa) foram confrontados com o estado e os eventos em cada bloco e com a finalidade. A sequência 1 teve first consumida e validade até 13h29min47s UTC em 20/12/2026. O monitor não realizou essas operações. A validade não foi renovada.

## Cloudflare

Os dois endereços públicos autorizados são o [app isolado](https://balanca-automation-preview.julenosinger.workers.dev/) e o [painel de leitura](https://balanca-automation-testnet.julenosinger.workers.dev/automation). Há somente um cron, no coordenador. CYCLES aponta para MarketCycle e o namespace SQLite foi encontrado. Os bindings WITNESS e RECONCILER usam os respectivos Workers privados, sem cron ou subdomínio público. Os dois D1 foram identificados pelo nome e UUID. Não foi ligado domínio personalizado, banco de produção ou chave do proprietário ao coordenador.

| Módulo baixado via API | Bytes | SHA-256 |
|---|---:|---|
| balanca-wallet-review-preview | 2544345 | `9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20` |
| balanca-automation-preview | 2544345 | `9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20` |
| balanca-automation-testnet | 141421 | `76352ed7688ba7199a16743974121762eaf04781e1ed10659faa9e76f8eacd89` |
| balanca-reconciler-testnet | 154832 | `d8426335aab89229864666cb980e28e19df6a5d17dc10789ccec12c0b78ed29d` |
| balanca-witness-testnet | 154817 | `46f32d5bf115525f8d02250bbb8821f77943f263ecb76773c386cd31c896b868` |

A comparação usa bytes de módulos ES, não datas de upload. Os hashes devem coincidir com node automation/build.cjs e node worker/build.cjs. O código em produção não foi alterado. A conta compartilhada permanece risco de administração comum.

As versões de publicação obtidas pela API são `01456555d7fd4ddba162aa8cd723eab0` no coordenador, `d5abc2a833e3456a9fe3c6cc08283b04` no Witness e `654ec6fc77584e3bb5376d952aea7cef` no Reconciler. Os logs estão habilitados com traces desligados nesses três serviços. A consulta integral à telemetria não estava disponível. As listas de rotas das oito zonas não puderam ser inspecionadas por falta de permissão. A auditoria de domínios personalizados, subdomínios, handlers HTTP e Service Bindings foi separada. O diagnóstico remoto usa o estado do Durable Object, o D1, o status HTTP e os metadados da API.

O [roteiro do proprietário](AUTOMATION-SETUP.md) centraliza os passos. A [ficha administrativa](WITNESS-ROTATION.md) contém a transação decodificada. As decisões de segurança estão em [SIGNER-SECURITY.md](SIGNER-SECURITY.md). A arquitetura e a recuperação estão em [AUTOMATION-ARCHITECTURE.md](AUTOMATION-ARCHITECTURE.md) e [AUTOMATION-ROLLBACK.md](AUTOMATION-ROLLBACK.md).

## Monitor publicado

No corte de 14h45min52s de Brasília em 20/12/2026 havia 12 registros no D1. Contagem agrupada por resultado ou motivo de bloqueio.

| Resultado | Ciclos |
|---|---:|
| RPC_THROTTLED | 6 |
| SOURCE_OR_VALIDATION_FAILED | 5 |
| STALE_BLOCK | 1 |

O último registro foi ERROR em SIMULATING_WITNESS, com circuito OPEN e nenhuma gravação on-chain. O motivo foi RPC_THROTTLED. O agendador registrou o próximo horário de avaliação para 15h15min52s de Brasília. Não há comprovação de continuidade do RPC remoto. O histórico inclui as tentativas anteriores à última versão. O ciclo das 14h07min51s avançou até SIMULATING_WITNESS e recusou uma validação sem diagnóstico detalhado. Às 14h15min30s o provedor limitou as leituras. O período de recuo foi respeitado. A aplicação local não substitui o resultado remoto. Nenhuma ação de envio foi executada em qualquer ciclo do D1. Manter o sistema sem assinatura até a solução das pendências e nova autorização.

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

## Arquivos da Fase 1.1

Diferença desde 8916c8d em 26 arquivos. No histórico acumulado desde c93fac8 são 37 adições. Nenhum arquivo da referência original foi excluído ou editado.

| Tipo | Caminho |
|---|---|
| Modificado | `AUTOMATION-ARCHITECTURE.md` |
| Modificado | `AUTOMATION-ROLLBACK.md` |
| Modificado | `AUTOMATION-SETUP.md` |
| Novo | `AUTOMATION-TEST-REPORT.md` |
| Modificado | `SIGNER-SECURITY.md` |
| Modificado | `UI-PRESERVATION-REPORT.md` |
| Novo | `WITNESS-ROTATION.md` |
| Modificado | `automation/build.cjs` |
| Modificado | `automation/chain.cjs` |
| Modificado | `automation/config.cjs` |
| Modificado | `automation/cycle.cjs` |
| Novo | `automation/group.cjs` |
| Novo | `automation/identity-ethers.mjs` |
| Modificado | `automation/key-preflight.cjs` |
| Novo | `automation/machine.cjs` |
| Modificado | `automation/policy.cjs` |
| Modificado | `automation/private.mjs` |
| Novo | `automation/rotation.cjs` |
| Modificado | `automation/runtime.mjs` |
| Modificado | `automation/status.mjs` |
| Novo | `automation/test/automatic.cjs` |
| Modificado | `automation/test/engine.test.cjs` |
| Novo | `automation/test/local-session.cjs` |
| Novo | `automation/test/parity.cjs` |
| Novo | `automation/test/phase11.test.cjs` |
| Modificado | `automation/test/runtime.cjs` |
