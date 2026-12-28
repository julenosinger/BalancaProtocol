# PROMMX 2.3.12 · Economia e execução

## Referência on-chain

Kinetiq e dRPC forneceram os mesmos recibos, transferências, bloco canônico e nonces. Cada chamada a execute contém quatro provas distintas. O artefato owner-receipt.json guarda os eventos econômicos verificados nas duas fontes e omite as assinaturas. São operações do proprietário anteriores à 2.3.12.

| Operação | Bloco | Nonce do dono | Nonce do executor | Débito | Recebido | Pool, USDC | Executor | Gas usado / limite | HYPE consumido na liquidação |
|---|---:|---|---:|---|---|---:|---|---|---:|
| Venda 1 | 32734738 | 4 → 5 | 9 | 0,001 WHYPE | 0,021501 USDC | 0,000022 | 0,000684608283 WHYPE | 683706 / 1008935 | 0,000342536706 |
| Compra | 32735691 | 5 → 6 | 10 | 0,069413 USDC | 0,000223541025782690 WHYPE | 0,000016 | 0,053900 USDC | 676965 / 999011 | 0,000339159465 |
| Venda 2 | 32749049 | 6 → 7 | 11 | 0,001 WHYPE | 0,021651 USDC | 0,000022 | 0,000684608283 WHYPE | 670013 / 988782 | 0,00033571001365 |

A compra gastou 0,015513 USDC no AMM. A taxa da pool já entra no valor pago em compras e sai do produto em vendas. Na venda, 0,000315391717 WHYPE chegaram ao AMM. O gas da transação de aprovação da carteira é uma despesa separada, que depende de allowance e recibo próprios. O executor paga o gas de liquidação. Somá-lo de novo ao débito do usuário duplicaria o custo.

## De onde veio a diferença

O código instalado considera o maior valor entre consumo acrescido de 8% e a maior estimativa dos provedores acrescida de 0,25%, limitado pelas unidades permitidas. O diário inclui as primeiras operações mais caras. Aplicar a inversa inteira do limite de 115% e conferir novamente o arredondamento identifica 1.228.896 e 980.920 unidades estimadas nos primeiros recibos. Multiplicadas por 1,0025 e arredondadas para cima, produzem 1.231.969 e 983.373. A reserva de 15% protege o envio e não deve entrar como consumo realizado.

Na venda 2 a tabela cobrou 1.231.969 × 507.000.000 wei mais 60.000.000.000.000 wei para conversão. O custo efetivo foi 670.013 × 501.050.000 wei. A diferença nominal de 0,00034889826935 antes de outras despesas equivale a 0,0002815680538 pelo número de unidades, 0,00000733021555 pelo preço e 0,000060 pela provisão. Não há evidência suficiente para reconhecer o total como lucro.

Na compra a conversão conservadora usa 0,32 USDC por 0,0038 WHYPE e desconta 0,00084 HYPE do lote para reciclagem. Sobram 0,00296 HYPE equivalentes. O arredondamento para cima de 983.373 × 507.000.000 × 320.000 / 2.960.000.000.000.000 produz 53.900 micro-USDC. Cobrar outra provisão sobre esse valor seria duplicação. Os saldos USDC ainda não convertidos não são saldo de gas.

## Execução e custos internos

O dRPC entregou callTracer com totais iguais aos três recibos. A Kinetiq respondeu HTTP 401 ao método de rastreamento. O segundo provedor confirmou os recibos. O detalhamento de opcodes da última venda não foi obtido. Não é possível isolar o custo líquido de SSTORE, reembolsos ou emissão dos logs só pelo recibo.

| Categoria na última venda | Chamadas observadas | Gas inclusivo |
|---|---:|---:|
| Recuperação de assinaturas | 5 | 15000 |
| Contrato de provas | 2 | 138471 |
| Getters nonces | 2 | 4028 |
| TransferFrom | 2 | 41414 |
| Transfer | 3 | 42687 |
| Aprovações internas | 2 | 28586 |
| BalanceOf | 22 | 59534 |
| Mandato | 20 | 287462 |
| AMM, incluindo getters e chamadas aninhadas | 50 | 649608 |

