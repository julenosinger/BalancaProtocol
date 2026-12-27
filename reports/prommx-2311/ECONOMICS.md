# Economia do Swap na Mainnet 99901

Amostra do bloco 32463569 e auditoria independente do bloco 32463428. Comparação de cenários de compra em unidades decimais. Nenhuma ordem foi enviada.

Os três clientes usam o mesmo executor e a mesma oferta. Cada cenário compara a mesma quantidade de WHYPE e considera o orçamento como limite total. A taxa da pool já integra a entrada no AMM. A coluna condicional ilustra o custo com uma possível política futura e não é um valor disponível para assinatura.

| Versão | Orçamento USDC | Líquido negociado | Taxa pool | Executor | Gas HYPE est. | Débito USDC | Executor % | WHYPE | Débito condicional | Estado |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 2.3.9 | 0.050000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | BELOW_FEE_OR_DUST |
| 2.3.10 | 0.050000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | BELOW_FEE_OR_DUST |
| 2.3.11 | 0.050000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | BELOW_FEE_OR_DUST |
| 2.3.9 | 0.100000 | 0.044356 | 0.000045 | 0.053900 | 0.000498570111000000 | 0.098301 | 54.83 | 0.000622805674311053 | — | HIGH_FEE |
| 2.3.10 | 0.100000 | 0.044356 | 0.000045 | 0.053900 | 0.000498570111000000 | 0.098301 | 54.83 | 0.000622805674311053 | — | HIGH_FEE |
| 2.3.11 | 0.100000 | 0.044356 | 0.000045 | 0.053900 | 0.000498570111000000 | 0.098301 | 54.83 | 0.000622805674311053 | 0.096314 | HIGH_FEE |
| 2.3.9 | 0.250000 | 0.188684 | 0.000189 | 0.053900 | 0.000498570111000000 | 0.242773 | 22.20 | 0.002649341472221843 | — | HIGH_FEE |
| 2.3.10 | 0.250000 | 0.188684 | 0.000189 | 0.053900 | 0.000498570111000000 | 0.242773 | 22.20 | 0.002649341472221843 | — | HIGH_FEE |
| 2.3.11 | 0.250000 | 0.188684 | 0.000189 | 0.053900 | 0.000498570111000000 | 0.242773 | 22.20 | 0.002649341472221843 | 0.240786 | HIGH_FEE |
| 2.3.9 | 0.500000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.10 | 0.500000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.11 | 0.500000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.9 | 1.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.10 | 1.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.11 | 1.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.9 | 5.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.10 | 5.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.11 | 5.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.9 | 10.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.10 | 10.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |
| 2.3.11 | 10.000000 | — | — | 0.053900 | 0.000498570111000000 | — | — | — | — | EXCEEDS_CAPACITY |

BELOW_FEE_OR_DUST indica orçamento insuficiente. EXCEEDS_CAPACITY preserva o limite de 0.005000000000000000 WHYPE, sem inventar execução parcial. HIGH_FEE indica mais de 20% do débito. INDICATIVE ainda exige quatro provas, conta, liquidez, limites, margens e simulação válidos.

## Cobertura observada

O executor detinha 0.002729749069000000 HYPE, 0.000686034474000000 WHYPE e 0.108360 USDC. Ao teto de 0.000719940000000000 HYPE cabem 3 liquidações, ou 2 após reservar 0.000840000000000000 HYPE para um lote. A autorização de conversão exige 0.320000 USDC e saída de pelo menos 0.003800000000000000 WHYPE. A taxa de unwrap de WHYPE foi modelada pelo teto de 0.000060000000000000 HYPE por conversão. Não houve conversão nesta análise.

A projeção considera apenas taxas comprovadas por eventos e transferências, sem tratar saldo de tokens como gas. Protege o custo do histórico mais o teto integral de uma nova operação, descontando somente a receita já recebida na mesma moeda. Também exige uma estimativa calibrada pelo maior consumo observado e pelo maior preço efetivo por unidade nos recibos de cada direção. O limite de 8% sobre o histórico serve para comparar a estimativa com a política existente. O cálculo usa o maior entre o piso calibrado e a cobertura agregada. A conversão usa o piso líquido do lote já descontado o custo máximo de reciclagem. Para uma transação já montada, o modelo de admissão exige nova estimativa em dois RPCs, separa custo projetado e teto e recusa aumentos acima do consentimento. A viabilidade da compra do lote no V5 é verificada separadamente e pode mudar antes de uma conversão real.

| Direção | Tarifa atual | Hipótese protegida | Redução condicional | Resultado |
|---|---:|---:|---:|---|
| Venda WHYPE | 0.000684608283000000 | 0.000608285562360000 | 0.000076322720640000 | REQUIRES_AUTHORIZATION_AND_SERIAL_RESERVATION |
| Compra USDC | 0.053900 | 0.051913 | 0.001987 | REQUIRES_AUTHORIZATION_AND_SERIAL_RESERVATION |

A proposta depende de autorização para alocar a margem do executor e de reserva persistente no único executor. A reserva precisa excluir ordens concorrentes sobre a mesma cobertura, sobreviver a reinícios e permanecer até a finalidade. Reversões, divergências de saldo ou nonces suspendem a redução. Não há promessa de solvência futura do lote. A amostra limitada não estabelece sustentabilidade. O contrato atual fixa a remuneração no intent. Uma devolução posterior exigiria outra operação, com autorização e custo próprios.

[Execução de referência](https://github.com/julenosinger/BalancaProtocol/actions/runs/52162638413) com duas fontes para contratos, saldos e recibos. A oferta pública foi coletada na 2.3.10 e validada com o filtro da candidata. São comparações de uma única fotografia, sem 21 ordens e sem três coletas simultâneas.

A [compra histórica do proprietário](https://elysium.kinetiq.xyz/tx/0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b) debitou 59.775 unidades mínimas de USDC. A pool recebeu 5.875 dessas unidades, incluindo 6 de taxa. O executor recebeu 53.900. O usuário recebeu 83.478.132.202.480 wei de WHYPE. O custo nativo efetivo foi 751.007 × 501.000.000 wei, ou 0,000376254507 HYPE. A parcela do executor nessa operação foi 90,17%. Converter o custo nativo ao preço da operação dá aproximadamente 0,026452 USDC arredondados para cima. Esse cálculo não inclui o custo futuro de converter as receitas em HYPE.

A queda condicional de 11,15% na tarifa de venda e 3,69% na de compra não representa uma queda equivalente no débito total. Alterar o valor no cliente faria a ordem divergir da tabela aceita pelo executor original. A versão pública conserva o valor que ele aceita. A proposta em admission.cjs exige reserva serial, conciliação da carteira, cotação vigente, simulação do pedido e uma nova verificação de cobertura para os bytes finais. O modelo SQLite de testes não guarda ordens reais. Qualquer alteração do serviço compartilhado exigirá uma autorização separada.
