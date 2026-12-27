# PROMMX 2.3.9 · Desempenho

**Amostra de swaps reais nesta versão, n = 0.** Não há percentis de liquidação da Mainnet. As linhas seguintes medem componentes em ambientes distintos. Nenhuma duração é imputada a uma etapa sem observação. Para as amostras independentes abaixo usei a estatística de ordem, arredondando n × percentil para cima.

## Observações de rede em milissegundos

| Etapa e origem | n | p50 | p95 | p99 | Meta | Acima da meta |
|---|---:|---:|---:|---:|---:|---:|
| Consulta de conta nos dois RPCs | 6 | 744 | 1.068 | 1.068 | 2.000 | 0 |
| Saldos no navegador da versão anterior, Mainnet | 4 | 933 | 1.027 | 1.027 | 2.000 | 0 |
| Entrada até preço de livro já carregado, versão anterior | 4 | 3 | 17 | 17 | 1.000 | 0 |
| Quadro frio V5 compartilhado, tempo até ambas as direções | 2 | 1.920 | 2.000 | 2.000 | 1.000 | 2 |
| Respostas avulsas do serviço de provas, sem consentimento financeiro | 2 | 4.901 | 5.560 | 5.560 | 5.000 | 1 |

Os tempos da compra e da venda no mesmo quadro foram 1.999 e 2.000 ms. O primeiro carregamento V5 excedeu a meta. O segundo quadro demorou 1.918 e 1.920 ms, respectivamente. A preparação do livro no navegador anterior ocorreu antes da entrada do valor. A medição rápida após digitar não representa preço V5 frio. A resposta de provas não garante assinaturas válidas para outra ordem. Um teste de continuidade separado sofreu SOURCE_IDENTITY e não está diluído nos tempos das duas respostas positivas.

Fontes disponíveis na [leitura de preços](https://github.com/julenosinger/BalancaProtocol/actions/runs/52108624757), nas [consultas do serviço](https://github.com/julenosinger/BalancaProtocol/actions/runs/52109051456) e na [leitura histórica pelo Chrome](https://github.com/julenosinger/BalancaProtocol/actions/runs/52113172580). São amostras pequenas. Os percentis altos coincidem com o máximo nestes grupos.

## Exercício local em Anvil e navegador

Os valores abaixo foram registrados pelo [laboratório de regressão](https://github.com/julenosinger/BalancaProtocol/actions/runs/52109719165) com transporte local e carteira de teste. O tempo total inclui a preparação do cenário. Tempos independentes não devem ser somados para estimar latência de produção.

| Etapa local | n | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Abrir revisão | 10 | 332 | 410 | 410 |
| Solicitar aprovação | 5 | 96 | 114 | 114 |
| Solicitar intent | 10 | 39 | 73 | 73 |
| Obter provas | 10 | 1963 | 2061 | 2061 |
| Prova até envio | 10 | 28 | 33 | 33 |
| Aceite do RPC | 10 | 11 | 12 | 12 |
| Envio até inclusão | 10 | 42 | 51 | 51 |
| Inclusão até finalidade | 10 | 3956 | 3982 | 3982 |
| Consentimento até provas | 10 | 2881 | 5093 | 5093 |
| Fila | 10 | 631 | 2728 | 2728 |
| Total do cenário | 10 | 33084 | 126206 | 126206 |

O objetivo de 2 s para chamar a carteira não inclui a decisão humana. No replay da versão antiga, a preparação da aprovação durou 5.380 ms. A aprovação, o tempo de resposta da carteira, o consentimento, a fila, a transmissão, a inclusão e a finalidade do novo serviço ainda precisam ser medidos com ordens reais.
