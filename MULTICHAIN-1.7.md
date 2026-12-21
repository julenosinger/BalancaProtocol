# Balança Protocol · Fase 1.7

**Parcialmente aprovada na engenharia. Ativação pública bloqueada.** Verificação de 21/12/2026. Horários em UTC, exceto quando indicado. A Testnet permaneceu pausada. A única transação administrativa tratada aqui foi a rotação que o proprietário já tinha executado.

## Decisão do ciclo

O proprietário autorizou um único par na Elysium Testnet, sujeito a todas as condições. Usei 20h53 UTC (17h53 de Brasília) como encerramento conservador da autorização. O limite de tempo terminou sem assinatura e sem transmissão. Gas gasto pela automação na rede pública foi zero. Não ficou uma tarefa armada para depois do prazo.

| Condição | Exigência | Resultado |
| --- | --- | --- |
| Escopo | Elysium 99801, sequência 2 → 3, epoch 1, revisão inicial 7 | Sequência **2**, revisão **7** no bloco 37.523.648 |
| Método | Um `attestPosition` e um `reconcilePosition` | 0 enviados, 0 recibos do par |
| Financeiro | Posição e margem zero, valor 0, 500.000 gas e 0,12 gwei por papel | Até 0,00006 HYPE por papel e 0,00012 HYPE total. Não houve débito |
| Validade | Fonte original com idade inferior a 15 s e janela de até 300 s | 5 leituras marcadas como expiradas na triagem |
| Preço | Diferença entre marcação e oráculo de no máximo 1% | 69 de 69 amostras Info e 61 de 61 amostras L1Read divergiram |
| Finalidade | Recibo do Witness finalizado antes do Reconciler, com folga de tempo | Defasagem entre ponta e bloco finalizado de 10 a 919 s, mediana de 472 s |
| Repetição | Nenhuma renovação, reposição ou retransmissão | Nenhuma. A autorização encerrou-se sem uso |

Foram concluídas 10 conferências de posição, margem, saldo, ordens e nonces. Checagens de estado sem conclusão foram mantidas com seu motivo (L1_REORG_OR_STALE × 4, TIMEOUT × 1). O erro composto `L1_REORG_OR_STALE` pode indicar bloco obsoleto ou mudança de hash. Ele não comprova por si só uma reorganização. A triagem de preços e finalidade registrou separadamente RPC_REJECTED × 2, SOURCE_OR_VALIDATION_FAILED × 1, STALE_OBSERVATION × 5. As amostras incompletas nunca autorizaram escrita.

O monitor fez 69 triagens entre 2026-12-21T19:54:33.219Z e 2026-12-21T20:52:48.318Z. A marcação variou de 56,585 a 64,3087 USD e o oráculo registrou 109,997 USD. Só 15 leituras tiveram defasagem inferior a 210 s. A reserva de 90 s para a preparação e a confirmação restringe o início. Uma defasagem pequena no instante de leitura não garante que o bloco seguinte será finalizado a tempo. O Worker ainda exige um recibo canônico e finalizado. A triagem não autoriza assinaturas.

O [verificador local](automation/audit/gate-report.cjs) compara a marcação ao oráculo em cada fonte e compara também as duas fontes por campo. A diferença relativa na Info ficou entre 4.153 e 4.855 pontos-base, truncada apenas para apresentação. Entre as 61 leituras com os dois preços, 2 divergiram mais de 1% entre as fontes em pelo menos um campo. As demais 59 concordaram entre si dentro da tolerância, mas ainda violaram a regra de marcação contra oráculo. A triagem comparou valores inteiros em Q18. A L1Read de HYPE retorna preços com quatro casas decimais. O gas ficou dentro do limite em 69 leituras. Após contabilizar o tempo de cada coleta e o prazo do proprietário, 15 leituras tiveram folga nominal de finalidade.

As 12 primeiras amostras preservam o instante de recebimento da Info, sem um campo separado para o início da requisição e o índice do ativo nessa fonte. Essas amostras contribuem para a estatística de preços, sem crédito de atualidade. A API de contexto não fornece um timestamp de origem. O caminho de execução exige o início e o fim da coleta e uma leitura em bloco externo com tempo e hash próprios. O verificador lê somente os arquivos da branch. Ele permite conferir consistência, limites, hashes dos arquivos e o vínculo com os dados das seis chamadas reproduzidas. Conferir a canonicalidade de novo requer consultar os RPCs.

