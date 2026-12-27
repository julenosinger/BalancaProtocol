# PROMMX 2.3.11A · Executor, reconciliação e política de gas

## Estado da entrega

Apenas leitura. Nenhum financiamento, alteração de política, ativação de serviço, assinatura ou transmissão. A proposta depende de autorização do proprietário e da validação do conjunto completo de módulos privados no ambiente de manutenção. A demonstração de tarifa em cotação executável continua pendente.

A rotina histórica em `automation/live239/engine.cjs` não reproduz o serviço ativo. A leitura dos trechos de cálculo mostrou `offer(anchor)`, um quadro V5, validações adicionais, o modo de gas medido e a rotina de transmissão única no módulo publicado. Reconstruir o serviço pela rotina antiga descartaria controles. O código de integração preserva essas verificações e recusa qualquer fonte privada que difira do SHA-256 `a130dac3dc048972c94433fba18c6f28b2a6688cd2293964a5054758eda072a2`. Os 20 pontos de alteração aparecem uma vez cada na fonte consultada. A conferência de ocorrências não valida a execução do módulo completo.

## Diário público

`node automation/live2311/final-ledger.cjs`, após `npm ci --prefix vault` e `node automation/v5/derive.cjs`, escreve `final-ledger.json`. A leitura consulta Kinetiq e dRPC. Cada recibo precisa coincidir com bloco canônico, transação, posição no bloco, conta, rede, nonce e limites. Os swaps são decodificados e conferidos com os eventos e transferências. Entradas auxiliares são classificadas como aprovação do Trader da própria conta, aquisição do lote ou retirada de WHYPE pelo executor. Qualquer outra transação, divergência de saldos, aprovação em excesso, uso duplicado ou ausência de receita interrompe a contabilidade. A janela de descoberta automática é de até 24 nonces novos por execução além dos sete conhecidos. Ampliar a referência somente com os hashes auditados.

