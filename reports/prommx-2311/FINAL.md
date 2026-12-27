# PROMMX 2.3.11 • Resultado da entrega

## Publicação verificada na Elysium Mainnet 99901

[Abrir Swap](https://prommx-2311-preview.julenosinger.workers.dev/) · [Liquidity](https://prommx-2311-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [Activity](https://prommx-2311-preview.julenosinger.workers.dev/?v5=99901#mainnet/activity) · [Guia do proprietário](OWNER.md)

A fase está parcialmente entregue. O aplicativo usa o único executor existente e a rota de Swap do V5. A publicação foi autorizada para os vínculos PUBLIC_READ e EXECUTOR. Não há outra chave, carteira de execução, fila financeira independente ou alteração da autorização da Treasury. A 2.3.11 não aceita depósitos de terceiros na Mainnet. A tarifa aceita pelo executor continua a mesma.

| Escopo | Resultado comprovado | Limite da evidência |
|---|---|---|
| [Publicação paralela](PUBLICATION.md) | Código [3c972dd82b8c3155b9f3e040afbe15910be6c8cf](https://github.com/julenosinger/BalancaProtocol/commit/3c972dd82b8c3155b9f3e040afbe15910be6c8cf) | A versão da Cloudflare e o commit de evidências são identificadores diferentes |
| [Liquidez pública, patrimônio e receitas](LIQUIDITY.md) | Controlador de uma instância V5 independente, ingresso atômico, cotas internas, participação nas taxas, limites de risco e resgate proporcional. Testes com três provedores e Swap no novo livro | Contratos e perfil do novo mercado ainda sem implantação. A primeira cotação será imutável. Há carência de uma hora após o último aporte |
| [Validação dos LPs](LIQUIDITY-VALIDATION.md) | Painel, preview, máximos, aprovações, entradas e saídas parciais e totais, verificação de recibos e recuperação | Cenários de contrato locais e navegador sintético. Não há posição de LP desta arquitetura na rede |
| [Gas](GAS.md) | Estimativas e preços de RPC, custos projetados, limites e custo efetivo separados. Cenários encadeados em 99901 e 99801 | Custos de criação com argumentos de ensaio não autorizam nem orçam a implantação definitiva |
| [Matriz de custos](ECONOMICS.md) | 21 cenários com um mesmo quadro de preços. A redução projetada da remuneração seria de 11,15% na venda e 3,69% na compra naquela amostra | A mudança exige reserva persistente no executor existente e autorização específica. Não ocorreu redução real nesta publicação |
| [Estado do executor](LEDGER.md) | Reconciliação de tokens e gas, incluindo três recibos novos observados no roteador compartilhado | Saldos e compromissos mudam. O lote de reciclagem não estava completo. Sustentabilidade não comprovada |
| [Provas](TECHNICAL.md) | Coleta e estado em 128 pares sintéticos, p95 de 3.674 para 3.300 ms | Sem alteração nos serviços protegidos. Não há p95 real para quatro assinaturas, envio, inclusão ou finalidade nesta fase |
| [Regressão integrada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166827240/job/161312399213) | 1.345 testes Node, 165 Foundry, 2.560 casos de fuzz, 6.144 chamadas de invariantes, 60 capturas históricas idênticas | A comparação de imagens cobre os cenários históricos. As telas novas têm evidências separadas |

O [job histórico separado](https://github.com/julenosinger/BalancaProtocol/actions/runs/52168535863) passou em nove de nove testes sobre o mesmo commit. A etapa histórica do workflow combinado ficou vermelha após duas tentativas. As falhas de leitura e a execução posterior com espaçamento entre consultas estão discriminadas em [TECHNICAL.md](TECHNICAL.md). A existência de uma execução aprovada não apaga as falhas.

As versões [2.3.9](https://prommx-swap.julenosinger.workers.dev/) e [2.3.10](https://prommx-2310-preview.julenosinger.workers.dev/) conservaram os hashes dos módulos. A leitura posterior à implantação confirmou o Worker 2.3.11 na versão 4c0b0d22-788c-4fb5-81e2-794fd547f299 e as versões e configurações consultadas dos 12 serviços anteriores.

## Desempenho público após a correção

O [teste público](https://github.com/julenosinger/BalancaProtocol/actions/runs/52169239917) abriu 12 contextos em Chrome no Ubuntu. Cada contexto realizou cinco edições sequenciais, com janela de oito segundos. As larguras foram 390, 768 e 1440 px. Cada linha utiliza o posto superior dos valores válidos e mantém o total de tentativas. A análise de [tentativas anteriores](BROWSER.md) explica as diferenças entre o primeiro valor visível e a cotação com custos. Não houve assinatura ou envio.

| Etapa | Válidas / tentativas | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Leitura de saldos em dois RPCs | 12 / 12 | 358 | 1034 | 1034 |
| Primeira indicação nas tentativas que completaram | 9 / 12 | 104 | 1261 | 1261 |
| Primeira cotação com custos | 9 / 12 | 1863 | 2232 | 2232 |
| Reuso sem nova resposta de tarifa durante a edição | 41 / 41 | 1 | 1 | 1 |
| Todas as cotações com custos | 54 / 60 | 1 | 2100 | 6710 |

A taxa observada foi de 90,00%. Em 28 leituras HTTP de tarifa, 14 falharam. Em 5 edições houve mais de uma resposta durante a edição, incluindo recuperação de leituras. A amostra não demonstra um nível de serviço de 99%. O critério da cotação completa exige a mesma entrada, resultado numérico, detalhamento do débito, ausência de marcação provisória e tarifa vigente.

O teste observou 10 estimativas provisórias, 0 indicações incorretas de quantidade e 9 transições completas. O estado não autoriza assinatura. A espera por dados de mercado continua necessária.

O [teste que usa a leitura do próprio navegador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52169572234) passou em 1440, 768 e 390 px, incluindo os controles de saldo, custos, idioma, tema, separação de Activity, liquidez pública sem implantação e a abertura direta de Liquidity. No controle bilateral da Treasury V5, p95 de 0,5, 0,5 e 0,4 ms, respectivamente, com 100 cálculos por largura. O valor de 0,001 WHYPE correspondeu a 0,071991 USDC para as reservas observadas.

A abertura de revisão com adaptadores de leitura registrou Rabby em 728 ms e MetaMask em 756 ms. Os testes cancelam as revisões. Não é uma medição de p95 de carteiras reais.

O navegador localizou 3 históricos únicos com conferência de finalidade e link. O serviço também retornou o quadro de tarifas com execução e executor habilitados.

O teste concorrente que solicitou status e tarifa em paralelo ao carregamento da tela retornou THROTTLED e impediu a execução naquele instante. Esse job permanece marcado como falha. O teste de carregamento usando a própria resposta do aplicativo passou com as mesmas asserções. Na medição de 60 edições, quatro tentativas não completaram por limitação do provedor, uma por indisponibilidade e uma por expiração. Não foi reutilizada uma validade vencida. Os resultados são compatíveis com limitação na leitura compartilhada. A telemetria interna necessária para separar a causa de cada recusa não estava disponível.

A compra indicativa exibida em 390 px reproduziu a proporção elevada de 90,17% na amostra pequena, com 0,053900 USDC de tarifa em 0,059775 USDC de débito total. O custo nativo estimado do executor aparecia separadamente. A redução da cobrança permanece pendente.

A [reconciliação atualizada](LEDGER.md) comprovou a finalidade das duas vendas e da compra adicionais observadas no executor compartilhado, além da inclusão de uma conversão separada de WHYPE em HYPE. A confirmação de finalidade da conversão ainda estava pendente no bloco consultado.

## Condições para ativação

1. Confirmar os endereços públicos da carteira de implantação e da conta de risco independente com margem já disponível de pelo menos 10 USDC, sem posição nem ordens. Não utilizar a conta do V5. Confirmar preço inicial, funções, limites e checkpoint. Não enviar chaves nem fazer aportes.
2. Conferir os endereços derivados, bytecodes, argumentos, nonce e estimativas dinâmicas. Apresentar uma única solicitação de autorização com tetos específicos para a criação e configuração do controlador, do novo AMM, do mandato e da ativação. Reestimar etapas dependentes após cada confirmação. Não usar os dados sintéticos para assinar.
3. Integrar o novo domínio de provas e a nova rota de negociação sem reconfigurar os mercados protegidos. Verificar as quatro identidades, o estado de risco, a validade, a liquidação, a segregação e o resgate. Somente então habilitar o manifesto do cliente. O roteador 239 é vinculado ao AMM original. A implantação isolada do controlador não oferece execução patrocinada para outro mercado.
4. Para mudar a tarifa de fato, autorizar separadamente o uso da margem econômica do executor, a reserva serial antes da admissão e a reconciliação até a finalidade. Um teto histórico não deve ser adotado como preço fixo. Sem cobertura ou em caso de divergência, parar antes da assinatura.
5. Validar operações financeiras na carteira do proprietário ou por uma autorização nova e específica. Nenhuma autorização das fases anteriores foi reutilizada. O agente não implantou contratos, movimentou fundos, executou conversões nem transmitiu ordens.

## Recuperação, evidência e riscos

O [procedimento de recuperação](RECOVERY.md) isola a nova interface. A [referência protegida](protected.json) identifica as versões anteriores. O pacote de evidências inclui o commit de empacotamento em commit.txt, os módulos públicos, seus hashes, fontes, workflows, imagens, dados e um manifesto SHA256SUMS. Os identificadores numéricos em [verification.json](verification.json) são jobs públicos do GitHub Actions. Resultados incompletos anteriores foram mantidos para explicar as correções. Os cenários sintéticos estão identificados em diretórios próprios.

O demonstrador ainda depende de validação financeira da versão e de implantação autorizada da pool. Não se certificam ausência integral de regressões, disponibilidade de 99%, eficácia financeira da política proposta, segurança por auditoria externa ou elegibilidade no hackathon. O histórico anterior à janela do evento deve ser identificado conforme os [requisitos oficiais](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon), resumidos no [relatório técnico](TECHNICAL.md).