Houve uma reinicialização do ambiente de testes local. A maior distância entre inícios de duas amostras foi 94,42 s. As leituras representam instantes observados, sem interpolação. Não há garantia sobre os intervalos entre elas. O monitor publicado e os dados do D1 sobreviveram à interrupção do laboratório.

## Prova pública da rotação

[Transação do proprietário no explorer](https://testnet.elysium.kinetiq.xyz/tx/0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356) · [Recibo, eventos e estados](automation/evidence/phase17.json) · [Verificador](automation/audit/receipt17.cjs)

| Campo | Evidência conferida |
| --- | --- |
| Hash | `0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356` |
| Bloco de inclusão | 37.511.787, hash `0xd267c8dd2daa5a6f17c9305530a9985118d44ea827832286d9466fd4543a721b` |
| Finalidade | Bloco e transação conferidos no índice 2. Status 1. O marcador RPC `finalized` ultrapassou a inclusão. Reconsulta da inclusão e do marcador pelos números e hashes |
| Treasury | `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`, nonce 10 |
| BalancaAMM V4 | `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8` |
| HedgeMandate V4, destino | `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC` |
| Mercado | `0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067` |
| Conta dedicada | `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` |
| ABI V4 | `rotateObserver(address,address)`, seletor `0x7ac45a13`. Argumentos na ordem Reconciler e Witness. Comparação integral com a revisão da Fase 1.6, decodificação e recodificação idênticas |
| Gas | 99.877 unidades a 100.000.000 wei, taxa de 0,0000099877 HYPE do proprietário. Valor transferido zero |
| Eventos | `PositionInvalidated(Treasury, 1)` e `Mandate(0x0000000000000000000000000000000000000000, 0, 0)` |

A verificação consultou o bloco da revisão anterior, a inclusão e o estado mais recente. O ABI provém do artefato V4 fixado no repositório. A Treasury, o Guardian `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12` e o Reconciler foram preservados. O Witness passou para a carteira dedicada. O Operator ficou no endereço zero. Os limites históricos de ordem e expiração que continuam nos getters não concedem autorização ao antigo endereço. Um saldo do endereço nulo não pertence a um Operator.

A sequência avançou de 1 para 2, a revisão de 6 para 7 e os dois epochs permaneceram em 1. A observação anterior perdeu validade. Não havia ordem nem observação pendente. O mercado permaneceu pausado. Foram conferidos os hashes de código dos quatro contratos, os vínculos nas duas direções, identificador de mercado, unidades e parâmetros de risco. A janela V4 continua em 300 s. A verificação usa a semântica de finalidade fornecida pelo RPC da Elysium. Não é uma prova separada de liquidação econômica na cadeia mãe.

A última verificação completa da conta ocorreu no bloco 37.523.648. O Witness tinha 0,001 HYPE de gas, nonce confirmado e pendente 0. O Reconciler tinha 0,0004811422 HYPE, nonce confirmado e pendente 1. Ambos cobriam o teto individual autorizado. O número de transações e as leituras da conta são compatíveis com a ausência de envio no intervalo. Não foi necessário recarregar as carteiras.

## Workers e controle de execução

| Serviço | Uso efetivo e identidade | Estado |
| --- | --- | --- |
| [balanca-automation-testnet](https://balanca-automation-testnet.julenosinger.workers.dev/status) | Coordenador sem chave de carteira. Credenciais de RPC segregadas `ALCHEMY_API_KEY` e `ALCHEMY_MAINNET_API_KEY` | Leitura, simulação, agendamento e auditoria |
| [balanca-witness-testnet](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-witness-testnet/production/settings) | `WITNESS_PRIVATE_KEY` · `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` | Secret existente, identidade correspondente, serviço privado, sem assinatura |
| [balanca-reconciler-testnet](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-reconciler-testnet/production/settings) | `RECONCILER_PRIVATE_KEY` · `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` | Secret existente, identidade correspondente, serviço privado, sem assinatura |
| [balanca-automation-preview](https://balanca-automation-preview.julenosinger.workers.dev/) | Aplicativo de validação | Preservado |
| [balanca-wallet-review-preview](https://balanca-wallet-review-preview.julenosinger.workers.dev/) | Aplicativo visual aprovado | Preservado |

[Monitor multichain](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) · [Controle de leitura](https://balanca-automation-testnet.julenosinger.workers.dev/automation) · [Estado](https://balanca-automation-testnet.julenosinger.workers.dev/status)

Os três módulos publicados foram obtidos de volta da API e comparados byte a byte com a compilação `--post-rotation-readonly` do código em [48b67b2](https://github.com/julenosinger/BalancaProtocol/commit/48b67b206d00a502ef1fb6cdf5d1fc6144bb60dc). A compilação final reproduziu os hashes. Os serviços privados recebem apenas o respectivo Secret e variáveis públicas. Os dois perfis usam `workers.dev` e URLs de preview desabilitados, sem domínios personalizados nas referências consultadas. O único vínculo de entrada indicado em cada um vem do coordenador. Logs de invocação e traces estão inativos. Esta conferência cobre os metadados retornados. Não inclui nova auditoria exaustiva de tokens de administração, DNS de todas as zonas ou acesso humano. A gestão compartilhada da conta continua sendo um risco comum.

| Componente | Versão ativa verificada | Versão de leitura intermediária para retorno | Antes da Fase 1.7 |
| --- | --- | --- | --- |
| Coordenador | 0dae58bd-b433-46b8-b99c-81d72babb5e9 | 5756fe24-5796-4e7f-b2f8-1ed90c4f5166 | 4d1ad3cd-8ec5-4df2-878b-30f2eb82072d |
| Witness | 7471cf28-910f-4b6b-968a-b29791915bf1 | e8dfe68d-e910-44e8-9f78-925a345a082f | 3f003f31-c530-4c23-997a-69648959060b |
| Reconciler | 2ac97412-3848-4563-a90a-602256484198 | fe133da8-3dd9-4ff2-9dc6-04c7ec04d5e7 | 7cf0a1cf-7271-4760-ac44-4eb798838629 |

O coordenador usa `CYCLES` com o Durable Object SQLite `MarketCycle`, Service Bindings `WITNESS` e `RECONCILER`, cron `*/5 * * * *` e D1 `balanca-automation-testnet-db`. A marca `production` que o Cloudflare dá ao ambiente padrão de um serviço dedicado não altera a rede de destino. Os dois previews têm implantações separadas. Os registros de simulações autenticadas usam slots negativos, separados dos resultados do provedor público. A tabela de controle permanece com `stopped=1`, `emergency_stop=0` e `generation=1`. Não houve migração remota nem criação de banco. Os dois checkpoints históricos pertencem ao ciclo antigo.

`AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false`, `MAX_DAILY_WRITES=0`, `CHAIN_ID=99801`. Os artefatos em execução não contêm o transporte de assinatura e envio. Não há endpoint público de ativação ou de assinatura arbitrária. A versão operacional em [0ab3ebf3](https://github.com/julenosinger/BalancaProtocol/commit/0ab3ebf3a0c75a38a2bd2d1cf3a8cac0ba7c8220) foi executada somente em laboratório.

## Evidência e desempenho

A primeira sondagem privada, às 19h45 UTC, bloqueou na leitura de preço. O diagnóstico de leitura foi separado do bloqueio da execução para permitir o `eth_call` sem habilitar assinatura. As seis simulações seguintes completaram a coleta e a chamada do Witness. As seis ficaram bloqueadas para execução. O Reconciler validou a identidade e o estado. Não existia uma nova observação pendente que permitisse simular honestamente `reconcilePosition` na rede pública.

| Medição remota em ms, seis simulações | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Fluxo de leitura pelos Service Bindings | 2.389 | 3.527 | 3.527 |
| Witness, incluindo simulação | 1.908 | 3.108 | 3.108 |
| Reconciler, conferência sem assinatura | 353 | 475 | 475 |
| Idade da evidência mais antiga | 2.116 | 3.587 | 3.587 |

Os percentis usam a ordem estatística superior. A amostra é pequena. Foram 171 respostas HTTP bem-sucedidas em 171 chamadas medidas ao provedor autenticado, com 4.864 CU estimadas. O total não representa uma fatura nem inclui chamadas externas feitas fora desse medidor. Os tempos públicos de assinatura, transmissão, inclusão e reconciliação permanecem desconhecidos.

[Seis registros originais](automation/evidence/phase17-drills.json) · [Amostras da janela](automation/evidence/phase17-window.ndjson) · [Reprodução somente de leitura](automation/audit/replay17.cjs)

O RPC público independente confirmou os hashes exatos das seis chamadas, os blocos, os saldos dos signatários, o estado contratual e o nonce no momento da simulação. O sexto bloco ainda aguardava finalidade na primeira consulta. A segunda consulta exigiu o avanço do marcador. Cada chamada foi reproduzida com `eth_call` na altura original, sem reenvio. A validação histórica do hash de origem não permite reconstruir sozinha a resposta original da Hyperliquid Info. Não houve alteração de timestamps.

O monitor registrou 129 amostras de ponta e finalidade entre 2026-12-21T19:33:02.073Z e 2026-12-21T20:52:54.595Z. Nesse intervalo, a leitura do painel `/status` teve 65 respostas e `/multichain` teve 65. A disponibilidade HTTP do monitor é independente da saúde do RPC. O caminho público apresentou HTTP 429, JSON-RPC −32017 e expiração. O estado final do circuit breaker foi **CLOSED**. A HyperEVM Mainnet voltou a dar leituras úteis após rejeição e limitação. O acesso público à Elysium via Cloudflare continuou intermitente. Nenhum erro foi convertido em aprovação. Os limites de concorrência, cache por bloco, repetição com espera, orçamento e confirmação independente permanecem obrigatórios.

### Recuperação do caminho público

O D1 registrou 18 ciclos da rota pública independente entre a primeira triagem e o encerramento. Houve 9 simulações de `attestPosition` concluídas e 9 falhas. Em 7 ocasiões a rotina voltou de erro a simulação no ciclo imediatamente seguinte. Os contadores de tentativas registraram 6 respostas 429 e 47 respostas −32017, inclusive em leituras recuperadas. A duração das simulações concluídas ficou entre 21.066 e 28.386 ms. O tempo inclui obtenção do estado antes das evidências. A idade da evidência mais antiga no encerramento dessas simulações ficou entre 8.902 e 12.181 ms.

Essas medições são da rota pública no Worker. As seis medições da tabela anterior são da rota autenticada pelos bindings. O registro de uma simulação pública bem-sucedida só confirma os controles dessa rota. Durante o intervalo observado foram gravados também 5 ciclos dos bindings em slots negativos, todos bloqueados pelo preço. Há simulações anteriores ao começo da triagem. Os históricos e períodos foram mantidos separados.

O monitor autenticado reduziu a frequência após a coleta inicial para respeitar o orçamento de CU. Depois das leituras iniciais a próxima simulação pelos serviços privados é prevista após uma hora, sujeita a recuos por falha e ao orçamento diário. Para ativar, cada rota precisa de um sucesso de até 15 minutos. O último diagnóstico privado foi às 20h15 UTC e já estava bloqueado por preço. Uma eventual recuperação isolada do RPC público depois desse instante não bastaria para iniciar o par. Uma próxima janela deve coincidir com a produção de duas evidências válidas.

## Execução de uso único

O [controle administrativo](automation/controlled/authorize.cjs) está fora das rotas HTTP. A [política de ativação](automation/controlled/activation.cjs) verifica ambiente, digest, contrato, papéis, preço máximo do gas, teto individual, operação, geração, sequência e hash do bloco da rotação. A programação é vinculada ao digest da autorização. Há uma reserva única por signatário, nonce, dia UTC e papel na sequência. Cada política deriva a identidade e exige a autorização atual em cadeia. A transferência de uma capacidade de leitura RPC permite ao signatário usar o provedor sem receber sua chave. A lista de métodos e argumentos rejeita chamadas administrativas.

O caminho de assinatura requer preço consistente da Info e de L1Read, duas leituras da posição e margem, ausência de ordens, estoque e compromissos vazios, simulação sem valor, nonce sem disputa, saldo e limites. O Worker obtém leitura externa própria, confirma o bloco canônico, repete `eth_call` e verifica o remetente recuperado após assinar. O primeiro registro persistido reserva a operação. O segundo grava o hash antes de enviar os bytes. Depois de uma resposta perdida o [coordenador](automation/controlled/driver.cjs) consulta o recibo do hash existente. Uma reserva sem hash exige investigação manual. Nenhum dos casos permite um novo envio automático.

O Reconciler exige finalidade, evento e observação do Witness e uma fonte independente em bloco posterior. O estado final exige dois recibos, eventos correlacionados, sequência 3, revisão 9, epochs preservados, observação consumida, posição e margem zero e pausa mantida. A deficiência de margem continua bloqueando aumento de risco. Um atraso pode deixar apenas a primeira transação incluída, com custo de gas irrecuperável.

Para outra tentativa será necessária nova autorização delimitada após o retorno da coerência de preços e da saúde dos provedores. A autorização expirada não pode ser reutilizada.

1. Confirmar no [estado](https://balanca-automation-testnet.julenosinger.workers.dev/status) a pausa e o fechamento do circuit breaker. Exigir simulação recente sem bloqueio nas duas rotas do D1, assinadores compatíveis e nenhuma submissão incerta. Não repetir a rotação.
2. Revalidar o recibo, a conta, o inventário, os dois preços, a margem, os saldos e a defasagem. A revisão expira em até 300 s ou no prazo do proprietário, o que ocorrer primeiro. O código de avaliação recusa entrada com menos de 90 s de folga.
3. Somente para uma nova janela expressa, preparar os três módulos selados e a migração dedicada [pair.sql](automation/controlled/pair.sql) em lote atômico com parada mantida. A migração guarda a tabela de controle anterior. A rotina administrativa exige a correspondência entre o digest aprovado, os hashes da versão implantada e os metadados. O controle de acesso à conta Cloudflare ainda é a fronteira de autorização administrativa. As políticas de execução requerem o D1 dedicado para o controle de emergência e para as reservas. Os Workers privados em leitura não têm esse binding hoje.
4. Revalidar os módulos por leitura de volta, geração, namespaces, bindings, ausência de rotas, políticas e cron temporário de um minuto. Vincular um único digest à autorização por comparação atômica. O cron sinaliza o Durable Object. Os alarmes progridem por recibos. Nenhum mecanismo de ativação foi publicado nesta etapa.
5. Conferir os dois hashes, a finalidade e o estado. Parar e restaurar a versão de leitura. Uma autorização futura de renovação contínua é separada e depende do sucesso do primeiro par público.

## Inventário, hedge e capital

No bloco 37.520.449 as reservas físicas contabilizadas eram 0 WHYPE e 0 USDC, sem saldo comprometido. A posição externa observada era 0 HYPE, sem ordens abertas, com margem livre de 0 USD e mínimo de 10 USDC. Exposição bruta e líquida de zero. O alvo de 1 WHYPE produz um desvio de −1 HYPE em relação à meta, sem posição short. O contrato não concede crédito para a observação invalidada.

| Posição observada | Desejada | Proposta | Executável | Enviada | Preenchida | Residual frente à meta |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 0 | Sem decisão sob pausa | 0 | 0 | 0 | 0 | −1 HYPE |

A [análise de inventário](automation/audit/inventory.cjs) separa exposição observada de posição com crédito contratual. O [modelo de alocação](automation/allocation.cjs) separa a projeção com ordens abertas das execuções confirmadas. A análise de profundidade usa livro real, bid, ask, funding, marcação, oráculo e caminhada de referência de 0,01 HYPE, com unidades Q18. O cenário de preenchimento é uma simulação. Não houve swaps, ordens, bridge, recarga, depósito ou retirada.

## Mainnet e integrações

O perfil Mainnet exige identidades, conta dedicada, D1, namespace de Durable Objects e configuração de acesso separados. A validação de metadados rejeita reutilização de recursos entre ambientes. As seis redes foram observadas pelo provedor autenticado e conferidas separadamente nos RPCs públicos em alturas fixadas. A confirmação das seis âncoras históricas de rede e código não implica que seis provedores estejam disponíveis em tempo real.

| Família | Testnet | Mainnet |
| --- | ---: | ---: |
| Elysium | 99801 | 99901 |
| HyperEVM | 998 | 999 |
| Arc | 5042002 | 5042 |

Amostras de monitoramento por rede, deduplicadas pelo horário da sondagem. O denominador conta resultados distintos observados desde a atualização do monitor. A rota pública pode usar comparação com o provedor autenticado. Os contadores não representam consultas RPC individuais.

| Rede | Autenticadas com sucesso | Públicas ou comparadas com sucesso | Falhas registradas |
| --- | ---: | ---: | --- |
| testnet | 7/7 | 5/6 | RPC_THROTTLED × 1 |
| hyperevm-testnet | 6/6 | 13/15 | RPC_REJECTED × 2 |
| arc-testnet | 6/6 | 15/15 | Nenhuma |
| mainnet | 6/6 | 0/2 | RPC_THROTTLED × 2 |
| hyperevm-mainnet | 6/6 | 6/10 | RPC_REJECTED × 1, RPC_THROTTLED × 3 |
| arc-mainnet | 5/6 | 15/15 | STALE_BLOCK × 1 |

A [configuração Elysium](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) e os [endereços oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses.md) foram comparados aos getters, símbolos, decimais e bytecode em blocos finalizados. Na Elysium Mainnet foram verificados WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` com 18 casas e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` com seis casas. O Multicall3 teve seu hash conferido nas duas redes. ArbSys em `0x0000000000000000000000000000000000000064` retornou o número do bloco, o ID correto e versão 116 em ambas.

[Hyperliquid Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) e [L1Read da HyperEVM](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) são fontes externas distintas. Elas compartilham dependências do ecossistema HyperCore. A [descrição do EL1Read](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) remete a um início rápido que retornou a página geral da Elysium. A variante Markdown retornou 404. O [guia do ElysiumCoreWriter](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descreve entrega por atualização do ArbOS. Faltaram endereço confirmado, ABI operacional, fonte ou exemplo oficial reproduzível, versão da rede e resultado de uma chamada nativa. Não foi usado um endereço de outra rede nem se enviou uma ordem para testar a hipótese.

### Roteiro reproduzível da implantação Mainnet

1. Rodar `node automation/audit/assets.cjs`. Definir endereços Mainnet distintos para Treasury, Guardian, recuperação, Reporter, Verifier, conta dedicada, Reconciler, Witness e eventual Operator. O último continua revogado ao final da configuração. Nenhum endereço Testnet pode ser copiado.
2. Usar o formato e as unidades de [readiness.cjs](automation/readiness.cjs). Informar `chain` 99901 e `nonce` em string decimal para a Treasury. Rever `target`, `maxSize`, `minInventory`, `maxInventory`, `maxGrossExposure`, `maxSkew`, `dailyVolumeLimit`, `maxPosition`, `maxResidual`, `minMargin` e `dailyLimit` em unidades brutas. Não assumir valores financeiros a partir de um ensaio.
3. Executar `node automation/readiness.cjs mainnet roles.json`. Confirmar o saldo de gas, nonce disponível, ausência de código nos destinos previstos e predição CREATE nos nonces n e n+1. Sem Treasury e nonce Mainnet designados não há dois endereços públicos válidos a apresentar.
4. Ensaiar em uma Anvil vazia com chain ID 99901 na porta 18677, usando `node automation/test/readiness-local.cjs mainnet`. As contas e os tokens desse ensaio são descartáveis. A ordem é BalancaAMM, HedgeMandate, setGuardians, setLimits, setRisk, bindMandate, rotateObserver e configure com Operator zero. A rotação mencionada aqui é inicialização futura de uma implantação nova na Mainnet.
5. O ensaio consumiu **8.059.817** gas, com estimativa acumulada de **8.060.615**. O preço observado de 500.150.000 wei por unidade produz cenário indicativo de **0,00403151659225 HYPE** pela estimativa. O custo real é desconhecido. Endereços, dados, nonce e condições de inclusão alteram esse custo.
6. Com autorização específica de implantação, verificar cada nonce e cada recibo antes de passar à próxima operação. Parar em resposta perdida. Reconstituir os endereços e reconciliar as operações existentes antes de continuar. Não repetir CREATE por falta de resposta.
7. Exigir manifesto com artefato fixado, bytecode, construtores, eventos e blocos. Rodar `node automation/readiness.cjs mainnet roles.json manifest.json` e confirmar perfil finalizado, pausa, limites, vínculos, contas, epochs e Operator revogado. Só esse perfil validado pode alimentar uma versão operacional da Mainnet. Não há implantação própria V4 Mainnet verificada, signatários Mainnet configurados ou orçamento Mainnet autorizado.

## Testes e preservação

| Verificação | Início | Entrega |
| --- | ---: | ---: |
| Testes Node do aplicativo | 254 | 254 |
| Testes Node da automação | 187 | 217 |
| Total Node | 441 | 471 |
| Suítes de navegador | 9/10 | 10/10 |
| Comparações de imagem e geometria | 128 idênticas | 128 idênticas |

A falha inicial de `position.browser.py` identificou uma premissa obsoleta do teste. Ele tentava usar o Guardian depois de a função Witness já ter sido transferida. A aplicação exigiu a carteira correta. Foi alterado apenas o teste, que cobre também a recusa do antigo Witness sem envio. O ensaio adicional de trading no Chromium com Anvil, a revisão manual, o teste de recibos de duas carteiras e os dois builds de leitura em workerd passaram.

A referência visual foi `c93fac8f428b2539e6a7e2fc7c410a5156b3c2be`. Foram comparadas capturas a 1920 × 1080, 1440 × 900, 768 × 1024 e 390 × 844 em Dark e Light. O painel isolado passou também em System nas quatro resoluções. Os PNGs e as geometrias conferem. Os cenários visuais usam entradas controladas e não servem como prova de execução pública. Os dois previews retornaram o mesmo HTML que o aplicativo local. Nenhum componente visual do aplicativo, CSS global, fluxo manual ou Solidity foi alterado. No monitor isolado foram ajustados os textos de estado dos papéis.

O arquivo entregue em separado `Balanca-1.7-Comparacao-Visual.zip` contém 128 pares de imagens, o índice local e os dados de geometria. SHA-256 `add0259b035b4c328ccbbc50ba728860c5343ad714531387587f264301f97a6d`. Para conferir, extrair o ZIP e abrir `index.html`.

**Laboratório.** Houve seis pares acelerados em 1.500 s de tempo de cadeia, testes de expiração e de recuperação após reinício e cinco pares adicionais em 1.063 segundos de relógio real. No ensaio integrado, workerd, D1 e Durable Objects usaram módulos distintos, assinaturas reais de carteiras locais descartáveis, perda deliberada da resposta do Witness, recuperação por hash e exatamente uma transmissão por papel. O par local finalizou em 143.392 ms com sequência 3. O ambiente de bolsa e a finalização do laboratório são controlados. A rede pública não tem a mesma latência. Uma sessão inicial foi interrompida por reinício local. Em outras duas tentativas o processo Anvil terminou antes da última confirmação. O ensaio emitia lotes de 66 blocos em cada consulta. A correção limita cada lote adicional a um novo recibo incluído e exige que o marcador de finalidade alcance a altura do recibo, com verificação posterior pelos Workers. Os ensaios foram repetidos até a conclusão.

Reprodução em checkout com as dependências do repositório, Node 24, Anvil, workerd, Chromium, Playwright e as fixtures da versão aprovada. Usar nova instância Anvil descartável para cada ensaio local.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node automation/build.cjs ../monitor17 --post-rotation-readonly
node automation/test/runtime.cjs ../monitor17
node automation/audit/receipt17.cjs
node automation/audit/post-state.cjs
node automation/audit/depth.cjs
node automation/audit/inventory.cjs
node automation/audit/gate-report.cjs
node automation/audit/replay17.cjs
python automation/test/visual.py ../screens17 ../reference
```

O verificador de histórico depende de RPC com acesso ao estado antigo. Para o teste integrado local, preparar `../multicall.json` contendo o campo `code` retornado por `eth_getCode` para Multicall3. O teste recusa código com hash diferente. Com Anvil local na porta 18676 e chain ID 99901, executar `node automation/test/automatic.cjs --workers --mainnet-lab ../multicall.json`. Em uma Anvil nova na mesma porta com ID 99801 usar `node automation/test/automatic.cjs --realtime`. Os testes locais não exigem credenciais do proprietário.

## Parada e retorno

1. Interromper novas submissões pelo controle de emergência do D1 dedicado. O comando administrativo de contenção é `UPDATE controls SET stopped=1, emergency_stop=1 WHERE market='0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067'`. Confirmar a linha. Este relatório não executou o comando.
2. Consultar as reservas, hashes, nonces e recibos antes de trocar qualquer versão. A parada não cancela transações já transmitidas. Não excluir tentativas nem códigos de recuperação.
3. No histórico de versões dos três serviços de automação, restaurar um conjunto compatível de leitura. Para retorno desta entrega há versões intermediárias pós-rotação na tabela. As versões anteriores à fase esperam papéis antigos. Não usá-las para autorizar operações.
4. Conservar o D1, o namespace do Durable Object, os bindings, os Secrets e os checkpoints. Conferir o hash dos módulos, cron, controles, papéis e o estado público. Não há rollback da rotação, da interface nem de contratos nesta entrega.

Para o código-fonte, reverter somente os commits da branch de desenvolvimento em ordem inversa após revisão. A `main` e a produção original foram preservadas.
