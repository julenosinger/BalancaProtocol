# Desempenho no Preview · 2.3.7B

## Decisão operacional

Na versão 17 a mediana da preparação da venda foi de 11,73 s e o p95 de 13,06 s. Três das cinco vendas ficaram dentro da referência de 12 s. O p95 anterior foi 15,50 s. O tempo da leitura da allowance depois do pré-carregamento caiu de 343 ms para 0 ms na resolução do medidor, sem eliminar a revalidação antes da carteira. Não houve queda geral nas latências. Estas amostras são pequenas e foram coletadas em horários e condições de rede diferentes.

| Meta | Resultado observado na versão 17 |
|---|---|
| Saldos até 2 s | 10/10, máximo 1,896 s desde o clique de conexão com provedor de teste que responde sem decisão humana |
| Indicação até 2 s | 10/10, máximo 9 ms com mercado já carregado. Não mede a primeira carga da página |
| Aprovação até 5 s | 0/5 na compra com USDC, 10,480 a 13,912 s. Sem amostra pública de aprovação com venda de entrada fixa nesta série |
| Provas até 10 s | 14/14 rodadas concluídas em até 6,614 s |
| Venda até 12 s | 3/5. A validação da assinatura e a simulação ainda ocupam parte da vida da ordem |
| Ação direta com prova válida até 3 s | 3/3 em 719 a 1.734 ms. Não se aplica ao botão de renovação nem à aprovação |
| Carteira com 60 s para confirmar | 0/5. A janela de inclusão na entrega variou de 7,552 a 11,233 s. O processamento e a inclusão em bloco também consomem esse tempo |

## Comparação

[Amostras anteriores](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403908) e [amostras publicadas](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862524). São dez sessões de Chromium por versão, cinco por direção no mesmo Preview de Mainnet. A venda usa 0,001 WHYPE com allowance suficiente. A compra começa com orçamento de 0,074 USDC e pede aprovação ERC-20 exata. Cada sessão para na primeira solicitação financeira, interceptada com rejeição 4001. Não mede processamento da extensão ou finalidade.

As durações são milissegundos inteiros. As quatro últimas linhas são contagens por sessão. O percentil é o valor ordenado na posição de teto de p × n. Com n menor que 20 o p95 coincide com o máximo. Um traço indica falta de medição. As etapas podem se sobrepor. A contagem por etapa inclui novas revisões e renovações.

| Medição | n antes | p50 | p95 | máx. | n depois | p50 | p95 | máx. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Conexão até três saldos | 10 | 1.737 | 1.778 | 1.778 | 10 | 1.829 | 1.896 | 1.896 |
| Digitação até indicação com mercado carregado | 10 | 5 | 14 | 14 | 10 | 4 | 9 | 9 |
| Revisar até modal de venda | 5 | 11.549 | 15.496 | 15.496 | 5 | 11.730 | 13.063 | 13.063 |
| Revisar compra até aprovação USDC | 5 | 11.464 | 12.213 | 12.213 | 5 | 12.250 | 13.912 | 13.912 |
| Carregar estado em segundo plano | 10 | 4.385 | 4.540 | 4.540 | 10 | 3.888 | 4.903 | 4.903 |
| Leitura de allowance na venda após prefetch | 5 | 343 | 348 | 348 | 5 | 0 | 0 | 0 |
| Estado de bloco verificado | 17 | 4.402 | 5.330 | 5.330 | 18 | 4.674 | 6.217 | 6.217 |
| Geração de provas com retentativas | 13 | 5.104 | 9.009 | 9.009 | 14 | 5.901 | 6.614 | 6.614 |
| HTTP de prova com quatro assinaturas | 13 | 5.103 | 5.673 | 5.673 | 14 | 5.901 | 6.613 | 6.613 |
| Verificar prova e cotação | 13 | 1.194 | 1.353 | 1.353 | 14 | 1.443 | 1.831 | 1.831 |
| Simulação da venda | 8 | 1.625 | 1.665 | 1.665 | 9 | 1.775 | 1.825 | 1.825 |
| Simulação de aprovação | 5 | 1.644 | 1.649 | 1.649 | 5 | 1.785 | 1.827 | 1.827 |
| Novo estado para confirmar aprovação | 5 | 4.576 | 5.013 | 5.013 | 5 | 5.633 | 6.033 | 6.033 |
| Espera por reserva | 3 | 6.868 | 7.627 | 7.627 | 4 | 0 | 7.386 | 7.386 |
| Renovação completa | 3 | 14.695 | 14.961 | 14.961 | 4 | 14.634 | 15.232 | 15.232 |
| Primeiro clique até resposta na venda | 5 | 12.581 | 15.334 | 15.334 | 5 | 15.947 | 16.715 | 16.715 |
| Último clique até provedor, todas as vendas | 5 | 1.011 | 1.043 | 1.043 | 5 | 1.734 | 16.707 | 16.707 |
| Confirmação direta com prova válida | 2 | 1.015 | 1.043 | 1.043 | 3 | 1.453 | 1.734 | 1.734 |
| Confirmar aprovação até provedor | 5 | 6.231 | 6.665 | 6.665 | 5 | 8.186 | 8.971 | 8.971 |
| Evidência restante no modal | 8 | 6.870 | 7.681 | 7.681 | 7 | 6.029 | 6.996 | 6.996 |
| Inclusão restante no modal | — | — | — | — | 7 | 10.077 | 12.298 | 12.298 |
| Inclusão restante na entrega | — | — | — | — | 5 | 8.149 | 11.233 | 11.233 |
| Evidência restante na entrega | — | — | — | — | 5 | 3.149 | 6.233 | 6.233 |
| Requisições com elysium na URL até o pedido | 10 | 45 | 62 | 62 | 10 | 56 | 78 | 78 |
| Métodos JSON-RPC até o pedido | — | — | — | — | 10 | 154 | 210 | 210 |
| Leituras RPC adicionais pelo adaptador | — | — | — | — | 10 | 1 | 1 | 1 |
| Métodos entre o último clique e o pedido | — | — | — | — | 10 | 42 | 92 | 92 |

