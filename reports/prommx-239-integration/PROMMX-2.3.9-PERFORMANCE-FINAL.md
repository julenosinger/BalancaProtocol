# Desempenho medido na Mainnet

O [Chrome da versão publicada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138851370) abriu quatro páginas novas, duas a 1.440 px e duas a 390 px. O relógio de cotação começou no evento de entrada e terminou no primeiro quadro que mostrou um valor numérico novo em You receive. A primeira cotação de cada aba pode se beneficiar de leituras válidas na infraestrutura compartilhada. O teste utilizou páginas desconectadas sem interceptar carteiras. Os saldos medem duas consultas ERC-20 em paralelo para o titular público nos dois RPCs com confirmação de rede. Não incluem o tempo da extensão ou a renderização após conectar.

A [amostra anterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138487208) registrou 2.144, 298, 2.473 e 5.790 ms nas primeiras cotações. Antecipar a leitura pública das taxas na navegação resultou em 2.103, 383, 2.220 e 825 ms na segunda amostra. As condições de rede variam. A amostra não permite atribuir toda a diferença à alteração.

## Tempos em milissegundos

| Etapa | n | p50 | p95 | p99 | Falhas | Acima da meta |
|---|---:|---:|---:|---:|---:|---:|
| Primeira cotação no Chrome | 4 | 825 | 2220 | 2220 | 0 | 2 |
| Edição posterior | 8 | 1 | 1 | 1 | 0 | 0 |
| Leitura dos dois saldos nos dois RPCs | 4 | 397 | 399 | 399 | 0 | 0 |
| Resposta da tabela de taxas no serviço privado | 5 | 79 | 1653 | 1653 | 0 | — |
| Entrada na fila até o início | 2 | 396 | 554 | 554 | 0 | — |
| Verificações antes das provas | 2 | 1029 | 1638 | 1638 | 0 | — |
| Quatro provas | 2 | 6480 | 6627 | 6627 | 0 | 2 |
| Provas válidas até o início do envio | 2 | 208 | 277 | 277 | 0 | 0 |
| Início do envio até resposta RPC | 2 | 339 | 385 | 385 | 0 | — |
| Resposta RPC até inclusão observada | 2 | 1317 | 1329 | 1329 | 0 | — |
| Início do envio até inclusão observada | 2 | 1656 | 1714 | 1714 | 0 | — |
| Consentimento registrado até inclusão | 2 | 9974 | 10605 | 10605 | 0 | — |
| Inclusão até confirmação de finalidade | 2 | 2725228 | 2781111 | 2781111 | 0 | — |
| Consentimento registrado até finalidade | 2 | 2735202 | 2791716 | 2791716 | 0 | — |

Percentis por posto mais próximo. Com duas operações, p50 é a mais rápida e p95 e p99 correspondem à mais lenta. Os tempos não representam um teste de carga. As faixas cumulativas da tabela se sobrepõem e não devem ser somadas. A tabela de taxas se refere a cinco consultas privadas, das quais quatro reutilizaram dados válidos. O endpoint privado de taxas foi medido antes da alteração de navegação.

## Fluxo financeiro

| Etapa | Venda | Compra |
|---|---:|---:|
| Provas | 6,480 s | 6,627 s |
| Provas até envio | 0,277 s | 0,208 s |
| Envio até inclusão observada | 1,656 s | 1,714 s |
| Consentimento até inclusão | 10,605 s | 9,974 s |
| Inclusão até finalidade observada | 46 min 21,111 s | 45 min 25,228 s |
| Consentimento até finalidade | 46 min 31,716 s | 45 min 35,202 s |

O relógio de consentimento começou quando o serviço recebeu a assinatura do intent. A finalidade foi apurada por consultas periódicas e inclui a latência dessa observação. A venda e a compra utilizaram autorizações já existentes em carteiras privadas. Não há medição financeira de abertura de revisão, chamada de aprovação, pedido de assinatura na extensão ou tempo de resposta humana. Não registrar esses tempos como zero.

As duas operações autorizadas completaram o fluxo sem falhas. Houve quatro recusas de intents anteriores, sem transmissão, fora da amostra. O primeiro diagnóstico de compra e uma execução independente de leitura de recibos falharam antes de verificações subsequentes bem-sucedidas. Duas primeiras cotações ultrapassaram 1 s e as duas coletas excederam 5 s. A meta de 2 s entre provas e envio foi cumprida.
