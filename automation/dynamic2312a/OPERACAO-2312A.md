# PROMMX 2.3.12A · Evidência operacional de 31/12/2026

**Fase aberta.** Base de trabalho `da83213`. Os resultados até `c9863e8` foram produzidos com código público, em runners GitHub Actions. As mudanças desta rodada ficam no diretório do candidato e em seu workflow. Os leitores não têm autoridade de negociação. Não há comando de VM, habilitação de componente privado ou instalação em ambiente financeiro neste registro.

## Leituras verificáveis

| Verificação | Resultado e limite |
|---|---|
| [Cohort Mainnet](https://github.com/julenosinger/BalancaProtocol/actions/runs/52960074111/job/163970491499) | 4/4 leituras independentes de dados públicos. Ordem e consistência confirmadas. Sem prova assinada. |
| [Cohort Testnet](https://github.com/julenosinger/BalancaProtocol/actions/runs/52960074111/job/163970491549) | 0/4 admissíveis. Um intervalo sem dados continua ausente após ampliar a consulta. |
| [Índices Testnet](https://github.com/julenosinger/BalancaProtocol/actions/runs/52960725554/job/163972660314) | 6 minutos × 4 papéis, 192 confirmações. Livro incompleto e veto de base em todos os minutos. O limite quadrático de 1.415 pontos-base refere-se aos preços de referência observados. |
| [Profundidade no Preview](https://github.com/julenosinger/BalancaProtocol/actions/runs/52962364245/job/163978064867) | HTTP 200 nas duas redes. Mainnet com 20 níveis de cada lado. Testnet com 20 bids, zero asks e divergência mark/oracle de 1.480 pontos-base nas duas fontes. [O leitor 04 confirmou a falta de asks](https://github.com/julenosinger/BalancaProtocol/actions/runs/52962364245/job/163978065157). Nenhuma oferta emitida. |
| [Históricos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52960725554/job/163972659885) | Três HTTP 200 e uma transmissão por chamada. Com 688 críticos e 130 de revisão, sobram 382 de 1.200. Uma consulta de peso 520 exige capacidade independente comprovada. O transporte espera o cancelamento confirmado antes de qualquer troca e falha sem envio em caso de dúvida. A separação do runner não comprova quota de produção. |
| [Tarifas publicadas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52960074111/job/163970491138) | Duas revisões por adaptador, nenhuma assinatura. Dezesseis 503 do serviço histórico e nove 429 na ponte de leitura. [Reconciliação fora do explorador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52961487053/job/163975131856) de 8/8 envelopes e débitos. O sucesso do navegador não comprova recuperação do endpoint. |
| [Leitor público 02](https://github.com/julenosinger/BalancaProtocol/actions/runs/52962364245/job/163978064951) | 15 recibos, 166 consultas históricas, 54 críticas, 220 confirmações e dois provedores. Projeção independente com a Price2312A preservada. O histórico é exclusivo da implantação anterior. |
| [Economia segregada e recuperação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52961487053/job/163975479103) | Anvil com reversão, saldos separados, conversão, resgate e 256 casos de fuzz. Venda em GAS_REVIEW, compra em ECONOMIC_AUTHORIZATION_REQUIRED. Sem crédito real para a PropAMM. O navegador do candidato passou nos ciclos de 409/429/503 em três larguras. A origem de cada incidente de produção exige correlação individual. |
| [Regressão visual](https://github.com/julenosinger/BalancaProtocol/actions/runs/52961487053/job/163975132298) | As 60 capturas de referência coincidiram byte a byte. |

## Cálculo complementar para baixa atividade

Cada janela fechada contém quatro leituras de marca e oráculo, verificadas também na HyperEVM. Os extremos incluem a máxima e a mínima de negócios somente onde um candle real foi retornado e conferido pelos quatro leitores. Divergência entre as páginas, preço inválido, volume zero, repetição, atraso ou perda de papel invalidam a medição. O bit menos significativo de MASK representa o minuto mais antigo.

Para preços positivos a e b, a variação em pontos-base é o teto de 10.000 × |b − a| / a. A maior variação entre dois intervalos consecutivos usa o pior dos pares mínimo–máximo e máximo–mínimo. O cálculo é conferido por enumeração dos 64 caminhos de extremos. O estresse observado conserva o maior valor entre essa medida, a amplitude interna das janelas e a mudança entre fechamentos reais sucessivos, inclusive sobre lacunas. Com menos de dois fechamentos, a última medida fica indisponível. Nenhum fechamento é interpolado.

A série descreve somente as amostras disponíveis. Não limita o preço de negócios ausentes ou futuros. O método não produz um hash de candles, não assina e não muda o contrato. Os vetos de livro, divergência, risco e validade continuam independentes.

## Critérios ainda abertos

- As 14 rotas públicas falharam de forma segura sob recusa simultânea do orçamento. O instrumento permanece desarmado. Os 17 módulos selados, as 14 entradas, as referências externas revisadas e suas impressões precisam corresponder entre si. O estado pausado e os dados inválidos da Testnet impedem a aprovação. Ver [limites do ensaio](../lab/C5-RETOMADA.md).
- A cobertura real depende de saldos segregados, custo de gas e conversão, recibos e conciliação próprios da nova pool em ambos os sentidos. Não transferir crédito de um mercado para outro.
- São necessárias três janelas ao longo de pelo menos 24 horas, com todos os insucessos incluídos, disponibilidade de ofertas executáveis e cotações completas de pelo menos 99%, todos os limites de latência originais, recuperação e liquidação bilateral confirmadas. Leituras de profundidade e medições isoladas não entram como ofertas executáveis.
