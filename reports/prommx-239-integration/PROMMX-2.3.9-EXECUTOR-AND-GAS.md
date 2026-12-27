# Executor e gas

O executor LIVE paga gas de seu saldo próprio. Aceita apenas intents válidos no escopo da rede e dos contratos fixados. A configuração ativa não tem vínculos com as carteiras de validação. O executor usa os nonces do Settlement, do trader e do pagador de gas. O controle persistente evita uma segunda transmissão quando o resultado está incerto.

A estimativa anterior de 1.228.899 ultrapassava o limite antigo de 1.200.000. O limite aprovado passou a 1.420.000 unidades a até 0,507 gwei. A reserva de 15% para o limite restringe a maior estimativa a 1.234.782. Cada operação pode gastar até 0,00071994 HYPE.

A taxa é dinâmica e inclui a parcela de recuperação do gas. O modo público utiliza até 24 recibos finalizados por direção, a maior estimativa dos dois provedores, a variabilidade do consumo e o preço do gas. A simulação atual deve caber na taxa assinada. A projeção pública verificada foi de 1.231.969 e 983.373 unidades, com taxas de 0,000684608283 WHYPE e 0,053900 USDC no momento da leitura. Os máximos de 0,0008 WHYPE e 0,08 USDC permanecem em vigor.

A saída de WHYPE para gas só utiliza receita verificada. A recuperação em USDC exige pelo menos 0,32 USDC de taxas, aprovação limitada, liquidez, mínimo de 0,0038 WHYPE, desvio de até 0,5% e gasto máximo agregado de 0,00084 HYPE. O código suspende a execução que não cumprir os critérios. Não há aportes automáticos. A projeção usa as estimativas e uma reserva. Caso o consumo supere a estimativa, a margem até o limite de gas pode reduzir o saldo do executor.

A venda gerou excedente projetado de 0,000118362657 WHYPE após o gas consumido e uma reserva de 0,00006 para retirada. Na compra, a fração proporcional da saída mínima líquida do lote equivale a 0,000503755 HYPE, contra 0,000386324607 consumidos. É uma projeção sujeita ao preço e à execução posterior. Ao fim da validação faltavam 0,26554 USDC para formar o lote, e não houve conversão. Sustentabilidade contínua ainda sem demonstração econômica.