Cada linha inclui subchamadas. Somá-las produziria dupla contagem. O contrato de provas inclui verificações de identidade. A remuneração é transferida com as demais movimentações de tokens. Chamadas de saldo medem entradas e saídas líquidas. A revisão não suprimiu essas garantias. Não houve mudança de contrato.

## Redução acessível sem mudar o executor

O botão Unir rascunhos no Overview compara dois limites novos no mesmo sentido e quadro. A soma menos uma tarifa produz um único valor para o fluxo normal de revisão. O aplicativo compara débito esperado, saída, teto e limite do AMM e recusa a operação conjunta caso o resultado estimado piore. A comparação não prevê a alteração do mercado entre duas liquidações futuras. O botão não cria ordem, não reúne assinaturas e não retoma pedidos pendentes. Requer uma nova revisão normal, com verificação de saldo, allowance, cotação, rede e nonces. Em caso de dúvida sobre uma operação passada, consulte Activity antes de negociar.

Dois rascunhos de 0,001 WHYPE com a tarifa histórica permitem solicitar o mesmo tamanho agregado ao AMM pagando no máximo 0,001315391717 WHYPE em uma negociação. A diferença nominal em remuneração é 0,000684608283 WHYPE. Só um recibo novo comprovará a realização. Uma ordem isolada continua pagando a tabela compartilhada.

## Política por versão, preparada e desligada

A proposta em automation/live2312/policy.cjs usa o pico dos três últimos consumos finalizados de cada sentido para operações recorrentes e o maior consumo de conversão confirmado. Primeira utilização e conta sem contrato pessoal verificável ficam na rota anterior. A amostra é pequena. A política exige nova avaliação quando o preço subir, o gas necessário mudar ou as reservas caírem. Não prevê margem operacional fixa, aporte, débito posterior nem estorno automático. O contrato transfere a taxa exata do consentimento. A calibração vale para ofertas futuras.

A fotografia CALIBRATION.json usa os preços 500.250.000 e 500.000.000 wei. O resultado condicional é 0,000365984901 WHYPE, incluindo 0,0000239609745 para conversão, e 0,040616 USDC, com reciclagem descontada no denominador. As diferenças são 46,54% e 24,65%. A fotografia compara orçamentos de entrada. A execução exata da compra pode gastar menos USDC. Os valores não são ofertas assináveis e não constituem pisos de gas.

A estimativa da transação assinável ainda deve ser obtida em duas fontes com calldata real, cabeçalho comum e nova validação antes da entrega. A camada de gas usa eth_estimateGas, eth_gasPrice, base fee, mediana do histórico e prioridade quando disponíveis. A carteira preserva o tratamento legacy e EIP-1559. A rota do executor instalado assina tipo 2, portanto o módulo em espera recusa outro formato. Não foi medido o tempo de criação das quatro provas em novas operações.

A soma dos limites de liquidação, lote e conversão é 0,00161994 HYPE. O módulo exige saldo nativo atual suficiente, diário reconciliado, ausência de compromissos concorrentes, cobertura mesmo ao teto e controle de lote. A proteção suspende preços que ultrapassem o orçamento. A conversão mínima continua condicional à liquidez, preço, limites e finalidade. O nonce público pendente não exclui ordens privadas ainda sem assinatura. Verificar a fila canônica e as tarefas de reciclagem é indispensável antes de qualquer ativação.

## Caminho direto

IntentSettlement239 aceita o próprio titular como executor quando a taxa é zero. Isso ainda exige os dois nonces, autorização EIP-712, validação ECDSA ou ERC-1271, allowance e provas atuais para o trader correto. Uma chamada a swapAtomic como usuário altera o spender e o trader, exige sua própria aprovação e não herda automaticamente a validação do roteador. A rota pública atual não expõe concessão de provas para esse uso. Não se mediu ganho líquido de gas, tempo ou confiabilidade para as alternativas. O preview mantém a liquidação patrocinada e a revisão de aprovações por transação.