A [primeira consulta desta correção](https://github.com/julenosinger/BalancaProtocol/actions/runs/52174072161/job/161335758731), em 27/12/2026 às 21h28 UTC, releu os sete recibos independentemente. Os dois provedores confirmaram os seis swaps finalizados no bloco comum 32.476.539. O nonce 6 estava incluído no bloco 32.476.984, ainda acima da finalidade comum. A leitura no bloco 32.491.310 confirmou nonce 7, também visto em pending. A rotina retornou capacidade financeira nula e não validou o uso da receita pendente. Use a leitura mais recente do [job do diário](https://github.com/julenosinger/BalancaProtocol/actions/workflows/ledger2311a.yml) para verificar alterações posteriores.

| Nonce | Operação | Gas consumido | Custo em HYPE | Estado no bloco 32.491.337 |
|---:|---|---:|---:|---|
| [0](https://elysium.kinetiq.xyz/tx/0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25) | Venda | 1013317 | 0,000507671817 | FINALIZED |
| [1](https://elysium.kinetiq.xyz/tx/0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8) | Compra | 771107 | 0,000386324607 | FINALIZED |
| [2](https://elysium.kinetiq.xyz/tx/0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b) | Compra | 751007 | 0,000376254507 | FINALIZED |
| [3](https://elysium.kinetiq.xyz/tx/0x46cf78478d5d2932e677408ae81d6d85fd0108fbaa68e9b1648356c75a549df1) | Venda | 730447 | 0,000365953947 | FINALIZED |
| [4](https://elysium.kinetiq.xyz/tx/0xe0e02bf4837c5b43b5464aef88f1ad3e72bdcf9b96db53d3342bea3e75e9a374) | Venda | 670020 | 0,000335881026 | FINALIZED |
| [5](https://elysium.kinetiq.xyz/tx/0x874671728d527d7871d085cb0f4b3f64e62cd0e1ccaeb83beea1e77e5a3f602c) | Compra | 676978 | 0,0003392336758 | FINALIZED |
| [6](https://elysium.kinetiq.xyz/tx/0x586943cb52e03a43357ac407e3f09ac6e40981a0243f92eb6be78874dda4fa2f) | Conversão | 47898 | 0,000023996898 | FINALIZED |

A [segunda reconciliação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52176019227/job/161342114046) no bloco final 32.491.337 confirmou também a conversão, sem diferença entre os saldos incluídos e finalizados. O nonce pendente foi 7 nos dois RPCs. A leitura dos preços de 500.150.000 wei nos dois provedores, aplicada à política candidata, produziu 0,00060735565745 WHYPE e 0,045030 USDC. O campo executable permaneceu falso. As entradas privadas da fila não podem ser deduzidas do nonce. A leitura de cada execução está em validation/final-ledger.json.

Reconstituição dos sete primeiros nonces com os dados históricos. Estes números não autorizam despesas futuras.

| Item | Valor |
|---|---:|
| Remuneração de três vendas | 0,002055251040 WHYPE |
| Gas das três vendas | 0,001209506790 HYPE |
| Remuneração de três compras | 0,162260 USDC |
| Gas das três compras | 0,0011018127898 HYPE |
| [WHYPE retirado no nonce 6](https://elysium.kinetiq.xyz/tx/0x586943cb52e03a43357ac407e3f09ac6e40981a0243f92eb6be78874dda4fa2f) | 0,001370642757 WHYPE |
| Conversão, 47.898 unidades a 0,501 gwei | 0,000023996898 HYPE |
| Valor líquido convertido | 0,001346645859 HYPE |
| Gas total acumulado | 0,0023353164778 HYPE |
| Saldo nativo depois do nonce 6 | 0,0030353262792 HYPE |
| WHYPE residual | 0,000684608283 WHYPE |
| USDC faltante para o lote mínimo | 0,157740 USDC |

O saldo confere com o valor inicial de 0,004 HYPE, somado ao valor bruto convertido e deduzido o gas de cada operação uma vez. A conversão líquida cobriu os três swaps de venda e deixou 0,000137139069 HYPE acima do gasto dessas vendas. As compras continuam dependentes de conversão futura. O saldo em USDC não pode pagar gas. O diário público não lê compromissos privados. A capacidade de duas operações após reservar simultaneamente 0,00084 HYPE para um lote e 0,00006 HYPE para outra retirada é aritmética e depende de finalidade, ausência de compromissos e nova validação local. Não há evidência de sustentabilidade contínua.

## Integração proposta para o executor único

O módulo `executor2311a.cjs` usa o mesmo diário e a mesma fila. A reserva é a própria linha persistida em QUEUED, verificada de forma síncrona antes da inserção e mantida durante PREPARING, UNCERTAIN, PENDING e INCLUDED. A opção serializa até a finalidade para impedir duas operações sobre o mesmo excedente. O impacto em capacidade e tempo de espera ainda precisa ser medido. Histórico ambíguo, operação de conversão incompleta ou discrepância de saldo impede aplicar a redução. O saldo nativo é confirmado por dois provedores. Um resumo desse diário pode ser reaproveitado por até 30 segundos na descoberta pública com o mesmo saldo. A admissão e a proteção anterior à assinatura releem os saldos, inclusive os tokens e o nonce pendente.

Antes das quatro provas o gas em unidades é a maior observação finalizada por direção com acréscimo de 8%, arredondado para cima. O preço de referência vem dos dois provedores e da base do bloco. O limite de preço é 0,507 gwei para liquidação. O custo nunca pode superar 1.420.000 unidades ou 0,00071994 HYPE. As chamadas auxiliares têm limites de 100.000 unidades e 0,6 gwei por unidade. O teto agregado do lote de 0,00084 HYPE cobre uma aprovação, um swap e uma retirada.

Com a chamada pronta, o cálculo usa `eth_estimateGas` nos dois provedores, `eth_gasPrice`, `eth_feeHistory` e `eth_maxPriorityFeePerGas` quando disponíveis, base atual e previsão, com conferência do hash comum. O limite acrescenta 15% às unidades estimadas. O custo projetado exclui essa margem. O custo efetivo depende do recibo. Um aumento acima do preço aceito pelo usuário exige uma nova revisão. O executor volta a medir após assinar e antes de entregar ao transporte. Se a rede exigir um teto maior, a autorização anterior não cobre a nova operação. A remuneração assinada é fixa, sem débito posterior ou transferência automática para devolver diferenças.

Para vendas, a cobertura de um custo nativo C corresponde a C mais o teto de uma retirada. Para compras, corresponde ao arredondamento para cima de C × 320.000 dividido pelo piso líquido de 2.960.000.000.000.000 wei. Esse piso deduz o custo máximo de reciclagem uma única vez da saída mínima de 0,0038 WHYPE. A tarifa requerida é o maior valor entre a cobertura prevista e o déficit no cenário de gasto máximo acumulado, descontadas as receitas finalizadas da mesma direção. A liquidez necessária ao lote também é verificada após a compra projetada.

| Direção | Referência histórica | Simulação da candidata a 0,5 gwei | Variação |
|---|---:|---:|---:|
| Venda | 0,000684608283 WHYPE | 0,000607191500 WHYPE | −11,31% |
| Compra | 0,053900 USDC | 0,045016 USDC | −16,48% |

A comparação usa os sete nonces da tabela e um preço hipotético para isolar a política. Não é oferta executável. A cobertura pode recusar ordens no momento de simular o calldata, inclusive se o gas do pedido exceder a previsão. O ganho real precisa de oferta nova aceita pelo executor e de recibos após autorização.

## Antes de ativar e para recuperar

1. Rodar a suíte, comparar as três publicações protegidas e reconciliar o diário interno com o relatório público atualizado. A fila deve estar sem operações em trânsito, inclusive de reciclagem. Conferir os quatro serviços de prova e o estado do mandato.
2. Em ambiente privado, com o arquivo original exato do mantenedor, executar `node automation/live2311/stage-executor.cjs --stage /caminho/privado/private.js /diretorio/novo`. O diretório deve ser novo e privado. Não enviar módulos privados, credenciais ou assinaturas para o repositório. A opção `--build` compila apenas a política isolada.
3. Validar os módulos em conjunto com o wrapper atual em réplica isolada, usando dados de teste e sem chaves operacionais. Confirmar que o código sem a variável de autorização mantém a política anterior. Ainda é necessária uma revisão das dependências reais e dos tempos observados antes da autorização consolidada.
4. Solicitar aprovação explícita para atualizar somente a versão do mesmo serviço, mantendo classe, namespace, fila, conta e vínculos. Tratar a habilitação de `AUTHORIZED_2311A` como mudança financeira separada da publicação da interface. Nenhuma autorização é inferida deste documento.
5. Se houver divergência, suspender novas admissões, preservar a fila, confirmar cada hash e nonce nos dois RPCs e aguardar a finalidade. Não reenviar resultados ambíguos. Restaurar o conjunto anterior de módulos e configurações no mesmo serviço, sem duplicar a instância assinadora. Antes de reabrir, conferir o diário e deixar vencer as ofertas anteriores. A revisão não utiliza saldos da Treasury nem a margem do mercado.