As duas versões chegaram ao adaptador em 10/10 sessões, com cinco pedidos de swap e cinco de aprovação. Nenhum envio duplicado. Nenhum recibo gerado. A versão anterior teve três atualizações materiais, uma tentativa HTTP 409 com STALE_CANDLES e recuperação. Na nova versão houve quatro renovações de venda e duas revisões por piora de preço. As 14 respostas do coordenador trouxeram quatro assinaturas cada. A diferença de carga e duração impede atribuir a variação entre esses conjuntos apenas às mudanças de código.

## Separação das esperas

A primeira coluna está em segundos. As demais durações estão em ms. Uma folga negativa significa que a prova anterior já não servia no primeiro clique. A coluna do último clique inclui a renovação quando ela pôde seguir nos termos existentes. Quando houve mudança material, o último clique é a aceitação separada dos novos termos. O tempo de espera humana não entra na duração da preparação.

| Leitura (s) | Preparação | Folga no primeiro clique | Renovação | Caminho | Último clique até carteira | Folga na entrega | Espera na carteira |
|---:|---:|---:|---:|---|---:|---:|---:|
| 0 | 12.996 | 9.854 | — | Direta | 1.734 | 8.149 | 0 |
| 5 | 10.963 | 6.387 | 15.052 | Renovação aceita | 16.707 | 10.695 | 5.000 |
| 15 | 11.730 | -5.027 | 15.232 | Mudança material | 1.453 | 7.552 | 15.000 |
| 30 | 10.614 | -17.755 | 14.634 | Renovação aceita | 16.480 | 7.780 | 30.000 |
| 60 | 13.063 | -49.980 | 11.675 | Mudança material | 719 | 11.233 | 60.000 |

Aos 15 s e 60 s, o mínimo a receber diminuiu de 0,069448 para 0,069440 USDC e de 0,069422 para 0,069390 USDC, respectivamente. O teste aceitou cada mudança separadamente em um ambiente sem assinatura. Após 15 s ou mais de espera na carteira, o tempo disponível observado já teria acabado. O alerta de incerteza de envio aos 60 s não é um recibo. Os ensaios de 0, 5, 15, 30 e 60 s com contratos isolados estão no [relatório de execução](PROMMX-2.3.7B-SWAP-EXECUTION.md).

## Onde o tempo é gasto

- A consulta antecipada começa durante a digitação. A série aguarda 1,2 s após o preenchimento antes de pedir revisão. O bloco canônico é revalidado enquanto os quatro signatários trabalham. Para os termos já verificados, os três cliques diretos custaram oito métodos JSON-RPC por clique, sem repetir a assinatura.
- O débito exato em USDC depende do preço assinado. O pedido de aprovação da compra inclui esse custo. A confirmação revalida o estado, incluindo saldo, autorização, gas, nonce e simulação. A leitura completa de confirmação teve mediana de 5,633 s. Não ampliamos a aprovação ao orçamento total para ganhar tempo.
- A reserva anterior retardou a rodada dos 5 s em até 7,386 s, parcialmente sobrepostos ao novo estado. O restante vem das leituras de bloco, cotação, verificação e simulação. A telemetria do navegador não identifica a duração interna de cada signatário. Uma renovação não é um clique direto.
- A versão anterior contava requisições concluídas com elysium na URL. A nova tira a amostra na entrega e também conta métodos individuais em lotes JSON-RPC iniciados pelo navegador e leituras RPC do provedor. Não são contagens de chamadas internas dos servidores. O carregamento periódico de preço e histórico continua durante a leitura. As pausas anteriores foram de 250 a 8.200 ms. As novas chegam a 60 s, portanto a contagem bruta maior requer essa ressalva.

Dados por tentativa em `depois/latencia.json`, agregados em `depois/estatisticas.json` e código em [swap-latency.browser.cjs](automation/test/swap-latency.browser.cjs). O fechamento dos objetivos de rapidez da aprovação, do p95 da venda e da janela humana na extensão continua pendente.

## Controle fora da amostra

O ensaio complementar de carteiras não entra nos percentis acima. Na [primeira passagem](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160632370737) houve dois pedidos em três cenários. Faltaram candles no terceiro. Na [repetição integral](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160634918915) os três chegaram ao adaptador. O total descritivo dessas duas passagens é 5/6. Não se extrapola a disponibilidade com esse número. Não houve transmissão em nenhum caso.
