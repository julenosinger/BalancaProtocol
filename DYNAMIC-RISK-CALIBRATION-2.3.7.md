# PROMMX · calibração de risco

## Decisão

Manter os limites vigentes e a exposição residual explícita. Não ampliar estoque, posição ou orçamento diário para viabilizar uma ordem mínima. Na amostra principal a carteira dedicada não tinha posição e a AMM detinha 0,01 WHYPE. O delta econômico era +0,01 HYPE. O alvo de 0,04 WHYPE implica desvio de −0,03 WHYPE, sem posição vendida.

O [mínimo documentado da Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/error-responses) para abertura é US$ 10. O metadado de HYPE retornou szDecimals 2. A granularidade é 0,01 HYPE. O cálculo usa inteiros, preços e quantidades com 18 casas e valores em micro-USDC. Os preços são observações datadas. Nenhum número é uma oferta atual de negociação.

## Modelo

- Exposição líquida = WHYPE contabilizado + posição perpétua assinada e confirmada. Ordens pendentes não entram.
- Abertura mínima indicativa = lote × teto de (10 / (lote × preço)). Verificar novamente no preço limite real e com a tabela vigente antes de enviar.
- Quantidade proposta = arredondar para baixo o menor valor entre exposição absoluta e capacidade permitida, em lotes. Para aumentar o hedge considerar folga da posição, exposição bruta e remanescente diário. Para reduzir uma posição não cruzar o zero. Conferir também o limite por ordem do Operator.
- Margem verificada = leitura Perps compatível com a fonte independente. Déficit = máximo de zero e piso menos margem livre. Spot, aprovações, pending e capital do AMM ficam fora.
- Reserva de custos = nocional × (taxas + slippage em bps) / 10.000, mais nocional × funding adverso por intervalo e custo de rede em USD. O cálculo arredonda custos para cima. Taxas ou conversões não verificadas impedem a ordem. Margem inicial do instrumento, modo de conta, manutenção e profundidade requerem validação adicional. O piso isolado não garante solvência.

## Rede e restrições

| Métrica | Mainnet | Testnet |
|---|---:|---:|
| Mark de referência para dimensionamento | 69,836 | 72,636 |
| Estoque / posição realizada, HYPE | 0,01 / 0 | 0 / 0 |
| Ordem mínima indicativa, HYPE | 0,15 | 0,14 |
| Posição máxima, HYPE | 0,10 | 0,01 |
| Hedge diário / utilizado, HYPE | 0,02 / 0 | 0,002 / 0 |
| Exposição bruta máxima, HYPE | 0,20 | 0,02 |
| Residual máximo, HYPE | 0,05 | 0,005 |
| Máximo por ordem com Operator revogado | 0 | 0 |
| Margem livre / piso, USDC | 0 / 10 | 0 / 10 |
| Ordem elegível | 0 | 0 |

O estoque Mainnet equivale a US$ 0,69836 no mark utilizado. Uma ordem de 0,15 HYPE teria nocional de US$ 10,4754 e criaria exposição líquida de −0,14 HYPE. O limite diário atual só comporta US$ 10 a partir de US$ 500/HYPE. A exposição atual só alcançaria esse nocional a US$ 1.000/HYPE. São limiares aritméticos, sem previsão de preço. Na Testnet o limite diário é inferior a um lote.

## Estresse indicativo com quantidades constantes

| Choque | HYPE em US$ | Movimento líquido em US$ | Mínimo de abertura em HYPE |
|---|---:|---:|---:|
| −30% | 48,8852 | −0,209508 | 0,21 |
| −10% | 62,8524 | −0,069836 | 0,16 |
| +10% | 76,8196 | +0,069836 | 0,14 |
| +30% | 90,7868 | +0,209508 | 0,12 |

O exercício ignora variações do USDC. Com posição perpétua zero não há preço de liquidação dessa posição. Para uma posição futura, reduzir patrimônio pelo movimento adverso e pelos custos, verificar manutenção após reprecificação e consultar a margem informada pela corretora. O estresse estático não estima liquidação exata. A versão atual não especifica um nível de capital seguro para ampliar os limites. Nenhum aumento foi proposto para a amostra.

## Política operacional

Preservar a execução de operações redutoras quando o contrato permitir. Reavaliar após alterações reais de estoque, preço, posição, funding e orçamento diário. Agregar apenas exposição efetivamente existente, respeitando capacidade e limites a todo instante. Evitar ordens repetidas de pequenos valores. Com o estoque atual, manter o risco no painel e reavaliar. Quando houver execução parcial, contabilizar apenas fills independentes confirmados. Qualquer futura mudança de risco precisa de uma nova decisão de capital, com limites e autorização próprios.

[Motor](automation/activation21/risk237.cjs) · [Testes](automation/test/prommx237.test.cjs) · [Dados e simulações](automation/evidence/phase237.json)
