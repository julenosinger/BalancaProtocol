# Navegador, estabilidade e Activity

## Primeira publicação

O [teste publicado](https://github.com/julenosinger/BalancaProtocol/actions/runs/52163484427) usou Google Chrome no Ubuntu de GitHub Actions. Foram 24 contextos frios sequenciais com 5 edições cada em 1440, 768 e 390 px. O relógio de cotação começou na edição até o primeiro valor novo observado em um quadro da tela. As estatísticas por ordem usam o posto mais próximo superior e incluem apenas as respostas válidas. Os erros constam nas contagens. O ensaio não representa uma distribuição mundial.

| Etapa | Válidas / amostra | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Duas leituras RPC de saldos e rede | 24 / 24 | 315 | 332 | 906 |
| Primeira edição | 23 / 24 | 1723 | 3122 | 5738 |
| Reuso local sem concluir nova consulta de tarifa | 82 / 82 | 1 | 1 | 15 |
| Todas as edições | 112 / 120 | 1 | 2110 | 3122 |

Os tempos de saldo cobrem o acesso aos saldos dos tokens em paralelo em dois provedores. A percepção de uma pessoa desde o clique na carteira envolve outras etapas. A taxa de sucesso observada foi 93,33%. Houve 51 respostas HTTP de tarifa, 18 com erro. Seis edições coincidiram com mais de uma leitura concluída. Isso inclui recuperação limitada de GET. O ensaio encontrou limitação do provedor e respostas indisponíveis. Uma página pode consultar mais de um isolate e a memória não é compartilhada entre eles. A causa completa de cada recusa não foi estabelecida. Nada autoriza servir uma cotação expirada.

O formulário bilateral da Treasury consultou reservas reais de 0,00991652186779752 WHYPE e 0,707633 USDC. Para 0,001 WHYPE o resultado foi 0,071359 USDC. Em 100 cálculos em cada uma das três larguras, p95 de 0,3 ms em cada uma e p99 de 0,4, 0,3 e 0,7 ms em desktop, tablet e celular. Esse teste mede o formulário V5 existente. A interface de participação nova foi testada separadamente com dados sintéticos.

As revisões de compra usando adaptadores de leitura Rabby e MetaMask abriram em 1.037 ms e 908 ms. Ambas foram canceladas. O ensaio verificou troca de conta e rede e reconexão. Não mediu assinatura em extensão real, nem autoriza extrapolar p95. Os diagnósticos não assinaram e não pagaram gas.

## Activity e recibos anteriores

Na primeira execução, os três recibos foram encontrados e a consulta de tarifa subsequente ao teste de Activity retornou HTTP 409. O [teste independente](https://github.com/julenosinger/BalancaProtocol/actions/runs/52163786512) confirmou novamente os três registros únicos, preços de gas e limites, além de um novo quadro vigente com execução, aprovação e executor habilitados na rede 99901. Outras leituras desse navegador registraram HTTP 429 e 503. A conferência usa o módulo de Activity com o serviço real e os recibos de dois RPCs numa página de teste. Não comprova nova liquidação nem o uso de uma extensão.

| Recibo histórico | Débito | Recebimento | Gas usado / limite | HYPE pago |
|---|---:|---:|---:|---:|
| [Venda](https://elysium.kinetiq.xyz/tx/0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25) | 0,002686034474 WHYPE | 0,138891 USDC | 1013317 / 1413231 | 0,000507671817 |
| [Compra](https://elysium.kinetiq.xyz/tx/0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8) | 0,195396 USDC | 0,002 WHYPE | 771107 / 1128058 | 0,000386324607 |
| [Compra do proprietário](https://elysium.kinetiq.xyz/tx/0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b) | 0,059775 USDC | 0,00008347813220248 WHYPE | 751007 / 1107982 | 0,000376254507 |

Nos três casos o preço efetivo foi 0,501 gwei. Os limites de gas registrados não são estimativas de consumo. Nenhum tempo ou hash histórico foi usado para atribuir uma execução financeira à 2.3.11.

## Segunda publicação e diagnóstico

Na revisão bd62734, a [primeira passagem](https://github.com/julenosinger/BalancaProtocol/actions/runs/52165389814) parava no instante em que sumia o marcador de estimativa provisória. Em 120 edições, 99 já estavam completas naquele instante. Em 22 de 24 primeiras edições apareceu um valor numérico, com p50 de 42 ms, p95 de 3.139 ms e p99 de 5.329 ms. Havia apenas 7 cotações completas dentre essas primeiras edições no ponto de interrupção do teste. Houve 14 erros em 43 respostas HTTP de tarifa no ensaio de tempo. As leituras de saldos passaram em 24 de 24 com p95 de 379 ms. O formulário V5 registrou p95 entre 0,5 e 0,6 ms em três larguras. As revisões com adaptadores Rabby e MetaMask duraram 745 e 740 ms e foram canceladas. A consulta de tarifa posterior aos três históricos falhou novamente com HTTP 409.

O [rastreamento por quadro](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166060110) passou a esperar que o campo ainda tivesse a mesma entrada, um preço numérico, o detalhamento do débito e uma tarifa dentro da validade. O limite foi de oito segundos. A leitura voltou a usar os dados públicos reais, com 12 contextos novos e 60 edições. O intervalo de 420 ms entre edições rápidas e o mesmo contexto entre elas favorecem as leituras em memória. Os resultados não representam 60 usuários independentes.

| Métrica | Válidas / total | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Leitura dos saldos | 12 / 12 | 347 | 750 | 750 |
| Primeiro valor nas tentativas que completaram | 11 / 12 | 13 | 2179 | 2179 |
| Primeira cotação com custos | 11 / 12 | 1767 | 2503 | 2503 |
| Reuso sem nova resposta HTTP durante a edição | 46 / 46 | 1 | 1 | 11 |
| Cotações com custos | 59 / 60 | 1 | 2179 | 2503 |

Das 15 respostas de tarifa, duas retornaram THROTTLED. Nas nove vendas com estimativa provisória houve uma transição em que o campo continuava preenchido e a tela pedia um valor positivo. O valor definitivo coincidiu com a estimativa nas nove. A hidratação do mercado substituía a estimativa antes da chegada da profundidade. A exceção DEPTH acabava sendo exibida como entrada inválida. Também foi confirmado que a consulta independente de Activity encontrou os três registros únicos e que o serviço no endereço 2.3.11 informou execução, aprovação e executor habilitados.

A revisão 3c972dd corrige essa transição. Uma estimativa antecipada exige uma venda no domínio Mainnet, quadro e tarifa válidos, tamanho válido e estado do mercado compatível. O estado provisório não contém débito de assinatura nem alimenta o construtor da ordem. A nova tela continua exigindo livro, limites e provas. A verificação do navegador após a correção está em [FINAL.md](FINAL.md).
