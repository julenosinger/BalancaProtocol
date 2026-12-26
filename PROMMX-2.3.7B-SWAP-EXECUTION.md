# Swap V5 · tempo, consentimento e execução

## Por que a carteira não abriu

O registro enviado pelo titular mostra uma simulação aprovada no bloco 31.831.066, revisão 8, nonce pendente 20 e estimativa de 920.139 gas. O código anterior em `vault/liquidity-ui.cjs` interrompia o fluxo após uma nova preparação se `R.inclusionHeadroom(next.p) > 8000` fosse falso. O erro foi lançado antes de `operation-log.dispatch` e de `eth_sendTransaction`. O teste aprovado naquele bloco não garantia o sucesso do passo seguinte.

No exemplo, o prazo de inclusão era 12:07:46 UTC. O critério estrito exigia chegar à decisão antes das 12:07:38 UTC, mesmo com evidência utilizável até 12:07:41 UTC. Esses 5 s entre cutoff e deadline não são a vida completa da prova. A captura não fornece os tempos intermediários da renovação que falhou. Não permite atribuir a demora exata a um RPC ou a um signatário. Saldo, gas, margem e allowance não explicam aquela mensagem específica.

A reconstrução determinística exercita exatamente 8.000 e 8.001 ms, uma segunda janela curta e cancelamento durante renovação. No monitoramento da versão anterior, houve oito simulações de venda para cinco sessões. O tempo mediano das etapas foi 5.104 ms para provas, 1.194 ms para verificação e 1.625 ms para simulação. Uma renovação levava mediana de 14.695 ms, incluindo a espera da reserva anterior. Etapas paralelas não devem ser somadas. A espera da reserva ocorre antes da nova assinatura. A ordem já começa a envelhecer a partir do bloco escolhido durante a coleta.

## Relógios independentes

| Referência | Regra preservada e responsável |
|---|---|
| Bloco RPC | Menos de 15 s no cliente, tolerância de até 2 s no futuro para o bloco. O hash canônico é conferido novamente. |
| Fontes financeiras | `automation/v5/operations232.cjs` calcula o mínimo das leituras das quatro funções, incluindo conta, ordens e livro, mais 15 s e o prazo da ordem. `swap231.cjs` exige idade de cada observação e preço abaixo de 15 s. |
| Preço e posição | Para inclusão, o cliente também limita os preços a 30 s e as observações de posição a 300 s. A menor data governa. A evidência para pedir a carteira tem validade mais curta. |
| Assinaturas | O domínio EIP-712, endereço do trader, rede, mercado, direção, tamanho, limites, revisão, sequência, âncora e nonce fazem parte das verificações. Mudar o prazo exige uma nova ordem e as assinaturas correspondentes. |
| Prazo | O coordenador público usa timestamp do bloco Elysium + 18 s. `AtomicProofs.sol` exige no bloco de execução um prazo entre o timestamp desse bloco e esse valor mais 30 s. A âncora anterior deve ter entre 1 e 256 blocos e o hash correto. O limite de 30 s é relativo à execução. O coordenador atual emite ordens mais curtas. |
| Reserva e nonce | Não reutilizar uma ordem expirada. A rotação aguarda o prazo da reserva anterior mais 1 s quando necessário. Os últimos 4 s podem se sobrepor à aquisição de novo estado. O nonce da AMM, a sequência da conta de hedge e o nonce pendente da EOA são verificados separadamente. |
| Revisão | Até 180 s no V5. Trata-se de tempo para decidir sobre valores e limites econômicos. Nenhum relógio criptográfico é estendido pela abertura ou pelo fechamento do modal. |
| Confirmação direta | Mais de 8 s para inclusão e mais de 2,8 s para evidência. O botão direto exige ainda 500 ms de folga sobre o menor desses limites. O clique reavalia o estado. |
| Entrega à carteira | O último controle exige mais de 5 s para inclusão, evidência atual, identidade, saldo, nonce, preço de gas, contrato canônico e simulação compatível. O mesmo tempo restante inclui análise da extensão e inclusão no bloco. |
| Falhas | A coleta interativa impõe orçamento de 20 s, timeout de até 14,5 s por requisição de swap e repetição limitada. Não há repetição automática do transporte financeiro. Uma janela curta admite uma segunda rodada. O fluxo não permite mais de duas renovações solicitadas por revisão da mesma operação sem reiniciar explicitamente. |

