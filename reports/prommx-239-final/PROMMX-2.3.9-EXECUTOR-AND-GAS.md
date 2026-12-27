# PROMMX 2.3.9 · Executor e gas

A política calcula a remuneração em inteiros. Considera estimativa de consumo, preço da rede, custo de conversão e quantidade recuperável sob as condições do V5. O cálculo deve caber no consentimento antes da assinatura. A estimativa real e a simulação em dois provedores devem confirmar a cobertura antes de enviar. Um aumento incompatível interrompe a operação.

| Limite | Valor |
|---|---:|
| Remuneração por venda | 0,0008 WHYPE |
| Remuneração por compra | 0,08 USDC |
| Gas por liquidação | 1.200.000 unidades a até 0,6 gwei |
| Custo por liquidação | 0,00072 HYPE |
| Custo conjunto dos testes | 0,00144 HYPE |

Os limites de remuneração são máximos e integram o débito. A venda reserva o custo de retirada de WHYPE. A compra inclui a parcela necessária à conversão de USDC. Somente receitas finalizadas são elegíveis. O livro contábil deduz despesas de retirada e registra também o gas das aprovações finalizadas sem contabilizar a mesma receita duas vezes.

## Conversão

Um lote de 0,32 USDC deve render pelo menos 0,0038 WHYPE com desvio até 0,5% do V5 e gas agregado de até 0,00084 HYPE. No bloco 32.330.892 a simulação matemática indicou 0,004568053884162698 WHYPE no orçamento. O saldo econômico depende dos preços no instante de conversão, do custo de inclusão e da disponibilidade de liquidez.

Nenhum lote foi convertido nestes testes. A existência de fundos iniciais não comprova sustentabilidade. Falta comparar receitas finalizadas e despesas reais por lote e direção. A política não usa aporte automático, reservas do AMM ou margem para pagar o executor. Qualquer falha de cobertura exige suspensão.
