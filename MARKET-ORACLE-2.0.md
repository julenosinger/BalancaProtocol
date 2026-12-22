# Balança Protocol • Market Oracle Engine 2.0

**Integração publicada no preview. Swap público bloqueado pelo V4.** Em 21 de dezembro de 2026, horário de Brasília, nenhuma assinatura ou transação pública foi feita por esta entrega. Os horários ISO e os tempos brutos em [phase20.json](automation/evidence/phase20.json) estão em UTC. A leitura em produção financeira, a autorização e uma execução confirmada são etapas diferentes.

[Overview](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/overview) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/trading) · [Activity](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/activity) · [Monitor](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) · [Estado](https://balanca-automation-testnet.julenosinger.workers.dev/status)

| Entrega | Estado | Evidência |
|---|---|---|
| Recibos da Treasury e reservas | Verificados na Elysium 99801 | Seis recibos canônicos abaixo da cabeça finalizada e nova leitura do ledger |
| Cotações nas duas direções | Consultadas em dois provedores, ambas revertidas | Bloco 37.557.788 reproduzido após finalidade e quatro consultas Alchemy em blocos posteriores |
| Overview e Trading | Publicados e testados no navegador | Carteira preenchida, erro com bloco, confirmação separada e recuperação por hash |
| Sinais de mercado | Publicados para leitura e preparação | Info e L1Read em duas redes, com rejeição da amostra Testnet e preparação histórica na Mainnet |
| Reporter e Verifier | Papéis verificados na rede, execução isolada testada localmente | Sem serviços públicos para assinatura. Ambos com saldo de gas igual a zero no bloco 37.563.119 |
| Reconciliação de mercado aberto | Monitor e simulação publicados | Perfil `open-v4`, sequência 2, revisão 10, sem concessão para escrever |
| Swap assinado | Confirmado apenas em Anvil | Dois sentidos, duas aprovações e dois swaps pelo navegador em cada configuração |
| Mainnet | Tokens, classes de serviço e assistente preparados | Sem deployment próprio confirmado ou parâmetros de propriedade aprovados |

## Por que a venda de 0,0005 WHYPE falhou

A tela calculava uma indicação sobre o livro da Hyperliquid. Os 5 USDC disponíveis por si só não produzem uma cotação V4. A chamada relevante é `eth_call` para `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8`, função `quote(bool,uint128)`, seletor `0x7ef7dc04`. O tamanho é sempre expresso em WHYPE. Na venda ele é a entrada. Na compra ele é a saída desejada.

| Sentido | Parâmetros | Exposição projetada antes de ordens | Resultado observado |
|---|---|---|---|
| WHYPE → USDC | `false, 500000000000000` | 0,004 → 0,0045 HYPE | `Error("stale")` |
| USDC → WHYPE | `true, 500000000000000` | 0,004 → 0,0035 HYPE | `Error("stale")` |

No [bloco 37.557.788](https://testnet.elysium.kinetiq.xyz/block/37557788), hash `0x00914193e33a5c8c66f0f7d1641a4b916e075e6abd9f683a56f3fcbfc0a68372`, o mercado estava aberto. Todos os campos de `market()`, incluindo o timestamp, eram zero. `referencePrice`, `referenceTime` e `consumed` também eram zero. O primeiro require de [quote](vault/BalancaAMM.sol) exige os dois timestamps positivos e cada um com no máximo 30 s. Por isso o contrato reverte antes de verificar divergência, profundidade ou margem. O RPC devolveu código 3 com seletor `0x08c379a0` e string `stale`. O código sozinho é inconclusivo. O serviço de trace respondeu HTTP 401. Não usamos um trace presumido.

[replay20.cjs](automation/audit/replay20.cjs) faz somente leituras. Execute na raiz após instalar as dependências do projeto.

```sh
node automation/audit/replay20.cjs 37557788
node automation/audit/replay20.cjs latest
```

O primeiro comando retornou novamente `finalized=true` e os dois erros. O segundo pode mudar com o estado. O JSON contém as duas calldatas, os bytes, os parâmetros e os blocos em `reproduction` e `finalizedReplay`. A tentativa original do proprietário foi uma leitura, sem recibo nem bloco registrado na mensagem. O diagnóstico é uma reprodução verificável da mesma operação. O histórico não permite atribuir o bloco do ensaio àquele clique.

As consultas `/api/market?network=testnet&buy=0&size=500000000000000` e `buy=1` usaram o binding LIVE e o RPC autenticado. Os blocos 37.563.075 e 37.563.119 deram a mesma reversão. [revert.cjs](market/revert.cjs) classifica Error, Panic, erros ABI conhecidos, dados não decodificados, parâmetros, timeout, transporte, limite RPC e estado expirado. Mensagens arbitrárias do provedor não são usadas como diagnóstico de contrato.

## Recibos públicos do proprietário

Rede 99801, Treasury `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`. Conferimos hash da transação, status 1, origem, destino, entrada, valor, associação dos logs, bloco canônico e altura finalizada 37.556.820. Os argumentos, custos em gas, assinaturas de eventos e hashes completos estão em `ownerOperations`. O wrap chamou `deposit()` do token.

| Operação | Bloco | Gas | Eventos |
|---|---:|---:|---|
| [Rotação do Witness](https://testnet.elysium.kinetiq.xyz/tx/0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356) | 37511787 | 99877 | PositionInvalidated, Mandate |
| [Wrap de 0,005 HYPE](https://testnet.elysium.kinetiq.xyz/tx/0xc9695f31b4d0e922add4ddd06b06447e87bc98580add996477cf4f00f583352f) | 37551050 | 57691 | Transfer |
| [Resume](https://testnet.elysium.kinetiq.xyz/tx/0x6d19b76e07ddada16cd3f9414c312fe8734f730f28e90e1fec93879c8de3b8a9) | 37551422 | 32040 | Unpaused |
| [Aprovação de 0,004 WHYPE](https://testnet.elysium.kinetiq.xyz/tx/0xaea2f2883240873799bd998eb5695caaa38560e76bc3ea9218b985c1a7a6c3f7) | 37551685 | 53478 | Approval |
| [Depósito de 0,004 WHYPE](https://testnet.elysium.kinetiq.xyz/tx/0x141ed9774c876428573fbd2ca6170ac3f0907047335d5142e56bcf855a2c1f16) | 37551978 | 118708 | Approval, Transfer, Capital |
| [Depósito de 5 USDC](https://testnet.elysium.kinetiq.xyz/tx/0x42c44d8d5ac1a702da512f15ae13adb7f761b9dfb0bd6c94a06df910a1eb23ce) | 37553817 | 119007 | Approval, Transfer, Capital |

A leitura independente do manifesto e do ledger no bloco 37.562.488 conferiu o AMM e o HedgeMandate `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC`. Os tokens `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234` e `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` tinham, respectivamente, 0,004 WHYPE e 5 USDC contabilizados, disponíveis e efetivamente custodiados. Comprometido, reservado para hedge e taxas acumuladas estavam zerados. A Treasury tinha 0,001 WHYPE e 15 USDC, com allowances iguais a zero. Taxa da pool de 10 bps e máximo de 0,1 WHYPE por swap.

| Papel | Identidade no perfil validado |
|---|---|
| Guardian | `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12` |
| Witness | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` |
| Reconciler | `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` |
| Reporter | `0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8` |
| Verifier | `0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33` |
| Conta dedicada | `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` |
| Operator | Revogado, endereço zero |

## Formação do preço e divergência

[oracle.cjs](market/oracle.cjs) confere o ambiente, o índice HYPE, o ativo, a precisão, o bloco externo e a atualidade das fontes. A [documentação do oráculo](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/oracle) distingue o preço spot publicado pelos validadores do mark usado na avaliação das posições. A [interface de leitura](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) usa a escala de perp `10^(6-szDecimals)`. Com `szDecimals=2`, os valores brutos de L1Read têm quatro casas. A camada comum normaliza para 18 casas, divide exatamente por 10¹² para preços contratuais e recusa perda de precisão. Não escala o tamanho em WHYPE como USDC.

| Amostra | Índice | Mark Info / L1Read | Oracle Info / L1Read | Resultado |
|---|---:|---|---|---|
| Testnet 998, consulta 37.563.075 | 135 | 70,510 / 70,510 | 110 / 110 | 35,90% e série de candles incompleta |
| Testnet 998, consulta 37.563.119 | 135 | 70,649 / 70,684 | 110 / 110 | 35,78% com seis candles completos |
| Mainnet 999 | 159 | 64,656 / 64,656 | 64,6745 / 64,6745 | 3 bps arredondados para cima, proposta preparada |

A diferença já estava nos dados de origem. Os dois caminhos de leitura compartilham a infraestrutura econômica do HyperCore. Concordância de leitura não prova independência econômica. Não há evidência suficiente para afirmar por que o oráculo de teste se manteve em 110 ou que esteja definitivamente congelado. Também não há uma fonte substituta validada que permita ignorar a divergência mark/oracle exigida pelo V4. Cada rede usa seus próprios preços. O limite permanece em 100 bps.

A amostra de teste com livro completo produziu preços 110000000 e 70649000 em micro-USDC, profundidade conservadora 0,2 WHYPE e spread de 870 bps. A publicação foi bloqueada. Na outra rede os valores foram 64674500 e 64656000, profundidade 257,89 WHYPE, spread 1 bp, slippage 4 bps, funding 1 bp e volatilidade 9 bps. A preparação de calldata nesse ambiente não pressupõe contrato implantado. **Todas as amostras arquivadas expiraram.**

O motor valida livro ordenado, profundidade bilateral até 1% do topo, pior slippage dos dois lados, funding com sinal e RMS de seis fechamentos de um minuto. Uma lacuna bloqueia a preparação. `observe` substitui a amostra e zera a profundidade consumida. `attest` altera só a referência. Cada chamada incrementa a revisão. Uma nova cotação reavalia tamanho, profundidade restante e revisão.

## Risco e primeiro swap

A leitura Info/L1Read da conta dedicada indicou posição zero, margem livre zero e nenhuma ordem aberta. O contrato ainda não tinha posição ou margem atuais. Com 0,004 WHYPE e alvo de 1, a diferença de inventário é −0,996. A exposição observada é positiva, 0,004 HYPE. O ledger mantém o campo de posição contratual sem confirmação até uma reconciliação válida.

[open20.cjs](automation/open20.cjs) separa o perfil aberto do antigo exercício pausado. Confere mercado, ledger, conta, posição, margem, ordens, epoch, sequência, revisão e sinais independentes. O monitor autenticado simulou `attestPosition` com 214.555 unidades de gas em 3.206 ms, idade máxima de 2.160 ms, snapshot 37.561.761 e simulação 37.561.765. Não houve assinatura. O controle antigo ainda exige pausa e nenhuma autorização anterior foi reaproveitada. O alerta `MARKET_NOT_PAUSED` foi resolvido para a leitura aberta. O RPC público secundário voltou a sinalizar `RPC_THROTTLED` às 23h05 de Brasília e manteve seu circuit breaker aberto. A via autenticada continuou fornecendo snapshots e cotações.

Depois da barreira de preço, [checkSwap](vault/HedgeMandate.sol) exige margem recente e alinhamento da posição. Com déficit de margem abaixo de 10 USDC, aceita apenas redução do residual sem inverter o sinal, verificando também a posição projetada se houver uma ordem. No ensaio isolado com as mesmas reservas, preços válidos e posição reconciliada em zero, vender WHYPE ao protocolo reverteu com `residual exposure`. A compra de 0,0005 WHYPE reduziu o risco e cotou 30.355 micro-USDC usando preço de laboratório. Esse valor não constitui oferta pública.

**Nenhuma aprovação é necessária agora.** Quando o ambiente apresentar um par de preços válido, saldo de gas nos papéis operacionais e posição reconciliada, a primeira direção a reavaliar é USDC → WHYPE.

1. Abrir [Trading](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/trading) ou [Overview](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/overview) em Elysium Testnet 99801. Conectar a carteira do trader. O endereço conectado prevalece sobre o campo manual.
2. Selecionar a direção e informar `0.0005` em WHYPE. Usar **Get contract quote** ou **Review swap**. Uma indicação por profundidade de livro não é autorização para executar.
3. Conferir revisão, validade, saldo, entrada, mínimo recebido, taxa, impacto, slippage exato e gas. Se necessário revisar a aprovação do valor exato ao AMM em uma transação separada. Confirmar a inclusão e obter cotação nova.
4. Só depois da nova simulação bem-sucedida, abrir **Review swap in wallet**. Conferir conta, chain ID, endereço, nonce da carteira e do contrato, limites e prazo no modal. A carteira decide se assina.
5. Conferir em Activity o hash, bloco, evento Swap, direção, valores, taxas, revisão e reservas. A inclusão pode preceder a finalidade. Se a resposta se perder, recuperar o hash e verificar o estado antes de qualquer nova intenção. Não reenviar por timeout.

## Operação dos signatários e orçamento

O endpoint do preview recebe apenas rede, direção e quantidade. É uma leitura, sem método de envio, calldata arbitrária ou chave. O Service Binding chega a [prepareMarket](automation/runtime.mjs), com exclusão por Durable Object, deduplicação e controle de custo por ambiente. A reserva por consulta é 1.200 CU sobre teto específico de 24.000 CU/dia. O fechamento contabiliza o consumo estimado pelo medidor. Há intervalo mínimo de 10 s, bloqueio durante a coleta e cache apenas para candles fechados da mesma janela. O painel recorre à consulta pública direta quando necessário. Uma resposta de leitura nunca substitui a simulação da carteira.

A preparação Testnet mediu 2.634 a 3.898 ms no Worker, nove HTTP e 402 CU estimadas por consulta. As duas preparações sem contrato na Mainnet levaram 1.117 e 1.250 ms no Worker e não precisaram de CU contratuais. São amostras pequenas. Estes tempos não incluem a carteira, a transmissão nem a finalidade. A janela de 30 s começa no dado de origem. A aplicação exige coleta de até 15 s, usa o prazo mais restritivo na revisão e descarta evidência expirada. O cancelamento por edição, rede ou carteira impede o uso da revisão anterior.

O acionamento sob demanda permite buscar contexto, candles, livro e estado contratual sem publicar observações que ninguém usará. Streams e WebSockets podem reduzir a espera pelo próximo livro, mas não atualizam o contrato. O cron de 5 min e os alarmes existentes são de monitoramento. Não geram transações de manutenção. O protótipo de uma atualização delimitada é separado da coleta pública.

- **Fluxo manual**. Os controles existentes em Trading preparam uma amostra nova. `Review independent attestation` exige a identidade Verifier e restringe a chamada a `attest`. `Review market observation` exige Reporter para `observe`. Cada ação renova as fontes e passa pelo modal e pela carteira. Com os bloqueios atuais não há par recomendado para assinatura.
- **Fluxo privado preparado**. [build-oracle.cjs](automation/controlled/build-oracle.cjs) gera pacotes `balanca-oracle-{ambiente}`, `balanca-verifier-{ambiente}` e `balanca-reporter-{ambiente}`. Nenhum dos três foi instalado em conta pública. HTTP responde 404. O coordenador usa apenas bindings privados. As únicas capacidades são `advance()` e `update()` sem argumentos. O inventário Cloudflare consultado não tinha esses Workers nem os bindings de chaves correspondentes. Os papéis de preço são distintos de Witness, Reconciler, Treasury e Guardian. Nenhum Secret foi solicitado ou substituído.
- **Política por serviço**. Para uma futura autorização, o papel, endereço, nonce, rede, mercado, contrato, epoch, revisão, geração, tamanho, início, fim, preço máximo de gas, limite e orçamento devem coincidir com a concessão instalada e o estado lido. O hash da concessão vincula os parâmetros. A confiança vem do provisionamento administrativo restrito, não do hash por si só. Cada serviço deriva seu endereço, refaz as leituras, simula, confere bloco e revisão e limita o gas a 500.000 por ação ou ao teto inferior aprovado. Não há chave de operação no coordenador.
- **Ordem e recuperação**. O Verifier vai primeiro. Somente uma inclusão canônica verificada da referência permite pedir ao Reporter a amostra na revisão seguinte. O contrato não emite evento em `attest`, por isso conferimos os getters. Para `observe` conferimos também `Observation`. [oracle20.sql](automation/controlled/oracle20.sql) restringe papel, nonce, tentativa em aberto e um envio por identidade por dia. Hash e digest são persistidos antes do envio. Resposta perdida, reversão ou reorg exigem recuperação. A mesma tentativa não é retransmitida. A tentativa pendente pode precisar de intervenção se nunca tiver saído do Worker. Emergency Stop bloqueia novos envios. Não desfaz uma transmissão já realizada.
- **Condição de liberação**. Os pacotes nascem desativados e sem concessão. Faltam autorização explícita, revisão de isolamento e permissões do D1 operacional, serviços privados com identidades confirmadas, gas e teste de ponta a ponta no ambiente autorizado. A administração comum e o acesso ao banco ainda são riscos compartilhados. A versão atual do coordenador de leitura nunca ativa esses pacotes. Não conceder acesso de escrita apenas para visualizar o painel.

Os recibos do par no Anvil utilizaram 75.829 e 85.104 unidades de gas, total de 160.933. A perda simulada da resposta do Verifier foi recuperada por hash, sem retransmissão. O tempo de cada etapa local ficou entre 45 e 60 ms na execução arquivada. Estes números não garantem inclusão pública em 30 s.

## Histórico e limites dos dados

Os depósitos já estavam em `protocol_events`. O gráfico exigia NAV de uma observação contratual válida, ausente com o mercado sem preços. [marks20.cjs](automation/marks20.cjs) passa a enfileirar avaliações indicativas no Durable Object com a hora real da coleta. A associação aceita distância máxima de 15 s do bloco. Uma cabeça finalizada posterior e o hash revalidado liberam o ponto para o cron do preview. O D1 preserva a linha existente. A fila mantém no máximo 144 candidatos em 24 h e os 12 últimos pontos promovidos para recuperação. Eventos usam o índice de log e os hashes de transação e bloco, com a verificação canônica e os cursores existentes.

A API e o D1 confirmaram duas linhas após a implementação.

| Bloco | Mark informativo | Valor da pool |
|---|---:|---:|
| 37.559.635 | 66,757 USD | 5,267028 USDC |
| 37.561.756 | 70,513 USD | 5,282052 USDC |

Os períodos 1h, 6h e 24h usam pontos dentro de cada intervalo e uma leitura atual compatível quando disponível. Não foi aplicado um preço posterior aos depósitos antigos. Não há série retroativa de 24 h de preços novos. Capital e mudança de marcação alteram o valor da pool. P&L realizado continua limitado aos fills de hedge observados antes de taxas e funding. Nenhum evento Swap público foi acrescentado. MAX permaneceu em uma linha nas oito combinações de tema e largura.

## Finalidade, precompiles e experimento isolado

A [documentação Elysium sobre blocos](https://elysium.kinetiq.xyz/docs/blocks-fees-and-ordering.md) descreve inclusão em blocos do sequenciador e publicação de lotes na HyperEVM. O avanço de `finalized` é distinto da inclusão. A diferença de timestamps foi de 420 s na verificação inicial da Testnet e de 2.429 s na amostra de Mainnet do assistente. A segunda amostra excede a cadência nominal indicada. Ela não estabelece uma garantia de rede. Uma estratégia que exija a finalidade de cada pré-requisito antes do próximo envio pode perder tanto a janela de 30 s quanto a de 300 s. Nenhuma janela foi estendida. Aceitar uma inclusão para encadear operações tem risco de reorganização e exige autorização específica.

[Contratos oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses.md) identificam ArbSys em `0x0000000000000000000000000000000000000064`. [Dados HyperCore](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) descrevem EL1Read. A referência apontada para o guia não forneceu um endereço e ABI reproduzíveis nesta consulta. A página de [ordens via Elysium](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) condiciona o writer à atualização de ArbOS. Não obtivemos uma chamada nativa canônica comprovando EL1Read ou ElysiumCoreWriter. O caminho atestado aqui usa HyperEVM externa. Não há ordem HyperCore nesta fase.

O laboratório [AtomicMarket.sol](automation/lab/AtomicMarket.sol) complementa [AtomicObservation.sol](automation/lab/AtomicObservation.sol). Valida duas assinaturas EIP-712, origens segregadas, domínio por chain ID e contrato, nonce monotônico, vínculo ao AMM, mandato, identidades, revisão, role epoch e menor prazo de origem. Os testes locais cobrem replay, assinatura incorreta, expiração, validade do escopo e revisão V4 preservada. O custo observado foi de 132.038 gas para o registro isolado. Esse registro não executa swap nem altera a profundidade do AMM. A comparação com 160.933 gas de duas chamadas V4 é indicativa, pois os efeitos são diferentes.

Uma evolução requer verificação independente das fontes, auditoria do consumidor de preços e da contabilidade de profundidade, comparação paralela sem capital, autorização de um novo deployment, migração manual com mercado pausado e reconciliação antes de reabrir. Até lá, o V4 permanece o custodiante. A inclusão atômica reduz a distância entre assinaturas, sem resolver divergência de fontes ou garantir finalidade mais rápida.

## Mainnet 99901

O [assistente](automation/audit/wallet20.cjs) usa [launch19.cjs](automation/audit/launch19.cjs) e produz uma única operação sem assinatura para revisão externa por vez. A leitura de 23h04 em Brasília confirmou o bytecode, símbolo, decimais e a implementação do wrapper. WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` tem 18 decimais e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` tem seis. O bloco finalizado foi 29.122.941. O ensaio local estimou 8.069.826 gas e consumiu 8.069.028. A 500.150.000 wei por gas, a projeção simples é 0,0040361234739 HYPE. Esse cenário não inclui os custos operacionais futuros e pode mudar com endereços, calldata, tarifas e condições da rede.

1. Antes de qualquer implantação, revisar `roles.json` fora do repositório. Preencher `chain` numérico 99901, os endereços públicos distintos de `treasury guardian recoveryAdmin reporter verifier account reconciler witness operator`, e strings inteiras `nonce target maxSize minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit maxPosition maxResidual minMargin dailyLimit` nas unidades do contrato. Os endereços Testnet são rejeitados. O Operator inicia revogado. O mercado inicia pausado.
2. Em um Anvil novo, local, na porta 18677, chain ID 99901, executar o ensaio abaixo. A ferramenta confere a rede local. `plan` verifica nonce, saldo, colisões e ativos em modo de leitura. Conferir previsões CREATE da Treasury nos nonces N e N+1. Ainda não há identidades e nonce aprovados para publicar previsões definitivas.
3. Após aprovação do plano, registrar em `review.json` o campo `approvedPlan` igual ao `planHash` do ensaio aprovado, `hashes` como lista vazia e `uncertain` como false. Executar `wallet20` para revisar a operação sem assinatura, inclusive destino ou criação, dados, valor zero, gas e nonce. Não há envio automático. A carteira externa da Treasury Mainnet deve permitir criação e chamadas com os dados revisados.
4. Somente com autorização financeira separada, confirmar cada operação individualmente. Acrescentar o hash à lista e rodar o assistente outra vez. Em resposta incerta, registrar `uncertain=true`, recuperar o recibo pela carteira e não avançar até resolver. O assistente confere transação completa, finalidade, endereço e runtime antes do passo seguinte.
5. A ordem é BalancaAMM, HedgeMandate, setGuardians, setLimits, setRisk, bindMandate, rotateObserver e configure. A rotação nessa lista é exclusiva de um futuro deployment novo. Não repetir na Testnet. Após oito confirmações o assistente gera o manifesto verificado e as variáveis. Validar os papéis, limites e o perfil final antes de vincular serviços.
6. Separar `balanca-automation-mainnet-db`, namespace de MarketCycle, coordenador e serviços privados Mainnet. Usar apenas o perfil validado dessa implantação. Nenhum recurso Mainnet com capacidade financeira foi criado. Falta aprovação dos parâmetros, das identidades e da própria implantação.

```sh
node automation/audit/launch19.cjs mainnet inspect
node automation/test/readiness-local.cjs mainnet roles.json > lab.json
node automation/audit/launch19.cjs mainnet plan roles.json lab.json
node automation/audit/wallet20.cjs mainnet roles.json lab.json review.json
```

## Validação reproduzível

| Verificação | Base 1.9 | Entrega 2.0 |
|---|---:|---:|
| Node do aplicativo | 254 | 254 |
| Node de automação | 272 | 303 |
| Total Node | 526 | 557 |
| Falhas, cancelamentos ou testes ignorados no conjunto Node final | 0 | 0 |
| Suítes de navegador existentes | 10 | 10 |
| Comparações de pixels e geometria | 128 | 120 idênticas e 8 alterações autorizadas de Trading |
| Segunda captura do mesmo build | — | 128 idênticas |

A comparação com o commit de origem usou dark e light em 1920×1080, 1440×900, 768×1024 e 390×844. Não houve diferença fora do fluxo de Trading na matriz determinística. [compare20.py](automation/test/compare20.py) mede a imagem inteira e a geometria. As capturas do [preview real](automation/test/market-preview20.py) verificaram a linha MAX, as reservas e os dois caminhos de cotação nos blocos 37.563.519 e 37.563.566. O adaptador de carteira desse ensaio informa apenas endereço público e rede, recusando assinaturas. Não constitui prova de posse da chave. A troca para Mainnet limpou o resultado anterior.

Os ensaios intermediários expuseram expiração durante a segunda cotação, uma corrida durante atualização do histórico, ausência do bloco no caminho RPC alternativo e restauração do relógio e da mineração após um snapshot do Anvil. Corrigimos as condições e repetimos os ensaios mantendo as janelas contratuais. O teste do navegador local renova o par de observações com novas transações entre revisões, sem adulterar timestamps. No ensaio de swaps com execução nos dois sentidos, posição e margem eram suficientes. O ensaio de déficit foi realizado separadamente.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node vault/verify.cjs
node worker/local-check.cjs
node automation/test/oracle-runtime20.cjs /tmp/balanca-oracle-test
```

Para as suítes visuais, usar Chromium no caminho CHROME, Playwright, os dados de replay controlados do projeto em BALANCA_MANIFEST e RPC_CAPTURE e uma árvore da base separada para gerar as referências. Miniflare e Playwright Node devem estar disponíveis para os testes de runtime. Usar Anvil novo em 127.0.0.1 porta 18677 para cada chain ID. O laboratório usa contas descartáveis e tokens de teste locais. A opção WRAP_LAB_DIR utiliza os artefatos de runtime verificados do ensaio de wrap.

```sh
for suite in *.browser.py; do python "$suite" || exit 1; done
python automation/test/visual.py /tmp/balanca-new
python automation/test/compare20.py /tmp/balanca-base /tmp/balanca-new /tmp/compare.json
python automation/test/visual.py /tmp/balanca-repeat /tmp/balanca-new
python automation/test/market-preview20.py /tmp/balanca-remote
LIQUIDITY_LAB=1 ORACLE_LAB=1 ATOMIC_LAB=1 SWAP_BROWSER=1 node automation/test/readiness-local.cjs testnet
```

Repetir o último comando com `mainnet` em um Anvil reiniciado com 99901. As confirmações, hashes, gas e falhas induzidas de laboratório ficam em `localOnly`. A bateria adicional Miniflare verificou os três serviços isolados em cada perfil com HTTP 404, métodos sem concessão bloqueados, payload arbitrário rejeitado e zero requisições externas. A execução pública do par de preços e a validade de ponta a ponta de um swap público ainda não foram testadas.

## Publicação e rollback

Branch [feature/autonomous-protocol-engine](https://github.com/julenosinger/BalancaProtocol/tree/feature/autonomous-protocol-engine). [Implementação do motor](https://github.com/julenosinger/BalancaProtocol/commit/2031937421dbb69310606a0b1b9900815b1eeb9c) e [integração com carteira, histórico e aplicação](https://github.com/julenosinger/BalancaProtocol/commit/7d55db9255f83f70ef57121e8c65806f2b28a4b7). [Diff de implementação a partir de 1.9](https://github.com/julenosinger/BalancaProtocol/compare/7fa6c39dcb87ae4ac835f93cc38ade565bdaf036...7d55db9255f83f70ef57121e8c65806f2b28a4b7). A main, o aplicativo original e os contratos Solidity V4 foram preservados.

| Worker | Versão anterior | Versão publicada |
|---|---|---|
| balanca-automation-preview | `d2ed7b60-5cd6-432f-aa9c-88075215db1f` | `c005ea3b-2121-408f-85bd-41cdc42ca81a` |
| balanca-automation-testnet | `0c22dac9-6aec-4ce7-a6e3-93d37eb9e126` | `4b98d189-e87c-4111-8779-177b3cb0fd16` |

Cada artefato recebeu 100% do tráfego do respectivo preview. SHA-256 conferido por leitura do módulo remoto contra o build local.

- Aplicação `725bdb3f3c79c9fbbde9f3610b3c794c2ec04c35798ed908b4c6d2589fa7198d`.
- Coordenador `9b94353e63cc277d92d2bc1989e955b31cae26ee7a946a42d91f9da32aebc675`.
- Arquivo servido `vault/forge-reader.js` com SHA-256 `2e948392519795bf45a3189cad805c848362375844b3dad72b2370d51ce7952c`.

O preview usa o D1 de histórico existente e o binding LIVE. O coordenador manteve o D1 de automação separado, CYCLES, WITNESS, RECONCILER e as duas credenciais Alchemy apenas no backend. No preview o cron é `2-59/5 * * * *` e no coordenador `*/5 * * * *`. Witness e Reconciler permaneceram nas versões anteriores com workers.dev e URLs de preview desativados. A conferência de metadados não constitui uma auditoria de todos os tokens administrativos ou domínios personalizados. O [preview original](https://balanca-wallet-review-preview.julenosinger.workers.dev/) permaneceu na versão `f3ee2f09-de46-4238-8456-5212f89ce3d0`.

Em caso de regressão, manter `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false`, `MAX_DAILY_WRITES=0` e `stopped=1`. Em Workers & Pages, abrir Deployments do preview, selecionar a versão anterior da tabela e fazer Rollback. Repetir no coordenador somente se necessário. Preservar Secrets, bindings, D1, namespaces e alarmes. Não apagar as linhas gravadas. Conferir os hashes anteriores em `cloudflare` no JSON, a resposta de /status, a leitura de reservas e o histórico. O rollback de software não reverte transações da blockchain. A versão anterior pode voltar a informar MARKET_NOT_PAUSED.
