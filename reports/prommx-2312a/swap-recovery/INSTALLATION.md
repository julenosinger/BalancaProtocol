# PROMMX 2.3.12A · Verificação após a atualização do preview

**Fase aberta em 29/12/2026.** A compra alcançou o pedido de assinatura nas duas larguras. A venda ficou bloqueada. O teste de capacidade também falhou. Os resultados de STATUS.md, public-runs.json, mixed e installed antecedem esta publicação. Mantêm-se como histórico, inclusive as falhas.

[Abrir a mesma aplicação](https://prommx-2312a-preview.julenosinger.workers.dev/) · [Quatro fluxos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52531820648) · [Históricos e capacidade](https://github.com/julenosinger/BalancaProtocol/actions/runs/52532324531) · [Causa da venda](https://github.com/julenosinger/BalancaProtocol/actions/runs/52534035583)

O leitor recebido por HTTPS tem SHA-256 f7d3ae0496e579668e96370f8cefed9d50e05d19433c95fa0fb4623104247d11. A fonte da aplicação corresponde ao candidato 247de7557e8f10a397496e0ae0965ae28ed15baa. Os commits que registram o ensaio acrescentam verificações e evidências. O empacotamento pode passar com o Swap reprovado.

## Smoke no endereço publicado

Chromium com janela de 930 px de altura. O perfil usa uma conta de leitura por adaptador EIP-1193 que recusa localmente qualquer pedido de assinatura ou envio. O teste acessou a raiz sem parâmetros e não substituiu o código nem as respostas do servidor. As capturas em after-ui mostram o aplicativo antes da conexão. Os testes em 390 px verificam o layout de celular em navegador automatizado. Ainda falta validar com uma carteira móvel real.

| Largura | Entrada | Tarifas válidas | Primeira cotação | Reuso | p95 saldo | Desfecho |
|---|---|---|---|---|---|---|
| 390 px | 0,09 USDC | 5/7 | 27.919 ms | 8 ms | 549 ms | Pedido de assinatura recusado localmente |
| 1440 px | 0,001 WHYPE | 6/10 | Tempo esgotado em 90 s | — | 552 ms | Sem revisão |
| 1440 px | 0,09 USDC | 3/7 | 40.141 ms | 8 ms | 535 ms | Pedido de assinatura recusado localmente |
| 390 px | 0,001 WHYPE | 4/10 | Tempo esgotado em 90 s | — | 510 ms | Sem revisão |

As duas compras permaneceram 16 s em revisão, renovaram a oferta, pediram novo consentimento e chegaram uma vez cada a eth_signTypedData_v4. Altura observada do modal constante em 837 px. Nas duas compras houve 2.310 amostras visuais com cartão pronto, sem retração, desaparecimento ou habilitação indevida detectada. As vendas não alcançaram esse estado e não produziram amostras de estabilidade após a liberação. Nenhum erro de página observado nos quatro casos. Nenhuma assinatura, liquidação ou ordem transmitida.

As duas cotações concluídas tiveram p95 de 40.141 ms pelo método do posto mais próximo. A amostra é pequena e as outras duas expiraram. O observador respeitou Retry-After, acumulando por cenário 1.596, 25.920, 32.679 e 26.137 ms de espera, inclusive durante renovações. Os tempos são de ponta a ponta no ensaio. Não se deve subtrair do tempo inicial a espera do cenário inteiro.

Das 34 leituras de tarifas dentro dos fluxos, 18 retornaram ofertas válidas (52,94%). A primeira requisição de cada cenário teve 2/4 válidas e as posteriores 16/30. Entre as válidas, 16 vieram da origem com p95 de 2.820 ms e 2 da memória com p95 de 17 ms. A primeira tarifa válida da compra de desktop chegou na quinta leitura. As 16 falhas HTTP 409 foram 12 THROTTLED na categoria RPC, 2 STALE de snapshot, 1 NO_MARKET de candles e 1 UNAVAILABLE de causa indeterminada. A categoria RPC sozinha não identifica o nó de origem. Ofertas avulsas, renovação, cotação completa e compra liquidada têm denominadores diferentes. Os arquivos after-ui/smoke.json e attempts.json preservam as tentativas, inclusive falhas, tempos e provedores observados pelo navegador.

## Venda com saldo e liquidez

Uma amostra adicional de diagnóstico, separada dos quatro fluxos, comparou o saldo em dois RPCs no mesmo bloco 33161871. A conta de leitura podia cobrir 0,001 WHYPE. A aplicação recebeu quatro tarifas válidas e exibiu o aviso de limites do mercado. O preço V5 conferiu com o cálculo local sobre o quadro vigente em cada caso. A coluna mínimo aplica o arredondamento em favor do cliente no piso de 99,50% do valor externo líquido.

| Largura | Bloco | Livro em USDC | Mínimo em USDC | V5 em USDC | Faltou em USDC |
|---|---|---|---|---|---|
| 390 px | 33162014 | 0,042612 | 0,042399 | 0,042152 | 0,000247 |
| 390 px | 33162098 | 0,042604 | 0,042391 | 0,042140 | 0,000251 |
| 1440 px | 33162225 | 0,042566 | 0,042354 | 0,042097 | 0,000257 |
| 1440 px | 33162307 | 0,042637 | 0,042424 | 0,042168 | 0,000256 |

A proteção V5_BOOK_LIMIT rejeitou as quatro leituras. A venda acrescenta WHYPE ao inventário. Nesta amostra a fórmula de risco aplicou 100 pontos-base por afastamento do alvo, dentro de um ajuste total de 113 pontos-base. O resultado líquido ficou cerca de 1,08% a 1,10% abaixo do livro. Isso já excede a proteção externa de 0,50%, mesmo sem considerar o segundo teste sobre a taxa da pool. A espera de uma tarifa nova não corrige esse preço por si só.

A comparação de código entre ea25b16c e a versão observada confirmou que os módulos de preço, livro e elegibilidade antes da revisão permaneceram iguais. A recorrência do bloqueio antecede a abertura do modal. Não se atribui retroativamente cada timeout anterior a uma causa que aquele ensaio não mediu. A AMM reconheceu as reservas. O tamanho líquido ficou abaixo de maxSize e os USDC disponíveis cobriam a saída e a taxa. O limite de 0,005 WHYPE por ordem permaneceu intacto. O diagnóstico não justifica reduzir a proteção de preço, elevar o limite ou modificar a remuneração.

## Orçamento de leituras e candles

A reprodução isolada usou o código candidato e um relógio controlado sem consumir cota real. Os ensaios começaram na Testnet. A sequência equivalente de Mainnet foi executada apenas em memória. A configuração tem um teto de 1.200 unidades por minuto por origem. Dois conjuntos de diagnóstico de 585 unidades e uma leitura de 21 consomem 1.191. Em outro cenário duas consultas de histórico de 520 unidades deixam 160 para quatro conjuntos de provas que precisam de 260. Mesmo com prioridade máxima, o candle do executor solicitado no segundo 7 recebeu espera de 53 s em ambos os cenários de cada rede. O cenário isolado de provas passou em ambas. O algoritmo decide a insuficiência de unidades antes de ordenar a fila. A ativação financeira foi interrompida. Este teste demonstra uma falha potencial da integração e não identifica a origem de cada 409 no serviço atual.

Para corrigir essa concorrência será necessário manter espaço para as leituras críticas dentro do teto, limitar históricos antes da admissão e escalonar os diagnósticos. As provas devem continuar independentes. A correção requer nova verificação dos artefatos dentro da mesma fase. Não foi feita alteração de tarifas, mandatos, contratos ou de critérios de validade.

As sondagens dos segundos 51 e 9 retornaram seis candles fechados em 132 e 154 ms. O NO_MARKET observado no fluxo móvel permanece registrado. Duas amostras não certificam a virada de minuto. A recuperação compartilhada de candles ainda não está ativa.

## Preservação e próximos critérios

As sete versões protegidas conservaram os hashes públicos. Antes da atualização, a 2.3.11B falhou com 409. Depois, a 2.3.10 falhou com 409. Foram 6/7 ofertas nas duas coletas independentes. Isso mantém aberta a validação operacional dos sete aplicativos. Navegação em 390, 768 e 1440 px passou em 15 verificações, sem Simulation, escritas, chamadas de Mainnet na seleção Testnet ou erro JavaScript observado. As capturas de tablet na pasta isolated pertencem à verificação isolada.

A repetição [da suíte](https://github.com/julenosinger/BalancaProtocol/actions/runs/52527472776) passou com 1.565 testes Node, 179 Foundry, 3.072 casos de fuzzing, 6.144 chamadas de invariantes e 47 + 63 verificações específicas. Os totais se sobrepõem. Na [repetição histórica](https://github.com/julenosinger/BalancaProtocol/actions/runs/52527237134/job/162535653843), 60/60 imagens coincidiram e 9/9 testes de navegador passaram. O histórico usa a referência visual anterior e mantém seu resultado original em separado.

As três janelas por pelo menos 24 horas aguardam aprovação dos dois sentidos e da capacidade. Não existe comprovação de compra ou venda real nesta intervenção. Permanecem pendentes os recibos, o gas efetivo, os valores cobrados e recebidos, a ausência de duplicidade na liquidação, Activity e os saldos posteriores. O proprietário não deve assinar operações para testar enquanto esses bloqueios persistirem.
