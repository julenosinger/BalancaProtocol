# PROMMX 2.3.8 · Velas, disponibilidade e independência

## Evidência

O registro D1 v5_proof_metrics236 armazena início e duração da execução. A consulta de leitura agregou o horário de início de cada rodada em intervalos de cinco segundos UTC. O primeiro levantamento encontrou 36 falhas STALE_CANDLES e 259 produções. Um levantamento posterior, ainda antes da ativação da versão 20, incluiu a falha reproduzida na validação pública. São cortes sobrepostos.

| Início dentro do minuto | Falhas STALE_CANDLES | Quantas cruzaram a virada |
| --- | --- | --- |
| 0–4 s | 6 | 0 |
| 50–54 s | 12 | 12 |
| 55–59 s | 19 | 19 |

Em [Actions 51976472504](https://github.com/julenosinger/BalancaProtocol/actions/runs/51976472504), a tentativa de compra com espera programada de 15 segundos registrou HTTP 409, STALE_CANDLES e nova coleta. Na sondagem separada de seis pontos ao redor de uma virada, a Mainnet retornou seis velas em cada leitura. A Testnet retornou HTTP 200 com listas vazias em todas. Uma fonte válida na Mainnet não fornece histórico para a Testnet.

## Causa confirmada e limites da inferência

A função history exigia exatamente uma linha por abertura. A coleta original fazia um único pedido. O chamador em state23 convertia qualquer exceção em null. O proponente rejeita dados ausentes ou cujo fim já ficou no minuto anterior. A reconstrução ocorre na montagem e em verificações independentes durante a assinatura. Mesmo com todas as respostas HTTP corretas, um lote obtido no minuto anterior vence se a montagem atravessa a fronteira. Trinta e uma das 37 falhas atravessaram a fronteira. Nem toda rodada que a atravessou falhou.

Os registros antigos não armazenam o corpo HTTP nem o momento da coleta por papel. Eles não provam que cada ocorrência se deveu à mesma causa. Atraso de publicação, 429, timeout, conflito de linha e relógio são hipóteses tratadas nos testes. A consulta pública posterior não substitui a amostra de um signatário.

## Mudanças ativas no Preview

1. [vault/review235.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/review235.cjs) evita iniciar uma rodada na faixa final de 9 segundos. A liberação ocorre a partir de 500 ms do minuto novo. A espera antecede a coleta, não retoca o timestamp. O tempo aparece como minuteBoundary na instrumentação.
2. [worker/v5quote232.mjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/worker/v5quote232.mjs) aplica uma defesa no relógio da borda para solicitações contínuas do Preview feitas nos últimos 7,5 s. A resposta CANDLE_ROLLOVER traz um tempo de espera sem iniciar a assinatura. Após um STALE_CANDLES rápido, uma consulta pública adicional orienta a espera. Só o navegador decide repetir a mesma solicitação, uma vez. A nova rodada refaz o checkpoint.
3. [market/candles238.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/market/candles238.cjs) elimina duplicações idênticas, rejeita conflitos, valores não positivos, datas ou ativos inválidos e períodos incompletos. Valida exatamente seis períodos fechados de 1 min do HYPE, ordenados por UTC, com fechamento em abertura + 59.999 ms. O histórico segue o cálculo original de volatilidade.
4. A origem é a Info Hyperliquid oficial da rede. A política limita a dois pedidos de até 2.700 ms cada no leitor, com espera controlada. Retry-After longo interrompe a coleta. Não há preenchimento, preço substituto ou uso do L1Read como fonte de candles. Duplicações em voo são agrupadas no mesmo leitor e intervalo. Os dados imutáveis expiram na virada. O cache de status do Worker por instância é apenas diagnóstico.
5. [worker/observe238.mjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/worker/observe238.mjs) está agendado no Preview a cada minuto desde 26/12/2026 às 17:00:03 UTC. Consulta a fonte das duas redes sem navegador. A cada cinco minutos verifica disponibilidade de leituras de saldo de um endereço público e o quórum. Cada grupo de quatro papéis tem leitura individual a cada 15 minutos via V5Read.sample, com os horários das redes separados. Os eventos watch238 e round238 registram medições sem conteúdo assinado. A observação de uma função de leitura não mede a duração de uma assinatura.

## Fronteira de publicação

O código de [automation/live.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/live.cjs), [automation/v5/state23.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/state23.cjs) e [automation/v5/service232.mjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/service232.mjs) também prepara o leitor para uma implantação individual em cada ambiente privado. Nenhuma versão privada foi substituída. As quatro verificações financeiras existentes continuam separadas. O código público não consegue obrigar o serviço privado a recuperar uma falha de origem. Persistindo indisponibilidade, o pedido deve parar. Toda alteração futura dos serviços privados exige validação da versão e do isolamento correspondente.

## Observação

A ativação do cron foi conferida pelo plano de controle. A versão 21, ativada às 17:32:33 UTC, preservou esse agendamento e as dependências privadas. A checagem deve distinguir os dois intervalos de versão. A consulta ao histórico detalhado de logs solicitou reautenticação para leitura. Na entrega, verificar os dados de observação incluídos no pacote. Nenhuma janela incompleta foi contada como 24 horas. A reavaliação foi programada para 27/12/2026 às 15h05 de Brasília.

A SQL original de 72 h produziu um corte parcial de 481 dos 864 intervalos por rede, até 26/12 às 17:05 UTC. A Mainnet teve 466 leituras completas, 15 degradadas e 15 recuperações. A Testnet teve 71 completas e 410 degradadas. Os 383 slots restantes incluem tempo ainda futuro. A observação anterior permanece independente e sem alteração.

## Corte parcial após a publicação

O SELECT das métricas de prova desde 16:59:43 UTC até 17:53:57 UTC de 26/12 registrou 80 produções em 81 solicitações na Mainnet. As recusas foram SOURCE_IDENTITY × 1. Houve 0 recusa(s) STALE_CANDLES no corte. Na versão 21 houve 32 produções em 32 pedidos. A Testnet registrou 0 pedidos no mesmo período. Ausência de pedidos não mede disponibilidade. As rodadas incluem testes desta entrega e não constituem uma amostra aleatória de traders.

Para os registros PRODUCED, a duração interna foi de 5224 ms na mediana, 6657 ms no p95, 7777 ms no p99 e 7777 ms no máximo. O registro SOURCE_IDENTITY é uma recusa válida de identidade. O código pode sinalizá-la por divergências de plano, rede, ativo ou dados observados. A linha do D1 não identifica qual teste específico falhou. Nenhuma assinatura desse conjunto foi aceita como válida.

O monitor anterior registrou 11 amostras Mainnet e 11 Testnet após a publicação inicial. O campo writes dessas amostras somou 0. A informação vem das tabelas operacionais anteriores. As linhas não substituem os eventos de log watch238. A consulta do Cloudflare para esses eventos retornou UNAUTHORIZED por escopo de leitura. O histórico detalhado por signatário, os intervalos sem coleta e os percentis por fonte permanecem sem certificação.
