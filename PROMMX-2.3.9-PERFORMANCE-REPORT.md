# PROMMX 2.3.9 · Desempenho e limites da amostra

A fase anterior reportou 11.946 ms de mediana e 17.529 ms de p95 para preparar a venda direta, 6.478 ms de mediana para provas, 1.644 ms para saldo e cerca de 824 ms até a carteira em clique imediato. A nova rota separa revisão, assinatura, prova e inclusão. As medições abaixo não constituem uma comparação estatística entre ambientes equivalentes.

## Serviços reais

Valores em milissegundos. Percentis por ordem crescente e posto superior, sem interpolação. Amostras pequenas não sustentam promessa de nível de serviço.

| Etapa | n | p50 | p95 | p99 | Máximo | Êxito da rodada |
|---|---:|---:|---:|---:|---:|---|
| Conexão até saldo legível | 2 | 1648 | 1730 | 1730 | 1730 | 2/2 |
| Digitação até VWAP com livro já disponível | 2 | 14 | 15 | 15 | 15 | 2/2 |
| Abrir revisão informativa | 2 | 61 | 61 | 61 | 61 | 2/2 |
| Obter livro pela API 239 | 4 | 1841 | 2568 | 2568 | 2568 | 4/4 com livro recente |
| Provas de quatro papéis na Mainnet | 2 | 5633 | 5653 | 5653 | 5653 | 2/2 na rodada de interoperabilidade |

[Chromium publicado](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003632742), [leituras paralelas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003632758) e [provas reais](https://github.com/julenosinger/BalancaProtocol/actions/runs/51998918810). A UI usou adaptadores de leitura. O saldo medido corresponde ao primeiro valor de WHYPE exibido. Este tempo não assegura que todos os saldos já estavam conferidos. Uma leitura fria da API excedeu 1 s em três das quatro consultas. Não prometer cotação em 1 s a frio.

A primeira rodada de encaminhamento entre Workers falhou nas quatro amostras com HTTP 503. O vínculo público de leitura restaurou as respostas. Houve erros parciais RPC_REJECTED e RPC_THROTTLED mesmo quando havia livro. O livro não comprova margem, aprovação nem capacidade de execução. As provas de venda e compra chegaram com 9.411 e 9.978 ms restantes no pacote. Uma tentativa anterior de interoperabilidade encontrou HYPER_RPC_UNAVAILABLE e uma tentativa inicial de fork recebeu UNVERIFIED_ACCOUNT. As taxas na tabela são de rodadas identificadas, não disponibilidade histórica. As APIs privadas não expõem medições reais por papel ao chamador.

## Sistema isolado

[Execução da matriz](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198288). Vinte operações, dez por perfil. Usuários simultâneos, Chrome, HTTP em loopback, Node 24, SQLite, Miniflare, Anvil e V5. Dez aprovações necessárias, dez allowances suficientes. Todas terminaram com evento e recibo local conferidos. Não foram abatidos os atrasos de fila. As esperas da carteira são medidas isoladamente. O intervalo até a verificação inclui polling e mineração local, sem equivalência com a finalidade pública.

| Etapa em ms | n | p50 | p95 | p99 | Máximo |
|---|---:|---:|---:|---:|---:|
| Primeiro modal | 20 | 399 | 524 | 607 | 607 |
| Primeiro modal de aprovação | 10 | 406 | 607 | 607 | 607 |
| Revisão com allowance suficiente | 10 | 295 | 514 | 514 | 514 |
| Confirmação até chamada EIP-712 | 20 | 42 | 102 | 107 | 107 |
| Decisão programada na carteira | 20 | 29999 | 120000 | 120001 | 120001 |
| Prova completa | 20 | 2015 | 2304 | 2717 | 2717 |
| Admissão até hash persistido e envio reconhecido | 20 | 2655 | 5216 | 5685 | 5685 |
| Hash até confirmação no navegador | 20 | 1135 | 1361 | 1698 | 1698 |
| Admissão até confirmação no navegador | 20 | 3515 | 6896 | 6914 | 6914 |

| Papel e método em ms | n | p50 | p95 | p99 | Máximo |
|---|---:|---:|---:|---:|---:|
| witness observe | 20 | 2 | 141 | 219 | 219 |
| witness seal | 20 | 156 | 218 | 576 | 576 |
| reconciler observe | 20 | 7 | 18 | 168 | 168 |
| reconciler seal | 20 | 137 | 266 | 576 | 576 |
| reporter observe | 20 | 7 | 18 | 167 | 167 |
| reporter seal | 20 | 186 | 265 | 650 | 650 |
| verifier observe | 20 | 7 | 18 | 167 | 167 |
| verifier seal | 20 | 186 | 266 | 637 | 637 |

A coleta do laboratório usa uma amostra controlada de mercado. Os tempos por papel medem o processamento local de observe e seal. Os papéis trabalham em paralelo. As chamadas de wallet em 120 s duraram 120.000, 120.000, 120.000 e 120.001 ms. O tempo do titular não consumiu provas geradas antecipadamente. Cada prova foi pedida após a assinatura.

Não existe amostra de inclusão, finalidade, fila sustentada ou custo por liquidação do executor na rede pública. A operação no fork mantém um cabeçalho histórico fixo. A duração do teste Forge não é uma estimativa de latência da blockchain. As metas de produção e de extensão real permanecem abertas. Dados por observação em [local-browser.json](evidence/prommx239/local-browser.json) e [public-preview.json](evidence/prommx239/public-preview.json).
