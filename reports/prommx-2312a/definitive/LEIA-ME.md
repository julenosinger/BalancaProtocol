# PROMMX 2.3.12A · Recuperação do Swap · Fase aberta

[Abrir o preview atual](https://prommx-2312a-preview.julenosinger.workers.dev/) · [Branch preservada](https://github.com/julenosinger/BalancaProtocol/tree/feature/prommx-2.3.12a-shared-infrastructure-reliability)

Estas evidências de 29/12/2026 correspondem ao aplicativo que já estava instalado e a ensaios separados. Nenhum novo software foi instalado neste período. A situação permanece aberta. Este pacote público exclui módulos e diagnósticos financeiros privados. A aprovação da etapa de empacotamento apenas atesta a montagem do arquivo.

## Interface pública, sem carteira

[Seis observações](https://github.com/julenosinger/BalancaProtocol/actions/runs/52544257033). O Chromium abriu a raiz da URL em perfis independentes. Registramos o tempo entre o preenchimento do valor e o estado final observado. Os dois HTTP 409 na venda desktop foram seguidos de uma resposta HTTP 200 e um bloqueio de mercado. Os dados abaixo não medem solicitações de assinatura ou liquidação.

| Largura | Sentido | Tempo até o estado | HTTP das tarifas | Estado |
|---|---|---|---|---|
| 768 px | Compra | 2365 ms | 200 | READY |
| 768 px | Venda | 2158 ms | 200 | MARKET_LIMIT |
| 390 px | Compra | 2081 ms | 200 | READY |
| 390 px | Venda | 2281 ms | 200 | MARKET_LIMIT |
| 1440 px | Compra | 2064 ms | 200 | READY |
| 1440 px | Venda | 12008 ms | 409, 409, 200 | MARKET_LIMIT |

O detalhamento estava completo nos seis estados observados. Nenhum erro de página foi registrado. O p95 entre os três tempos de compra pelo posto mais próximo foi 2.365 ms. As três vendas permaneceram desabilitadas. Houve seis respostas HTTP 200 em oito leituras de tarifa. Um HTTP 200 por si só não comprova validade financeira. O arquivo public-card.json preserva as tentativas. Não agregar com o ensaio de quatro fluxos com carteira de recusa nem com medições de oferta avulsa.

## Preço e risco

A validação de termos imutáveis consultou dois provedores, comparou o bloco com a projeção do aplicativo e confirmou a identidade dos contratos. O alvo de inventário e o tamanho máximo são imutáveis. O termo direcional usa o valor absoluto da diferença entre inventário após a ordem e alvo, multiplicado por 50 e dividido pelo limite de tamanho com arredondamento para baixo. A contribuição máxima é 100 pontos-base. Nas vendas que aumentam um excesso de base, a AMM reduz o preço por esse termo além dos demais custos de risco. A tarifa de execução é descontada separadamente.

O cliente exige no mínimo o maior entre o piso V5 e o piso externo. Ambos preservam 99,50% do valor líquido correspondente, com arredondamento para cima. O contrato de liquidação exige o limite consentido e a AMM recalcula o preço. Aumentar reservas nos dois ativos pode manter intacta a proporção da pool e piorar o preço de venda porque o alvo é absoluto. As duas verificações adicionais em Foundry usaram o núcleo V5 em ambiente descartável. O teste de depósito e retirada e os 256 casos sintéticos adicionais passaram. O conjunto finito de testes não prova segurança para todos os estados possíveis.

[Seis testes de inventário corrigidos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52543674383) verificaram limites, preço, proteção do livro, risco e conservação das reservas em cenários sintéticos. A primeira execução falhou em um teste novo porque a venda reduzia uma exposição vendida. A correção passou a testar ambos os sinais da exposição sem remover a exigência de redução em caso de déficit. As falhas originais permanecem em actions.json. Nenhum parâmetro financeiro foi alterado.

## Capacidade em ambiente isolado

O ensaio inicial da fila de leituras negou candles do executor durante 53 segundos em dois cenários de cada rede. O candidato reservou capacidade para leituras críticas e revisões antes da admissão de históricos. A repetição com relógio controlado não recusou candles nos seis cenários. A matriz de transporte em memória usou 14 perfis, 22 leituras concorrentes, 7 leituras adicionais de compatibilidade e uma recusa esperada de histórico excedente. Resultados de laboratório em V8 com respostas controladas, sem instalação ou conexão dos serviços privados. A validação dos Workers financeiros completos continua pendente.

## Preservação e regressão

A [suíte completa corrigida](https://github.com/julenosinger/BalancaProtocol/actions/runs/52543674546) passou com 1.571 testes Node, 179 Foundry, 3.072 casos de fuzzing, 6.144 chamadas de invariantes e 110 verificações específicas, incluindo conjuntos que se sobrepõem. A primeira execução teve 1.570 de 1.571 testes Node aprovados. As suítes cobrem o código público das revisões indicadas em actions.json.

[Comparações históricas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52527237134/job/162566520909) com 60/60 imagens idênticas e 8/9 testes de navegador. O teste margin-registered239 falhou por asserção. Uma tentativa diagnóstica isolada falhou na abertura do navegador. Com o mesmo Chrome da suíte original o caso passou isoladamente. A falha de conjunto permanece registrada e a causa ainda está em aberto.

[Sete aplicativos históricos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52542074144). Os sete leitores públicos mantiveram os hashes esperados. A 2.3.10 e a 2.3.11B devolveram HTTP 409. Resultado operacional de 5/7. As duas amostras de candles continham seis intervalos fechados. Os 15 controles de navegação foram aprovados com as chamadas financeiras desativadas nesse ensaio específico. O arquivo history.json separa esses resultados.

As três janelas de aceitação e as operações reais dependem da solução dos bloqueios e de instalação autorizada. Este pacote não inclui recibos de operações novas.
