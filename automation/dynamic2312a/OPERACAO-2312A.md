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

## Repetição e conferência das referências

Na [nova execução de tarifas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52963009970/job/163980218227), a ponte de leitura espaçou chamadas e respeitou o prazo original de cada requisição. As quatro revisões passaram sem registrar HTTP 429 da carteira. Os 16 HTTP 503 do explorador persistiram. O [Preview histórico 239](https://github.com/julenosinger/BalancaProtocol/actions/runs/52963009970/job/163980218147) passou com saldos em 965 e 943 ms. São medições pontuais e excedem o objetivo de 500 ms. A [leitura do Preview 2.3.12A](https://github.com/julenosinger/BalancaProtocol/actions/runs/52963009970/job/163980217777) mediu somente profundidade pública. A Mainnet continuou com livro bilateral, e a Testnet continuou com zero asks e diferença de 1.480 pontos-base entre marca e oráculo. Os [três históricos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52963009970/job/163980218381) voltaram a responder com HTTP 200 no ensaio isolado.

A conferência do leitor 02 deriva a menor altura das duas respostas RPC, repete a validação de número e hash em cada âncora e exige igualdade entre os nonces no bloco escolhido, mais recente e pendente. A conferência do vetor recebe pares ordenados de método e argumentos por resposta RPC na referência externa, confere a impressão do pedido e compara âncoras com as respostas brutas. O controle de formato não substitui os cálculos financeiros independentes ou a validação dos módulos privados.

O controlador selado e o teste de pressão do caso 05 ainda usam 520 unidades por histórico. A cobrança pública de 120 para fills tem perfil diferente. A referência privada precisa identificar o pedido e sua cobrança original. O instrumento rejeita uma fita pública de 120 apresentada como observação privada de 520. Uma mudança do perfil privado exige nova medição e revisão próprias.