## Fluxo autorizado

- Venda com allowance suficiente vai à simulação e à revisão do swap. Se a entrada fixa exige aprovação, a preparação da aprovação ocorre sem reservar quatro provas. O recibo compatível provoca releitura de allowance e nova revisão do swap, conservando o tamanho e a direção. Uma redefinição a zero não é aprovação positiva.
- Compra recebe orçamento em USDC com 6 decimais e define o tamanho em WHYPE com 18. O débito exato só fica conhecido com a ordem assinada. O contrato exige limites exatos. Aprovar todo o orçamento como se fosse o custo poderia exceder o necessário. Se o novo custo subir acima da allowance confirmada, o aplicativo interrompe a operação e exige outra decisão.
- O botão de renovação informa explicitamente que poderá abrir a carteira. Somente condições iguais ou melhores de entrada, recebimento e taxa da pool, com os mesmos limites de gas e identidade, permitem continuar. Mudanças materiais mostram os valores para uma nova revisão. Trocas de conta, sessão ou rede invalidam o fluxo. A reserva no diário e a trava do navegador continuam protegendo contra repetição.
- As provas válidas podem reconciliar a conta dentro de `swapAtomic` por meio de `AtomicMandate.recordPair`. A margem já gravada pelo mandato e a observação atual da Hyperliquid são grandezas diferentes. Uma atualização independente não é condição geral para o swap público validado aqui.

## Limite de uso humano

Não há 60 segundos garantidos numa extensão comum com a ordem atual. A aplicação não consegue substituir os dados depois da entrega da transação. Em `automation/v5/test/HumanWindow.t.sol`, os 20 casos de compra e venda, com e sem aprovação anterior, aguardam 0, 5, 15, 30 ou 60 s na carteira e mais 2 s até a inclusão. Os três primeiros tempos passam no cenário local com ordem recém-selada. Os dois últimos revertem sem débito e sem consumo da autorização. A janela real chega à carteira parcialmente consumida.

O experimento TestOnlyIntentAccount separa autorização de limites pelo titular e anexação posterior de evidência nova. Passaram uma decisão de compra após 60 s, uma de venda após 120 s, a rejeição de mudança de termos e de replay. O ensaio usa a conta titular dos ativos da fixture local. Não transforma uma EOA já existente em conta programável e não recebe fundos reais. Adoção exigiria auditoria e autorização próprias. Não foi implantado.

## Conferência financeira em 26/12/2026

[Observação independente](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918371). Na Mainnet, Kinetiq e PublicNode retornaram o mesmo hash para o bloco 31.860.710. A carteira `0x228DD6CfE98D736B2EF5e21e3E9e520528549822` tinha 0,09 WHYPE, 1,357064 USDC e 0,093338079071401793 HYPE nativo. As allowances do V5 eram 0,003 WHYPE e zero USDC. A AMM aberta tinha 0,01 WHYPE e 0,70 USDC, tamanho máximo 0,005 WHYPE e revisão 8. Os valores são históricos. A carteira deve conferir novamente a seleção e o estado ao assinar.

