# Registro da execução inicial

[8b27bfc](https://github.com/julenosinger/BalancaProtocol/actions/runs/52188022556/job/161380889710) passou em 1397/1398 testes Node, 177 testes Foundry e 60/60 PNG. A publicação foi suspensa por dois motivos.

1. A classificação de falhas de transporte dentro do cálculo comum de gas modificava o resultado sanitizado do preflight de liquidez. O adaptador da carteira agora trata a falha de RPC no limite da consulta da carteira. O preflight assinado mantém sua própria sanitização. As asserções históricas não foram editadas.
2. As três larguras mantiveram 0,092222 USDC e o detalhamento durante a renovação, mas ao trocar de aba a avaliação de risco tentava converter dados ausentes em BigInt. O módulo informativo agora trata metadados operacionais ausentes ou malformados como desconhecidos. Não atribui saldo disponível nem concede permissão. A nova asserção verifica cada campo independentemente.

A leitura no bloco 32527349 mostrou allowance prévia de 0,000113965526 WHYPE para o endereço de teste de venda. Por isso as 36.688 unidades de gas daquela simulação não representam a aprovação a partir de zero. A próxima execução registra uma conta pública diferente do mesmo conjunto de testes, sem acesso à carteira, e conserva os valores das duas leituras no JSON.
