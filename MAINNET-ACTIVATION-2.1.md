# Balança Protocol • Ativação Mainnet 2.1

**Entrega parcial. Preview e monitoramento publicados. Ativação financeira bloqueada.** Coleta de 21/12/2026, horário de Brasília. Os tempos ISO do [registro verificável](automation/evidence/phase21.json) estão em UTC. Nenhum contrato foi implantado publicamente nesta fase. Não houve assinatura pública, transferência, swap, hedge nem reconciliação pública. Gasto on-chain desta entrega igual a zero.

[Assistente das nove identidades](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup) · [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/overview) · [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/#mainnet/overview) · [Trading Testnet](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/trading) · [Monitor Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/api/activation?network=mainnet) · [Monitor Testnet](https://balanca-automation-preview.julenosinger.workers.dev/api/activation?network=testnet) · [Coordenador existente](https://balanca-automation-testnet.julenosinger.workers.dev/status)

| Frente | Resultado comprovado | Pendência |
|---|---|---|
| Assistente Mainnet | Publicado em página separada. Rascunho, importação, consulta de Treasury, previsão CREATE, conversão de limites e exportação | As nove identidades e os limites são decisões do titular. Nenhuma carteira real foi configurada pelo ensaio |
| Infraestrutura | Nove serviços privados, dois D1, dois namespaces de Durable Objects e duas agendas de leitura | Resolver limitação do RPC público antes de conceder permissão financeira |
| Mercado | Leituras reais nas duas redes. Amostra Mainnet apta para preparar os preços externos | Testnet divergente. Sem observe ou attest públicos. Mainnet sem V4 próprio |
| Reconciliação aberta | Nova revisão de ciclo, assinaturas descartáveis e recuperação em Anvil | Nenhum executor público habilitado. Exige revisão do perfil, condições válidas e autorização temporal nova |
| Swap | Duas direções exercitadas em Anvil. Reversões reais decodificadas por eth_call na Testnet | Nenhuma cotação V4 pública executável na coleta |
| Implantação na rede 99901 | Ativos verificados. Oito etapas ensaiadas com V4 e checagem de eventos | Carteiras por definir, aprovação financeira ausente e defasagem de finalidade incompatível com a política sequencial |

## 1. Uma única configuração para o proprietário

1. Abra o [assistente Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup). O carregamento não solicita assinatura. A tela é independente do menu, das carteiras e das abas existentes.
2. Separe nove endereços novos sob custódia apropriada. Não reutilize as identidades Testnet. A opção mais simples é criar as cinco contas de custódia externa primeiro e salvar o rascunho. As outras quatro podem ser provisionadas depois em um fluxo seguro de custódia operacional. Cada Worker precisa de uma identidade própria. A criação de um Worker não cria uma carteira.
3. Para a Treasury, selecione Elysium Mainnet 99901 na carteira e clique em **Use connected wallet**, ou cole somente o endereço público e clique em **Check balance & nonce**. Integração atual para CREATE direto por EOA. Uma multisig que execute por outro endereço exige rever a previsão dos contratos e o fluxo de execução. Não use o endereço da Treasury Testnet.
4. Use **Save public draft** mesmo sem todas as contas. **Import public JSON** reabre o arquivo. O rascunho fica no dispositivo e descarta o nonce. A verificação envia apenas consultas públicas ao RPC Elysium, incluindo os endereços previstos. Nenhum campo solicita chave, seed ou assinatura. A presença de um endereço não comprova sua posse.
5. Preencha **Risk limits** com limites Mainnet explicitamente revisados. Inventário, tamanho, exposição, posição e volumes em HYPE/WHYPE com até 18 casas. Margem em USDC com até 6. A exportação exige nove papéis distintos, limites coerentes, bloco recente canônico, nonce sem pendência e destinos CREATE vazios. **Validate & export roles.json** gera o arquivo público para o assistente existente. Não há parâmetros financeiros copiados da Testnet.
6. Pare antes de financiar ou assinar. O próximo passo técnico é revisar o ensaio com esse arquivo e resolver a política de finalidade. Um arquivo exportado não concede autorização.

| Identidade | Custódia ou Worker Mainnet | Uso e configuração futura |
|---|---|---|
| Treasury | Externa, administrada pelo titular | Única EOA do assistente para criar, configurar e administrar reservas |
| Guardian | Externa, independente | Pausa e funções protetivas do V4 |
| Recovery Admin | Externa, independente | Recuperação administrativa |
| Dedicated Account | Externa, conta HyperCore dedicada | Patrimônio e margem do hedge. Separada da Treasury |
| Operator | Externa nesta versão | Identidade reservada. Inicia revogado no V4. Não existe Worker Operator autorizado |
| Reporter | `balanca-reporter-mainnet` | `REPORTER_PRIVATE_KEY` para observe, ainda ausente |
| Verifier | `balanca-verifier-mainnet` | `VERIFIER_PRIVATE_KEY` para attest, ainda ausente |
| Witness | `balanca-witness-mainnet` | `WITNESS_PRIVATE_KEY` para attestPosition, ainda ausente |
| Reconciler | `balanca-reconciler-mainnet` | `RECONCILER_PRIVATE_KEY` para reconcilePosition, ainda ausente |

Os quatro Secrets operacionais são opções de configuração futura e não devem ser incluídos agora. Após aprovação da custódia, use Workers & Pages → Worker específico → Settings → Variables and Secrets → tipo Secret. Uma chave por papel, somente na rede correspondente, sem upload pelo assistente. Uma pessoa com poder de editar ambos os Workers continua sendo um risco comum. Separe os acessos administrativos e a revisão das versões. Os serviços não recebem chaves da Treasury, Guardian, Recovery, conta dedicada ou Operator.

## 2. Estado público e motivo da recusa

Elysium Testnet 99801. BalancaAMM V4 [0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8](https://testnet.elysium.kinetiq.xyz/address/0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8) e HedgeMandate V4 [0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC](https://testnet.elysium.kinetiq.xyz/address/0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC). As seis operações anteriores do proprietário constam em `publicChain.priorOwnerReceipts` com origem na [Fase 2.0](automation/evidence/phase20.json). Foram preservadas.

- O RPC público devolveu `Error("stale")` nas duas direções no bloco 37.567.592. A Alchemy confirmou o mesmo erro em 37.571.009 e 37.571.059 para tamanho de base 500000000000000. O seletor de quote é `0x7ef7dc04`. O erro Solidity tem seletor `0x08c379a0`. Calldata e respostas estão em `publicChain.quotes`. A chamada não consome fundos.
- Mercado aberto, revisão 10, sequência 2, Operator zerado. Reservas disponíveis de 0,004 WHYPE e 5 USDC. Ambas sem capital comprometido nem reserva de hedge. Última referência, horário do mercado e profundidade V4 zerados. A tela publicada reproduziu o bloqueio no Overview e em Trading nos blocos 37.571.556 e 37.571.588.
- A conta dedicada `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` registrou posição e margem livre zero em Info e L1Read, sem ordens abertas ou fills HYPE na consulta de 24 horas. Margem mínima de 10 USDC. Posição e margem V4 sem validade. Exposição observada +0,004 HYPE. Desvio frente ao alvo de 1 WHYPE igual a −0,996 HYPE.
- Se a posição zero voltar a ser reconciliada sem margem, a venda do usuário de 0,0005 WHYPE aumenta o estoque para 0,0045 e viola a condição de redução de risco. A compra de 0,0005 WHYPE pelo usuário com USDC leva o estoque a 0,0035. Esta é a direção redutora a verificar primeiro. Ainda exige preços válidos, posição reconciliada e todas as verificações de quote e swap. Com uma cotação válida, revisar saldo, allowance exata, revisão, nonce, gás, slippage e mínimo recebido, confirmar aprovação em separado quando necessário e revalidar a cotação. A confirmação exige receipt, evento Swap, reservas e Activity. Não há pedido de assinatura agora.

### Amostras de mercado

| Rede | Índice HYPE | Mark / oracle Info em USD | Mark / oracle L1Read em USD | Resultado |
|---|---:|---|---|---|
| Testnet 99801 / 998 | 135 | 73,643 / 110,0015 | 73,643 / 110,0015 | Divergência de aproximadamente 33,05%, 3.306 bps arredondados para cima. Velas também insuficientemente recentes |
| Mainnet 99901 / 999 | 159 | 65,4906 / 65,4995 | 65,4991 / 65,5080 | Divergência interna de aproximadamente 0,014%. Proposta externa gerada, sem V4 nem envio |

Ambas as redes indicaram HYPE e `szDecimals=2`. O preço inteiro perp de L1Read tem quatro casas. A normalização usa ×10¹⁴ para entrar na representação interna de 18 casas. Para o AMM, divide-se o valor de 18 casas por 10¹². O par Mainnet teve profundidade modelada de 771,08 HYPE, spread de 2 bps, slippage de 3 bps, volatilidade de 10 bps e funding Info de 0,0000125. A referência externa foi 65.508.000 micro-USDC. A divergência Testnet já existe nos dados de origem e não decorre do arredondamento da UI. Os dois caminhos de leitura compartilham a economia da HyperCore. Não há evidência suficiente para afirmar congelamento permanente do oráculo ou identificar qual validador originou a diferença. Não houve substituição do oracle nem uso cruzado entre redes.

### Gas dos signatários Testnet

O bloco 37.568.448 forneceu saldo, nonce, identidade e simulação de custo com amostra histórica para primeira gravação. Preço de gas de 0,1 gwei. As duas contas tinham saldo e nonces confirmado e pendente iguais a zero. Estimativas de gas não são cotações permanentes.

| Worker e endereço público | Função | Gas estimado | HYPE estimado | HYPE com 20% sobre gas |
|---|---|---:|---:|---:|
| `balanca-reporter-testnet` · `0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8` | observe | 90.945 | 0,0000090945 | 0,0000109134 |
| `balanca-verifier-testnet` · `0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33` | attest | 81.500 | 0,00000815 | 0,00000978 |

Os serviços privados identificaram os dois endereços autorizados no bloco 37.570.896. Não há chaves nesses Workers. Espere pelas condições válidas e autorização. Só então recalcule via `node automation/audit/cost21.cjs`. Para abastecer, a carteira do titular na Testnet, por exemplo a Treasury `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`, deve usar **Send** em Elysium 99801, ativo HYPE nativo, revisar o destinatário integral e o déficit recalculado por papel. A taxa da transferência é adicional. Não envie WHYPE, USDC ou fundos Mainnet. Os valores de referência não cobrem ciclos recorrentes.

## 3. Mainnet e política de finalidade

A [lista oficial de ativos](https://elysium.kinetiq.xyz/docs/contract-addresses.md) e as leituras de 99901 confirmaram no bloco finalizado 29.139.933 os símbolos, decimais e hashes de runtime dos tokens. Os hashes e a leitura de Multicall3 estão em `publicChain.mainnet.assets`.

| Ativo | Endereço Elysium Mainnet | Decimais |
|---|---|---:|
| WHYPE | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` | 18 |
| USDC | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | 6 |

A implementação WHYPE no slot EIP-1967 foi `0xf098387f303B6bBfE9dA7CB16F70639b76430542`, com bytecode comparado ao hash fixado em `vault/operations.cjs`. O runtime do USDC foi conferido no endereço oficial. Essa verificação não constitui auditoria de toda a lógica de upgrade dos ativos. Não existem endereços Balança V4 Mainnet aprovados.

### Viabilidade das janelas

Medição do timestamp de latest menos o de finalized no mesmo lote JSON-RPC. Uma amostra por minuto entre 23h28 e 23h45 de Brasília, mais três leituras posteriores e uma checagem do utilitário reproduzível. Safe coincidiu com finalized nas 18 amostras de cada série inicial.

| Série inicial | Mínimo | Mediana | Máximo | Abaixo de 30 s | Abaixo de 300 s |
|---|---:|---:|---:|---:|---:|
| 99801 | 75 s | 587 s | 924 s | 0/18 | 4/18 |
| 99901 | 1.075 s | 1.584 s | 2.094 s | 0/18 | 0/18 |

Na sequência de três leituras adicionais, a Mainnet registrou 2.592, 2.652 e 2.712 segundos. Uma consulta Alchemy registrada às 02:50:24 UTC indicou 2.407 s e o mesmo bloco finalizado 29.139.933. O RPC público e o autenticado corroboram a defasagem observada. A [documentação da Elysium](https://elysium.kinetiq.xyz/docs/blocks-fees-and-ordering.md) descreve publicação de lotes no HyperEVM em cerca de 15 minutos. A defasagem observada chegou a superar esse intervalo. Não identificamos a causa interna da demora.

Inclusão e recibo canônico permitem consultar o estado antes da finalidade. A defasagem de cabeçalhos não mede o tempo de confirmação de uma transação específica. A janela de preços parte dos horários da observação e da referência. A validade da reconciliação parte da observação do Witness. O V4 não exige o marcador finalized para cada chamada. A política conservadora de aguardar finalidade entre etapas, especialmente antes do Reconciler, não tem viabilidade demonstrada na Mainnet. Não liberar por uma amostra curta ou simulação bem-sucedida.

**Decisão de implantação pendente.** Exigir uma política de inclusão, reorg e finalidade aprovada e testada antes de investir capital. Se a finalidade intermediária for obrigatória, manter o V4 existente na Testnet e avaliar separadamente os experimentos [AtomicMarket](automation/lab/AtomicMarket.sol) e [AtomicObservation](automation/lab/AtomicObservation.sol). Eles verificam assinaturas de papéis diferentes com domínio, sequência, origem e expiração. No ensaio Mainnet local, consumiram 132.026 e 208.461 gas, respectivamente. A inclusão conjunta elimina uma espera intermediária, sem acelerar a finalidade da própria rede. Os experimentos não atualizam o V4 e seu custo não equivale ao de uma AMM completa. Uma integração nova requer revisão independente de domínio e replay, testes de reorg, aprovação do titular, manifesto separado, início pausado e validação com saldo zero. Nenhuma migração de reservas foi autorizada.

### Assistente de implantação, após aprovação

O ensaio local com identidades descartáveis e ID 99901 estimou 8.069.838 unidades e utilizou 8.069.040. Aplicar o preço público amostrado de 0,5 gwei à estimativa dá **0,004034919 HYPE**. Na página, a referência estática identificada como local usa o primeiro ensaio de 8.069.814 unidades e preço consultado ao vivo. A variação de calldata altera o gas. Treasury, saldo, nonce, previsão CREATE e orçamento final continuam indeterminados. Nenhuma destas cifras é uma solicitação de pagamento.

1. Verificar novamente com `node automation/audit/launch19.cjs mainnet inspect`. Conferir os tokens, as implementações e a evolução de finalidade com `node automation/audit/windows21.cjs 18`. Interromper se a rede ou os hashes divergirem. Conferir o controle dos nove endereços fora do assistente.
2. Usar o arquivo público exportado. Na raiz do projeto, com dependências do vault instaladas, iniciar um Anvil descartável sem segredos nem fork de conta, restrito a `127.0.0.1:18677`, chain ID 99901. Rodar `node automation/test/readiness-local.cjs mainnet roles.json > lab.json`. O script só admite um Anvil vazio. Depois, `node automation/audit/launch19.cjs mainnet plan roles.json lab.json > plan.json`. A previsão e o orçamento passam a usar o nonce real e a primeira simulação pública. Saldo insuficiente, colisão, mudança de implementação ou nonce interrompem o procedimento.
3. Conferir com o proprietário endereços, custos, limites, bytecodes e política operacional. Somente com autorização específica formar `review.json` com `approvedPlan` igual a `lab.planHash`, `hashes` inicialmente vazio e `uncertain` falso. O arquivo auxilia a revisão e não prova consentimento por si só.
4. Executar `node automation/audit/wallet20.cjs mainnet roles.json lab.json review.json`. O assistente devolve uma operação sem assinatura. A Treasury Mainnet deve revisar na carteira o destino ou criação, chain ID 99901, valor zero, nonce, dataHash, dados e gas. A exportação de identidades no preview não é uma interface de transmissão.
5. Executar, caso autorizado, **uma operação por vez** na ordem BalancaAMM, HedgeMandate, setGuardians, setLimits, setRisk, bindMandate, rotateObserver e configure com Operator zero. Essa ordem é exclusiva do novo deployment. Não repetir a rotação Testnet. Registrar cada hash em ordem e executar o assistente novamente. Ele confere emissor, destino, chain, valor, nonce, calldata, receipt, bloco canônico finalizado, runtime de cada criação e eventos V4. A criação da AMM deve emitir Paused. A do mandato não emite evento próprio. Seguem duas Permission, Risk, Limits, MandateBound, PositionInvalidated com Mandate zerado e, por último, Mandate zerado. Ausência ou divergência interrompe a continuação.
6. Em caso de resposta perdida marcar `uncertain=true`, consultar hash, nonce, receipt, código nos endereços previstos e logs antes de nova decisão. Não reenviar automaticamente. Após a oitava confirmação verificar o manifesto com `launch19.cjs mainnet verify`, conferir o novo perfil, ativos, papéis, mercado pausado, Operator revogado e controles desabilitados. Somente uma nova versão revisada pode fixar esse perfil nos serviços privados. Abertura, depósitos, assinaturas e swaps exigem decisões próprias.

## 4. Infraestrutura e separação dos ambientes

O único Worker **preexistente** atualizado foi `balanca-automation-preview`. Foram criados seis serviços privados Mainnet e três para o oráculo Testnet, inicialmente sem chaves ou autorização de escrita. Os identificadores, versões e hashes das nove compilações, cron e bindings estão em `cloudflare.created`. Os módulos publicados foram lidos pelo conector Cloudflare e seus SHA-256 conferidos com a compilação local. O preview mantém DB e LIVE e acrescenta apenas MAINNET_STATUS e TESTNET_STATUS para ler os coordenadores.

| Ambiente | Serviços e vínculos internos | Persistência e agenda UTC |
|---|---|---|
| Mainnet | balanca-automation-mainnet chama balanca-oracle-mainnet, balanca-witness-mainnet e balanca-reconciler-mainnet. O oráculo chama balanca-reporter-mainnet e balanca-verifier-mainnet | balanca-automation-mainnet-db, DO ActivationCycle próprio, `1-59/5 * * * *` |
| Testnet | balanca-oracle-testnet chama balanca-reporter-testnet e balanca-verifier-testnet | balanca-oracle-testnet-db, DO ActivationCycle próprio, `3-59/5 * * * *` |

Os serviços têm workers.dev e URLs de preview desativados, sem domínio personalizado listado. A interface HTTP interna devolve 404. O endpoint público de estado admite GET com um ambiente fixo e não encaminha comandos. A verificação não inclui todos os privilégios administrativos da conta ou uma auditoria global das rotas de cada zona. Não houve alteração de tokens, chaves existentes ou Workers antigos de testemunho e reconciliação. Os bindings de leitura Alchemy permanecem no serviço existente, com seleção por rede. Os novos serviços não receberam cópias desses Secrets.

Os dois D1 mantêm `stopped=1`, `emergency_stop=0`, zero concessões e zero tentativas financeiras. Os módulos instalados exigem `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false` e `MAX_DAILY_WRITES=0`. Não contêm o transporte de assinatura e envio. Um alarme e um Cron concorrentes disputam uma única janela de cinco minutos. O DO guarda uma amostra pendente e o D1 deduplica por rede e janela. A retenção de amostras é de aproximadamente sete dias. A persistência de dados de monitoramento é independente das permissões financeiras.

**Limitação em produção de dados.** Os D1 registraram quatro ciclos por ambiente até o corte da auditoria. Houve dados de mercado nos oito, porém nenhuma das oito leituras completas de ledger pelo RPC público terminou dentro dos requisitos. Foram cinco RPC_THROTTLED e três STALE_BLOCK. O breaker do coordenador Testnet ainda estava aberto no corte. O preview expõe os checkpoints autenticados da Alchemy separadamente, com bloco, origem, idade e indicador de desatualização. O GET de status não gasta a cota de preparação de swaps. Não se usa esse histórico para assinar. A recuperação parcial de nonces não prova estabilidade integral. A correção adicional nos serviços privados exige revisão da publicação fora do preview autorizado, com leitura autenticada por rede e orçamento medido. Não instalar Secrets de assinatura para tratar falhas de RPC.

## 5. Políticas de segurança e ensaios

- O perfil anterior continua estritamente limitado ao cenário pausado. [session.cjs](automation/activation21/session.cjs) produz uma revisão sem assinatura para um par em mercado aberto. Vincula papéis, rede, reservas, Operator revogado, ordens, histórico de fills, orçamento por papel, nonce, epoch, sequência, revisão e vigência. O primeiro cenário admite apenas registrar posição e margem observadas iguais a zero, sem transformar a margem em crédito. Exige a confirmação final do Witness e leitura L1Read posterior para o Reconciler. O limite V4 permanece em 300 s. O registro anterior, uma resposta incerta ou uma mudança de revisão impedem repetir a etapa. Os serviços públicos não têm meio de ativar essa revisão.
- A evolução financeira do Reporter e Verifier permanece separada em [oracle20.cjs](automation/controlled/oracle20.cjs). O diário usa unicidade de signer/nonce, signer/dia e tentativa pendente, persiste o hash antes do envio e confere receipt, canonicalidade, evento Observation ou estado da referência. O V4 não emite evento de attest. Inclusão e finalidade são estados distintos. Os módulos de leitura 2.1 monitoram nonces e não têm capacidade de transmitir. Nenhuma autorização antiga pode ser reaproveitada.
- Para nova revisão exigem-se perfis verificados, saldo e nonce por papel, provas atuais convergentes, duas fontes com origens identificadas, orçamento e prazo explícitos, verificação de simulação e margem por direção, interrupção de emergência liberada e estabilidade do RPC demonstrada. Uma futura concessão precisa definir rede, contratos, papéis, seletores, sequência, revisão, valor zero, teto por envio, prazo e quantidade de operações. Nenhum ciclo recorrente antes de comprovar o par público e obter outra autorização.

### Integração nativa

A consulta ArbSys em `0x0000000000000000000000000000000000000064` confirmou altura, chain ID e ArbOS 116 nas duas redes, nos blocos 37.567.816 e 29.145.042. Os preços e posições externos foram obtidos conforme a [interface HyperEVM](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) e a [semântica de oracle](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/oracle). A [documentação oficial do EL1Read](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) descreve a capacidade. O guia vinculado não forneceu um endereço e ABI oficiais verificáveis nesta coleta. A [documentação de escrita](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) condiciona o keeper e ElysiumCoreWriter a uma atualização do ArbOS. Não foi possível confirmar a implantação e a interface por rede. Não houve chamada nativa atribuída a esses dois componentes. A integração de execução continua pendente de endereço oficial, interface, versão ativa, exemplo verificável e evidência on-chain de aceitação ou rejeição.

### Cobertura

| Verificação | Inicial | Final |
|---|---:|---:|
| Node no aplicativo | 254 | 254 |
| Node na automação | 303 | 327 |
| Total Node | 557 | 581 |
| Suítes de navegador anteriores | 10 | 10 |
| Capturas idênticas em pixels e geometria | 128/128 contra a Fase 2.0 | 128/128 contra o início |
| Casos Node ignorados ou com falha na execução final | 0 | 0 |

A página nova foi exercitada no preview com respostas simuladas da carteira e do RPC, sem endereços do titular. Foram 12 combinações de tema e largura, exportação e reimportação, limites, troca da carteira, checksum, duplicidade e proibição de identidade Testnet. O navegador público do mercado usou o endereço público da Treasury Testnet com provedor de teste incapaz de assinar, leituras reais do preview e oito capturas sem estouro horizontal. Os testes visuais anteriores usam dados fixados para controlar variações.

Os ensaios locais validaram aprovação ERC-20 exata, wrap, depósito, retirada, pausa, retomada, ambas as direções de swap, revisão, margem, saldo, nonce, rejeição e recuperação. O par em mercado aberto usou duas chaves aleatórias, descartou as duas respostas de transmissão, reconstruiu os registros e confirmou a sequência no V4 sem mudar reservas, nas duas configurações de rede. A reconciliação usou fontes de laboratório. As assinaturas de laboratório existem exclusivamente no teste de loopback.

No cenário anterior pausado, workerd, D1 e DO locais completaram o par com uma resposta perdida em 143,436 s. A finalidade foi avançada no Anvil. Não é latência pública. O teste dos nove serviços privados validou HTTP 429, interrupção, alarmes duplicados e nenhuma transmissão. Durante o trabalho foram corrigidas a espera de recibo local antes da leitura concorrente, a simulação assíncrona L1Read de teste e a espera do navegador com CSP ativa. A execução workerd exigiu o runtime Multicall3 com hash conferido. Nenhuma asserção de contrato foi retirada.

Comandos de reprodução a partir da raiz com dependências do projeto, Node 24, Anvil e Playwright provisionados, diretório de saída externo ao Git e variáveis dos testes configuradas conforme os scripts.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
for f in *.browser.py; do python "$f" || exit 1; done
python automation/test/visual.py ../phase21-captures ../phase21-baseline
python automation/test/compare20.py ../phase21-baseline ../phase21-captures ../comparisons.json
node automation/test/activation-runtime21.cjs ../phase21-services
node automation/test/oracle-runtime20.cjs ../phase21-oracle
node automation/audit/launch19.cjs mainnet inspect
node automation/audit/windows21.cjs 18
node automation/audit/replay20.cjs latest
node automation/audit/cost21.cjs
node worker/build.cjs | sha256sum
python automation/test/setup21.py
python automation/test/market-preview20.py ../phase21-read-only
```

Para os cenários completos de liquidez, em um Anvil **novo e descartável** por rede, `127.0.0.1:18677`, com ID 99801 ou 99901, executar `LIQUIDITY_LAB=1 ORACLE_LAB=1 ATOMIC_LAB=1 SWAP_BROWSER=1 node automation/test/readiness-local.cjs testnet` e repetir com o argumento mainnet na outra instância. O ensaio de wrap ainda usa `WRAP_LAB_DIR` com os runtimes conferidos pelo script. Nunca conectar esses testes a um nó remoto. Os detalhes, identificadores e hashes dos laboratórios ficam segregados em `localOnly`.

## 6. Versões e recuperação

- [Base 9dc0929](https://github.com/julenosinger/BalancaProtocol/commit/9dc09295a054bad76c13623cc0e7f48ef8c02813) · [Serviços privados](https://github.com/julenosinger/BalancaProtocol/commit/5374fa1b12de9685a6a4e18f608d41af0c8b2f6d) · [Assistente e evidência de implantação](https://github.com/julenosinger/BalancaProtocol/commit/35444c93521bdc5667e003b7988bd8c8ea036a15) · [Sessão e testes](https://github.com/julenosinger/BalancaProtocol/commit/14617b6613703765c604e942422dcdf64f39a9df)
- Versão final de balanca-automation-preview `05effedd-a2fb-4f59-8a05-732ee14a43f2`. SHA-256 do módulo `d3d85e39f69151c4bbf305567a6790a82f8803bdc24ab160503884e906d02116`. HTML raiz local e publicado `355533dcb0f60a0f211161d16ae67da4ae4af1793aaff5a434ea052ad15fb143`. O [preview original](https://balanca-wallet-review-preview.julenosinger.workers.dev/) não foi atualizado.
- Para rollback do preview, em Workers & Pages → balanca-automation-preview → Deployments selecionar a versão anterior `c005ea3b-2121-408f-85bd-41cdc42ca81a`. Conferir SHA-256 `725bdb3f3c79c9fbbde9f3610b3c794c2ec04c35798ed908b4c6d2589fa7198d`, DB, LIVE e agenda. Retirar somente os vínculos adicionais de status se ainda estiverem presentes. Verificar as duas abas de rede e o carregamento de saldos.
- Para interromper a coleta nos novos serviços, no console de cada D1 isolado, executar sob controle administrativo `UPDATE release21 SET stopped=1, emergency_stop=1 WHERE singleton=1`. O próximo ciclo deve recusar a coleta. Desabilitar os dois novos Crons se necessário. Alarmes já agendados podem registrar o bloqueio. Não apagar namespaces, tentativas, bancos nem Secrets. Não há tentativa financeira pendente nesses D1 na evidência. Uma parada não cancela uma operação já transmitida.
- Para reverter o código, usar novos commits git revert em ordem inversa na mesma branch. Não reescrever histórico nem alterar main. Nenhuma mudança em Solidity V4, saldo ou produção requer reversão nesta fase.