| Rede | Bloco | Recibo finalizado | Interpretação |
|---|---:|---|---|
| Arbitrum | 536.725.449 | [Depósito](https://arbiscan.io/tx/0x42df3039fac63bb8754ade6fc64602ec2f18bb6b91e4b93956016b0ca3cc666d) | Eventos Transfer de 12 USDC no caminho do depósito |
| Elysium | 31.533.246 | [Aprovação](https://elysium.kinetiq.xyz/tx/0x92d189188931015822bb43aa3d2e38f176a9a9c5260d520e1a46ab04bb3f7841) | 0,001 WHYPE |
| Elysium | 31.536.624 | [Aprovação](https://elysium.kinetiq.xyz/tx/0x4f9545114f540b3b863bc190676bc20c7c59d4f9b13123d5342b5b9871a323e7) | 0,002 WHYPE |
| Elysium | 31.567.013 | [Redefinição](https://elysium.kinetiq.xyz/tx/0x046542f4737b0b47521159d75e5f40aa121c641f4dfae28f378c05c4472afd72) | 0 WHYPE |
| Elysium | 31.567.437 | [Aprovação mais recente observada](https://elysium.kinetiq.xyz/tx/0xb389e591a2169e5741347f108905c10d63f6ab321f6783588c2d99f722dd5846) | 0,003 WHYPE |

O valor autorizado é substituído por cada approve, não somado ao anterior. As duas primeiras aprovações foram de quantidades diferentes. Nenhuma dessas transações é um swap. Os recibos não informam a causa precisa de cada tentativa que não chegou à extensão. Para uma venda de 0,001 WHYPE, a autorização observada já cobria a entrada.

A conta dedicada `0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF` estava registrada, modo retornado `disabled`, margem livre e patrimônio de 11,8 USDC para mínimo de 10, sem margem usada, ordens ou posição em HYPE. A leitura por Hyperliquid Info e HyperEVM L1Read e o lançamento Perps de 11,8 corroboram o valor disponível. A diferença frente aos eventos de transferência não é atribuída a uma taxa sem recibo específico. A margem persistida pelo mandato estava em zero na sequência 1. Os quatro serviços responderam com identidades compatíveis e política pública contínua. Operator revogado. Não há fundamento nesse retrato para repetir o depósito.

## Entrega monitorada

[Ensaio da versão 17](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862524). Cinco vendas e cinco pedidos de aprovação chegaram a `eth_sendTransaction` em dez sessões de navegador. Conferimos conta, chain ID 99901, destino, nonce pendente 20, valor nativo zero e limite positivo de gas. As vendas foram para a AMM com seletor `0xa6b3ad6a`. As aprovações foram para USDC com seletor `0x095ea7b3`. A rejeição foi programada dentro dos adaptadores e nenhuma transação foi enviada à rede. Houve duas revisões por piora do mínimo. As outras duas renovações seguiram os limites revisados sem novo clique.

[Espera real em laboratório](https://github.com/julenosinger/BalancaProtocol/actions/runs/51953635512). Vinte combinações de leitura e espera com dados de transações locais foram testadas nos dois sentidos, com aprovação ou swap, em 0, 5, 15, 30 e 60 s. O ensaio do transporte registrou uma chamada por caso, bloqueou o segundo pedido simultâneo e tratou a recusa. Usou relógio real no navegador. A prova contratual de inclusão usa separadamente avanço de tempo local no Foundry. Nenhum desses ensaios atesta inclusão de uma ordem de Mainnet após esperar 60 s na extensão.

## Provas independentes e simulação de contrato

O [primeiro job público](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160632370737) verificou uma venda para o endereço de teste `0xEE25EA0d179E212CfAF8cA27bD2eaC967607faF4`, fora de todos os papéis administrativos, usando a autorização pública contínua. O cliente recuperou e comparou os quatro signatários com a configuração do mercado, conferiu o bloco canônico, a sequência e as duas observações de 11,8 USDC. Não requisitou autorização do proprietário. Essa conta não foi usada para transmitir fundos.

No mesmo job, Overview com adaptador Rabby e Trading com adaptador MetaMask entregaram uma venda de 0,001 WHYPE cada ao provedor. As folgas até inclusão eram 10.650 e 9.575 ms. Cada solicitação foi rejeitada localmente com código 4001. A reprodução isolada da aprovação histórica registrou zero pedidos de prova antes da aprovação, releitura da allowance, uma cotação posterior e uma nova confirmação de swap. O teste de mudança de conta encerrou a revisão depois da renovação sem transmitir.

A simulação seguinte usou `eth_simulateV1` na Elysium Mainnet com duas leituras independentes no tempo e assinaturas reais. A compra não usa o resultado da venda como saldo. Os números em cada linha vêm da execução simulada indicada, não são preços prometidos.

| Operação | Bloco de prova | Coleta | Aprovações simuladas | Entrada | Saída | Taxa da pool | Gas do swap |
|---|---:|---:|---:|---|---|---|---:|
| Venda | 31.867.995 | 6.043 ms | 0 | 0,001 WHYPE | 0,069454 USDC | 0,000070 USDC | 790.164 |
| Compra | 31.868.312 | 5.880 ms | 1 | 0,070531 USDC | 0,001 WHYPE | 0,000071 USDC | 785.492 |

Na compra, a aprovação simulada consumiu 56.350 unidades adicionais de gas. Ambas as simulações observaram os eventos Swap, HedgeRequested e AtomicTrade e evolução da sequência para 2. No estado simulado da venda, a carteira terminou com 0,089 WHYPE e 1,426518 USDC e a pool com 0,011 WHYPE e 0,630476 USDC. Na compra, terminou com 0,091 WHYPE e 1,286533 USDC e a pool com 0,009 WHYPE e 0,770460 USDC. Os arquivos JSON preservam hashes de bloco, gas, eventos, endereços públicos e resumos EIP-712. Não contêm chaves ou assinaturas prontas para execução.

## Recusa de fonte indisponível

No primeiro job, uma compra no celular foi interrompida antes do modal de aprovação. Às 13:30:00,736 UTC de 26/12, Witness respondeu HTTP 409 com `STALE_CANDLES`. Às 13:30:03,542 UTC, a nova coleta recebeu o mesmo código do coordenador. A mensagem ao usuário indicou que as seis velas fechadas não estavam disponíveis. O ensaio exigia uma aprovação e falhou. Não houve entrega à carteira nesse caso.

Em `automation/live.cjs`, o fim da série é o minuto fechado no início do pedido. Em `market/oracle.cjs`, as seis velas de HYPE de um minuto precisam ser únicas, positivas, corretamente encerradas e pertencer à rede. Na montagem de `automation/v5/operations232.cjs`, cada papel verifica as próprias fontes. Uma série cujo fim ficou 60 s para trás já é recusada. Isso pode acontecer se a montagem cruzar a virada do minuto. Série ausente, incompleta ou com horário incompatível também é recusada. O código 409 não permite escolher entre essas causas sem telemetria interna de cada fonte. O volume exibido do livro não garante a disponibilidade dessas seis velas.

O [teste específico](https://github.com/julenosinger/BalancaProtocol/actions/runs/51955241719) reproduziu as duas negativas, com intervalo de 800 ms e encerramento após a segunda. Em seguida consultou apenas a fonte pública de candles. As seis coletas feitas entre 953 ms antes e 10.003 ms depois das 13:37 UTC receberam HTTP 200 com séries válidas em 158 a 197 ms, inclusive a de 101 ms após a virada. Isso comprova disponibilidade naquele instante, sem comprovar disponibilidade contínua de cada conexão dos signatários. Não há justificativa para aceitar uma vela antiga ou presumir volatilidade zero.

[Revisão no Overview](automation/evidence/phase237b/after-overview-sell-review.jpg) · [Recusa no Overview](automation/evidence/phase237b/after-overview-sell-rejection.jpg) · [Revisão em Trading](automation/evidence/phase237b/after-trading-sell-review.jpg) · [Recusa em Trading](automation/evidence/phase237b/after-trading-sell-rejection.jpg)

## Verificação repetida no mesmo código

Na [segunda execução completa das verificações públicas](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160634918915) todos os passos passaram. Mantivemos a execução anterior e as mensagens de erro no arquivo de evidência. As consultas de Kinetiq e PublicNode coincidiram também no bloco 31.868.882, com os saldos, allowances e reservas da tabela de controle inalterados. Na Testnet o bloco 38.390.511 continuava pausado. A nova cotação para o endereço sem função administrativa trouxe quatro assinaturas válidas no bloco de referência 31.870.959.

| Tela e adaptador | Solicitação | Tempo após o clique | Folga na entrega | Transmissões |
|---|---|---:|---:|---:|
| Overview, Rabby | swapAtomic, 0,001 WHYPE | 947 ms | 10.847 ms | 0 |
| Trading, MetaMask | swapAtomic, 0,001 WHYPE | 1.701 ms | 8.864 ms | 0 |
| Overview móvel, Rabby | approve de 0,071293 USDC | 5.652 ms | Aprovação sem prova na carteira | 0 |

A entrada de 0,074 USDC era o orçamento. Somente o custo assinado de 0,071293 USDC chegou à aprovação. A etapa posterior de compra com swapAtomic foi exercitada no teste contratual e no laboratório. A ausência de autorização real em USDC impede demonstrar essa compra na extensão do titular sem sua participação.

A segunda rodada de simulações reproduziu venda de 0,001 WHYPE por 0,069624 USDC e compra de 0,001 WHYPE por 0,070615 USDC nos blocos de prova 31.871.241 e 31.871.441. Para cada uma, houve quatro assinaturas e zero transmissões. Cada preço pertence à sua própria observação. A conferência de compradores e vendedores com uma extensão física continua em aberto.

[Revisão da aprovação de USDC](automation/evidence/phase237b/after-overview-buy-review.jpg) · [Rejeição intencional](automation/evidence/phase237b/after-overview-buy-rejection.jpg)

## Validação pela extensão do titular

1. Abrir o [Preview Mainnet](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/overview) no navegador com a extensão escolhida. Usar Elysium 99901. Conferir conta, saldo de HYPE para gas, tokens e domínio. Nunca informar chave nem frase de recuperação.
2. Para testar a venda, selecionar WHYPE → USDC, digitar 0,001 WHYPE e abrir a revisão. Se a autorização atual continuar em 0,003 WHYPE, o aplicativo deve mostrar Swap. Não aceitar uma nova aprovação de WHYPE para esse caso.
3. Ler a entrada, o mínimo de USDC, as taxas e os limites antes do clique. Aceitar apenas se os valores forem adequados ao titular. Usar **Confirmar swap** com prova válida ou **Renovar nos limites e abrir carteira**. Se o valor piorar, ler os campos alterados antes de decidir. Não insistir em operação sem tempo de análise.
4. Na extensão, verificar rede, conta, destino `0xC80648b76312C2F0D8867811e0a4488F6CA001F6`, método swapAtomic e valor nativo zero. A assinatura ainda precisa de tempo para inclusão. Se a janela expirar ou o pedido divergir da revisão, rejeitar. Transação enviada perto do vencimento pode reverter e gastar gas. Não repetir se a extensão estiver aberta ou a transmissão for incerta.
5. Se decidir transmitir, aguardar o hash e consultar [Activity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/activity). Conferir o recibo e a finalidade antes de inverter a direção. Registrar o valor efetivo, gas usado, preço efetivo, evento de swap, saldos, allowance e reservas antes e depois.
6. Para testar a compra, selecionar USDC → WHYPE. Definir o orçamento pela cotação atual para a saída desejada. Os 0,074 USDC do teste são históricos. Conferir o custo exato. Se a allowance for insuficiente, o destino da aprovação deve ser o USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` e o spender a AMM indicada acima. Autorizar somente o necessário. Após a inclusão, aguardar a revisão automática separada e repetir os controles de confirmação e recibo. Se o novo custo exceder a autorização, não repetir a aprovação às cegas.
7. Para auditoria posterior, fornecer somente os dois hashes públicos de swap e, se houver, o hash separado da aprovação. Um comprovante de aprovação não substitui o evento de swap.

**Sem liquidação atribuída à fase.** A comprovação financeira exige as operações voluntárias do titular, recibos com sucesso e finalidade, eventos compatíveis e conferência das alterações efetivas nas duas direções.
