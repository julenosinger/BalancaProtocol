# PROMMX 2.3.8 · Desempenho do Preview

As medições usam o site publicado, Chrome em runners Linux, Elysium e fontes reais de mercado. O endereço de leitura é público. O adaptador EIP-1193 recusa o envio. Não há tempo de assinatura de uma extensão física, transmissão, inclusão ou finalidade de uma transação do usuário. Eles estão ausentes da amostra, não foram medidos como zero.

## Método

- Versão 19 em [Actions 51976472504](https://github.com/julenosinger/BalancaProtocol/actions/runs/51976472504), versão 20 em [Actions 51979153328](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979153328) e versão 21 em [Actions 51983714638](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983714638). A execução final verificou a identidade do leitor por HTTPS antes de abrir as sessões.
- Dez contextos por série na Mainnet. Venda de 0,001 WHYPE e compra com orçamento de 0,074 USDC. Esperas programadas de 0, 5, 15, 30 e 60 segundos entre a revisão e o clique. Em vendas, espera adicional no adaptador, seguida de rejeição. O teste de 120 s usa o exercício local de duração real em [Actions 51979153297](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979153297).
- Uma compra com allowance zerada mede a chegada à aprovação. A venda mede a chegada ao swap. A cotação indicativa começa no evento de entrada com o livro já carregado. Essa latência não equivale à navegação a frio.
- A preparação começa ao clicar na revisão e termina no primeiro botão válido. O cronômetro do último clique termina na chamada interceptada. Quando os termos mudam, o último clique ocorre após novo consentimento. As renovações e a primeira espera aparecem separadamente. Etapas sobrepostas não devem ser somadas.
- A linha de chamada imediata exige venda com atraso zero, uma única coleta e sem outra revisão. Com apenas um caso por série, esse tempo não demonstra um percentil populacional. Os percentis usam o método de posto mais próximo. As amostras são pequenas, dependem da região e não bastam para certificar um SLA.
- Cada célula exibe **n / p50 / p95 / p99 / máximo**. Os tempos estão em ms e as três últimas linhas são contagens. Uma observação ausente fica fora do percentil e permanece no denominador de sucesso. O contador de envelopes registra fetch para URLs contendo elysium. O contador de métodos conta itens JSON-RPC observados no navegador, inclusive as leituras em segundo plano. Não mede chamadas internas dos serviços privados.

## Medições da Mainnet

| Etapa | V19 | V20 | V21 |
| --- | --- | --- | --- |
| Intervalo até exibir saldos | 10 / 1976 / 2228 / 2228 / 2228 | 10 / 1413 / 1465 / 1465 / 1465 | 10 / 1644 / 1990 / 1990 / 1990 |
| Cotação indicativa | 10 / 4 / 8 / 8 / 8 | 10 / 5 / 13 / 13 / 13 | 10 / 3 / 16 / 16 / 16 |
| Preparação da venda | 5 / 12663 / 14063 / 14063 / 14063 | 5 / 10345 / 11549 / 11549 / 11549 | 5 / 11946 / 17529 / 17529 / 17529 |
| Compra até revisão da aprovação | 5 / 11946 / 16030 / 16030 / 16030 | 5 / 9948 / 16279 / 16279 / 16279 | 5 / 11696 / 12463 / 12463 / 12463 |
| Aprovação após a cotação | 5 / 1672 / 1840 / 1840 / 1840 | 5 / 694 / 718 / 718 / 718 | 5 / 787 / 800 / 800 / 800 |
| Provas HTTP válidas | 14 / 6100 / 6612 / 6612 / 6612 | 14 / 5534 / 6852 / 6852 / 6852 | 14 / 6478 / 7245 / 7245 / 7245 |
| Verificação das provas | 14 / 992 / 1845 / 1845 / 1845 | 14 / 695 / 722 / 722 / 722 | 14 / 794 / 809 / 809 / 809 |
| Simulação do swap | 9 / 1438 / 1827 / 1827 / 1827 | 9 / 724 / 765 / 765 / 765 | 9 / 820 / 824 / 824 / 824 |
| Snapshot RPC | 19 / 4065 / 6471 / 6471 / 6471 | 18 / 3954 / 4118 / 4118 / 4118 | 18 / 4487 / 4692 / 4692 / 4692 |
| Preparação antecipada | 10 / 3709 / 5072 / 5072 / 5072 | 10 / 4030 / 4204 / 4204 / 4204 | 10 / 4601 / 4798 / 4798 / 4798 |
| Reserva anterior | 4 / 0 / 7530 / 7530 / 7530 | 4 / 0 / 8453 / 8453 / 8453 | 4 / 0 / 7739 / 7739 / 7739 |
| Virada do minuto | 0 / — / — / — / — | 3 / 6266 / 7083 / 7083 / 7083 | 1 / 5308 / 5308 / 5308 / 5308 |
| Renovação | 4 / 11662 / 17324 / 17324 / 17324 | 4 / 15204 / 17592 / 17592 / 17592 | 4 / 12544 / 15580 / 15580 / 15580 |
| Clique imediato válido → swap | 1 / 1795 / 1795 / 1795 / 1795 | 1 / 743 / 743 / 743 / 743 | 1 / 824 / 824 / 824 / 824 |
| Último clique → swap | 5 / 11599 / 18782 / 18782 / 18782 | 5 / 748 / 19224 / 19224 / 19224 | 5 / 839 / 13390 / 13390 / 13390 |
| Último clique → aprovação | 5 / 7764 / 9157 / 9157 / 9157 | 4 / 5130 / 5183 / 5183 / 5183 | 5 / 5656 / 5725 / 5725 / 5725 |
| Evidência na carteira | 5 / 3764 / 6688 / 6688 / 6688 | 5 / 6923 / 7440 / 7440 / 7440 | 5 / 5863 / 5884 / 5884 / 5884 |
| Inclusão na carteira | 5 / 8764 / 11688 / 11688 / 11688 | 5 / 11504 / 12440 / 12440 / 12440 | 5 / 11136 / 11867 / 11867 / 11867 |
| Envelope RPC até a carteira | 10 / 60 / 81 / 81 / 81 | 9 / 69 / 93 / 93 / 93 | 10 / 69 / 87 / 87 / 87 |
| Métodos RPC até a carteira | 10 / 170 / 214 / 214 / 214 | 9 / 189 / 227 / 227 / 227 | 10 / 185 / 219 / 219 / 219 |
| Métodos após último clique | 10 / 47 / 92 / 92 / 92 | 9 / 42 / 97 / 97 / 97 | 10 / 40 / 95 / 95 / 95 |

| Resultado | Vendas com pedido de swap | Compras com pedido de aprovação | Novos consentimentos | Respostas 200 de prova | Métodos nas sessões entregues |
| --- | --- | --- | --- | --- | --- |
| V19 | 5/5 | 5/5 | 1 | 14/15 | 1677 |
| V20 | 5/5 | 4/5 | 2 | 14/14 | 1611 |
| V21 | 5/5 | 5/5 | 2 | 14/14 | 1749 |

## Sessões da versão 21

| Lado | Espera humana em ms | Até primeira revisão | Primeira resposta ao clique | Nova revisão | Último clique até pedido | Inclusão restante | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Venda | 0 | 17529 | 834 | não | 824 | 11278 | swap interceptado |
| Compra | 0 | 11479 | 5666 | não | 5656 | — | aprovação interceptada |
| Venda | 5000 | 11582 | 15998 | sim | 839 | 10884 | swap interceptado |
| Compra | 5000 | 11696 | 1216 | não | 1206 | — | aprovação interceptada |
| Venda | 15000 | 11946 | 12980 | sim | 823 | 11136 | swap interceptado |
| Compra | 15000 | 12463 | 5681 | não | 5675 | — | aprovação interceptada |
| Venda | 30000 | 11730 | 13315 | não | 13313 | 11867 | swap interceptado |
| Compra | 30000 | 11497 | 5732 | não | 5725 | — | aprovação interceptada |
| Venda | 60000 | 12532 | 13398 | não | 13390 | 10863 | swap interceptado |
| Compra | 60000 | 12299 | 5167 | não | 5163 | — | aprovação interceptada |

## Leitura dos resultados

Na versão 21, 10 de 10 sessões chegaram ao pedido correspondente. Todos foram rejeitados localmente de propósito. A janela de inclusão remanescente nas cinco vendas variou de 10.863 a 11.867 ms. A evidência disponível variou de 5.136 a 5.884 ms. Cada uma das 14 respostas de cotação incluiu quatro assinaturas. A sessão de espera zero incluiu 5.308 ms de sincronização UTC antes da obtenção de provas e foi a preparação mais demorada. Aos 5 e 15 s de espera, os termos exigiram novo consentimento. Aos 30 e 60 s, o clique precisou de renovação e demorou mais de 13 s para chegar ao adaptador.

O p50 do saldo melhorou de 1.976 para 1.644 ms e o p95 final foi de 1.990 ms. A indicação sobre o livro carregado teve p95 de 16 ms. A mediana de preparação da venda ficou em 11.946 ms, contra 12.663 ms na versão 19. O p95 piorou de 14.063 para 17.529 ms. O tempo mediano da requisição de prova subiu de 6.100 para 6.478 ms. Não houve melhora uniforme. Foram observados 1.749 métodos RPC até os pedidos, contra 1.677 na base. A atualização independente de saldos acrescenta tráfego mesmo sem interação. Os dados não permitem atribuir toda a diferença a uma única mudança.

Na Testnet, a referência de compra sem profundidade demorou até 7.268 ms. A compra não cumpriu a meta de indicação de 1 s. Não há percentis de swap, assinatura ou inclusão nessa rede pausada.

## Duas redes em contextos frios

[Actions 51983153732](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983153732) mediu quatro contextos por rede, incluindo desktop em inglês e mobile em português. O cronômetro de saldo vai da conexão até o primeiro quadro com três valores. O de indicação vai da entrada até o primeiro resultado numérico. Na Testnet a compra apresentou apenas referência de marcação com profundidade insuficiente. O último intervalo mede tempo até a mensagem de pausa. Não é duração de preparação financeira.

| Rede e direção | Saldos | Indicação | Recusa de mercado pausado |
| --- | --- | --- | --- |
| 99901 · venda | 2 / 1495 / 1547 / 1547 / 1547 | 2 / 2 / 11 / 11 / 11 | 0 / — / — / — / — |
| 99901 · compra | 2 / 1563 / 1747 / 1747 / 1747 | 2 / 4 / 4 / 4 / 4 | 0 / — / — / — / — |
| 99801 · venda | 2 / 1461 / 1562 / 1562 / 1562 | 2 / 4 / 5 / 5 / 5 | 2 / 4147 / 6580 / 6580 / 6580 |
| 99801 · compra | 2 / 1778 / 1812 / 1812 / 1812 | 2 / 3989 / 7268 / 7268 / 7268 | 2 / 13 / 113 / 113 / 113 |

## Como interpretar os gargalos

A reconstrução do estado completo inclui reservas, limites, identidades, âncoras, nonce e leitura de saldo e permissão. Ela acontece em paralelo com partes da coleta assinada. As leituras de margem e posição de cada signatário não estão isoladas no cronômetro HTTP da cotação. A visibilidade parcial da telemetria impede atribuir percentis por signatário. Os logs de integração e as medições das fontes permanecem separados.

A aprovação da venda de débito conhecido levou 4.868 e 4.356 ms no replay de recibo em português e inglês. Não houve chamada ao coordenador até o recibo. A compra exige custo exato definido pela cotação para evitar aprovação indevida. Medir apenas a simulação ERC-20 subestimaria a espera total. O alinhamento UTC e a reserva do nonce adicionam esperas condicionais. A proteção contra uma aprovação imprecisa foi mantida.

[Actions 51983378237](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983378237) verificou dois pedidos imediatos de venda, em 715 e 708 ms. A aprovação de compra chegou em 5.044 ms. Na medição complementar [Actions 51981781241](https://github.com/julenosinger/BalancaProtocol/actions/runs/51981781241), quatro compras chegaram à aprovação ao repetir a série em V21. Duas leituras retornaram 429 com código -32017 antes de uma resposta válida à leitura repetida pelo adaptador. A execução de V20 registrou uma sessão sem entrega e sem resposta HTTP preservada. A ocorrência posterior demonstra uma causa possível, sem estabelecer equivalência entre os incidentes.

O orçamento de 3 s para a aprovação e o de 5 s para preparar o swap não foram comprovados. A meta de 2 s do clique até a carteira não se aplica como promessa em caso de reserva anterior, renovação ou novo consentimento. As vendas imediatas mostram que o caminho rápido funciona. A meta de tempo humano dentro da extensão ainda não foi atingida. A latência das fontes Testnet é particularmente variável.
