# PROMMX 2.3.9 · Implantação na Elysium Mainnet

Em 26 de dezembro de 2026 às 20h55min57s de Brasília, o bloco 32.100.020 incluiu a criação de IntentSettlement239. A implantação não gera aprovação de tokens nem ativa um serviço de liquidação por si só. Nenhuma transação desta entrega foi enviada à Testnet.

## Evidência da criação

| Campo | Resultado |
| --- | --- |
| Rede | Elysium Mainnet 99901 |
| [Transação](https://elysium.kinetiq.xyz/tx/0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397) | `0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397` |
| Bloco | `0xc9030f6a38f67b5ae7ba417af3cd382dbcbf9824dbe117e78f4e44358b3a78dd` |
| Origem | `0x228DD6CfE98D736B2EF5e21e3E9e520528549822`, nonce 20 |
| IntentSettlement239 | `0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633` |
| Implementação Trader239 | `0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797` |
| AtomicAMM V5 | `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` |
| Keccak-256 da criação | `0xa547a1f423b67e1490ead82c27415b1a6ae05713f3510a131bf7f01eb364b7e1` |
| Keccak-256 do contrato | `0x3b4951e65030bcef28a76ca7064bfc37cb5d1252ca320b3c3fe4755708a4d524` |
| Keccak-256 de Trader239 | `0x4cdc654fe92ebc6a999965b93031c0e9bf813c44be2932e09c30025b823e17c8` |
| Recibo | Sucesso, criação sem destinatário, valor zero, 0 logs |

As leituras da Kinetiq e do PublicNode confirmaram o mesmo recibo e os vínculos de pool, implementação e fábrica. A Kinetiq confirmou nos blocos 32.100.019 e 32.100.020 os mesmos saldos contábeis de 0,01 WHYPE e 0,70 USDC, revisão 8, sequência 1, mercado aberto e margem mínima de 10 USDC. O PublicNode restringiu o estado histórico. As duas fontes confirmaram os mesmos saldos depois da inclusão. O construtor consulta o mercado e cria Trader239. Nenhuma ação de margem foi solicitada. A posição e a margem externas não são saldos dentro do roteador.

## Diferença entre a solicitação e a assinatura

| Parâmetro | Preparado | Registrado na rede |
| --- | ---: | ---: |
| Gas limite | 3.760.862 | 4.905.467 |
| Taxa máxima em wei | 1.000.000.000 | 716.100.000 |
| Prioridade em wei | 0 | 1.000.000 |
| Máximo em HYPE | 0,003760862 | 0,0035128049187 |

**O envelope assinado divergiu em três campos.** O controle original sinalizou a divergência. O conteúdo de criação e o valor coincidiram. O custo efetivo foi de 3.243.400 × 501.200.000 = 1.625.592.080.000.000 wei, ou **0,00162559208 HYPE**. O máximo financeiro foi preservado. O verificador de recibo registra essa exceção apenas para o hash incluído. A página de implantação foi encerrada e não solicita outra transação. A configuração do pagador de gas não implica autorização financeira.

## Revisão técnica

Um segundo agente revisor, sem manipular credenciais ou alterar o código, conferiu a derivação dos endereços CREATE, o conteúdo de criação, o teto e a passagem para a carteira. Nenhum impedimento à criação isolada foi encontrado. Permanece pendente uma auditoria por empresa externa.

- [Fonte Solidity revisada](https://github.com/julenosinger/BalancaProtocol/blob/2c9f1ab876b4eb2db152ac651f44034e4aa2c951/automation/v5/src/IntentSettlement239.sol) com domínio EIP-712 vinculado à rede e ao contrato, ECDSA para contas sem código e verificação ERC-1271 na execução para contas com código.
- O beneficiário é o titular. A autorização limita entrada total, saída mínima, taxa do pool, taxa do executor, direção, prazo, nonce do titular e nonce do adaptador. O contrato bloqueia reentrância e verifica devolução e saldos. O adaptador por titular zera a autorização ao AMM após uso.
- Qualquer remetente pode submeter uma autorização válida com as quatro provas. A regra de permissão do contrato não substitui saldo, autorização do titular, liquidez, controles de risco ou validade das provas. A compatibilidade de cada carteira depende de suportar as chamadas e o formato de assinatura pedidos.
- Uma assinatura pode ser executada por outro remetente até expirar ou ser cancelada na rede. Uma recusa do executor não cancela a assinatura. O cancelamento compete com uma liquidação já em trânsito.
- [35 testes do contrato](https://github.com/julenosinger/BalancaProtocol/actions/runs/52024923880) e [conferência dos bytes em dois RPCs](https://github.com/julenosinger/BalancaProtocol/actions/runs/52025264261). O [fork anterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52023479872) cobre o mercado e os limites econômicos. Ele antecede o suporte ERC-1271.
- [Carteira de contrato, compra, venda, revogação e cancelamento](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027930027), [recusas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027930013), [recuperação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027930051) e [regressões V5](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027930154).
- [Recibo incluído e divergência original](https://github.com/julenosinger/BalancaProtocol/actions/runs/52028528187). O verificador consulta o marcador finalized separadamente. Vários blocos de confirmação não satisfazem essa condição por si só.

## Medições de desempenho

Os percentis usam o método do posto mais próximo. Valores em milissegundos. Nas amostras pequenas os dois percentis superiores correspondem ao máximo observado. O arquivo [performance-results.json](./performance-results.json) separa as populações, as tentativas sem sucesso e os resultados ausentes.

| Medição | Ambiente | Amostras | p50 | p95 | p99 | Meta |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Três saldos após conectar | RPC público, Chromium | 8 | 1058 | 1265 | 1265 | 2000 |
| Cotação com mercado já carregado | RPC público, Chromium | 8 | 14 | 53 | 53 | 1000 |
| Abrir a primeira revisão | Local 99901 | 10 | 389 | 510 | 510 | 2000 |
| Clique até pedido de aprovação | Local 99901 | 5 | 124 | 175 | 175 | 2000 |
| Clique até pedido de assinatura | Local 99901 | 10 | 36 | 121 | 121 | 2000 |
| Consentimento até fim das provas | Local 99901 | 10 | 2367 | 4502 | 4502 | 5000 |
| Provas até início do envio | Local 99901 | 10 | 30 | 33 | 33 | 2000 |
| Envio até primeira inclusão observada | Local 99901 | 10 | 43 | 44 | 44 | — |
| Inclusão até finalidade observada pelo executor | Local 99901 | 10 | 3941 | 3960 | 3960 | — |
| Revisão até retorno final ao usuário | Local 99901 | 10 | 33287 | 126321 | 126321 | — |
| Geração bem-sucedida dentro do coordenador existente | Mainnet, 24 h | 357 | 6473 | 9983 | 10293 | 5000 |

As [oito leituras reais](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027544600) usam uma conta pública apresentada por uma extensão simulada. O relógio dos saldos começa na conexão com a tela pronta. O tempo de navegação não está incluído. Os [dez casos completos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52027930017/job/160867183573) usam Anvil local, observações de teste e espera de 5, 15, 30, 60 ou 120 segundos na carteira. O navegador e o executor observam o recibo de forma independente. A mineração local avança artificialmente e o intervalo de consulta influencia a finalidade observada.

A consulta de 24 horas encerrada em 26/12 às 20h52min59s de Brasília encontrou 415 solicitações ao coordenador existente. Houve 357 respostas com provas, das quais 296 excederam 5 segundos, e 58 recusas ou falhas. A meta de 5 segundos ainda não se comprovou na Mainnet. A medição interna não inclui todo o caminho a partir do consentimento. Não há amostra de swap real por este roteador durante o ensaio.

A preparação antecipada usa somente informações públicas. Uma leitura reaproveitada na abertura deve conferir com rede, versão, titular, direção, provedor e bloco canônico atual. A próxima coleta respeita a última observação do mandato. Nenhum pedido de carteira é repetido automaticamente. A fila armazena o hash antes de transmitir, separa inclusão de finalidade e acompanha o recibo sem retransmitir uma tentativa incerta. Uma nova tentativa de prova continua sujeita aos mesmos limites de preço, saldo, nonce, autorização e vencimento.

Os indicadores locais da interface podem ser consultados por `window.prommxSwapLatency()` no build 239. O relatório do executor usa `node automation/activation239/metrics.cjs CAMINHO_DO_BANCO` em modo de leitura. Não retorna assinaturas nem dados das ordens.

## Finalidade e executor

Às 21h27 de Brasília, o último bloco finalizado ainda era 32.093.044. Às 21h32 as duas fontes já informavam 32.109.197, acima do bloco de criação 32.100.020. A [verificação dupla do recibo](https://github.com/julenosinger/BalancaProtocol/actions/runs/52029237582/job/160880248754) confirmou novamente a inclusão, os códigos e os saldos. O intervalo até a observação foi de cerca de 36 minutos. O instante exato da mudança de finalidade entre as duas consultas é desconhecido.

A [página do recibo](https://prommx-239-deploy-mainnet.julenosinger.workers.dev/) substituiu o formulário de criação. O teste em navegador confirmou que a página encerrou o acesso à carteira.

O pagador de gas dedicado da rede 99901 é `0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66`. O [módulo de identidade](https://github.com/julenosinger/BalancaProtocol/actions/runs/52032198262) responde 404 por HTTP e não possui API de assinatura. A conferência do serviço privado mostrou dois vínculos de configuração, sem subdomínio, prévia ou agendamento ativo. Nenhum dado de acesso entra no pacote. A criação da identidade não financiou o endereço e não concedeu funções do V5.

### Pendências para a operação pública

- Definir a origem de gas independente da Treasury, a política de remuneração do executor e os limites por ordem e de exposição acumulada. Não utilizar saldo, margem ou reservas do pool para essa finalidade.
- Autorizar separadamente a operação financeira do pagador de gas e o lançamento da rota de execução. As taxas de laboratório não são parâmetros econômicos da Mainnet.
- Ligar o serviço de fila persistente ao assinador restrito e ao quórum contínuo. A assinatura deve ser exclusiva de execute no contrato acima, com duas simulações, limites e proteção contra reenvio. Habilitar a rota de 99901 somente depois de validar a configuração e a cobertura do gas.
- Medir novamente o caminho completo após a primeira ordem econômica válida. A conta do titular controla a aprovação de seu token e a assinatura da intenção. Não há uma autorização para negociar em nome do titular nesta implantação.
