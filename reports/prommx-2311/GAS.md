# Gas por operação e rede

## Política na candidata

O módulo `vault/gas2311.cjs` usa quantidades inteiras e duas fontes. Confere chain ID, base fee e hash do bloco comum, recusa divergências e limita o afastamento dos topos a oito blocos. Pede eth_estimateGas sobre a chamada sem o envelope anterior, eth_gasPrice, eth_feeHistory de cinco blocos e eth_maxPriorityFeePerGas. Quando há histórico recente usa a mediana das recompensas p50. Na ausência de histórico usa a sugestão de prioridade e, se necessário, o excedente positivo do preço sobre a base. No formato legado emite gasPrice. Qualquer falha na estimativa obrigatória bloqueia o envio.

O maior consumo estimado pelos dois provedores recebe uma margem única de 15% para definir o limite arredondado para cima. A projeção usa as unidades estimadas, sem essa margem. O preço inclui a prioridade uma única vez. A taxa máxima cobre a maior base atual ou prevista mais a prioridade. O máximo de gasto é limite × taxa máxima. O recibo registra gas usado × preço efetivo. A carteira pode modificar o envelope antes de assinar. Verifique a transação final na extensão.

| Caminho | Uso efetivo |
|---|---|
| Aprovação e cancelamento do swap V5 | Nova consulta antes da entrega à carteira, sem aumentar os limites revisados |
| Aprovação, entrada e saída LP | Mesma verificação e comparação do preview com eth_call, dependente de contrato futuro |
| Swap pago pelo executor | O servidor operacional mantém o controle. A política nova, isolada, usa o histórico antes das provas e exige reestimativa com os dados completos após as provas |
| Reciclagem | Modelo isolado com custo cumulativo por lote e validação das taxas recebidas. Nenhuma conversão acionada |
| Criação | Estimador sem transmissão. Nonce e argumentos reais pendentes. As operações dependentes precisam de novo eth_estimateGas depois da implantação das dependências |

Os limites anteriores continuam vinculantes. Por liquidação, no máximo 1.420.000 unidades e 0,507 gwei por unidade, limitados também a 0,00071994 HYPE. O valor de 0,507 gwei só é um teto. O limite do lote de reciclagem segue em 0,00084 HYPE. A taxa do executor é um componente distinto do débito assinado. Um gasto acima do limite exige revisão e novo consentimento. Não existe devolução automática da diferença via nova transferência.

## [Medição de criação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52162286182)

Foram usados endereços sintéticos. Não use os dados de criação do arquivo UNDEPLOYED-FIXTURE para assinatura.

| Rede e bloco | Artefato | Estimativa | Limite | Preço e máximo em gwei | Projeção HYPE | Teto teórico HYPE |
|---|---|---:|---:|---:|---:|---:|
| 99901 / 32462997 | Controlador | 3871462 | 4452182 | 0,5 | 0,001935731 | 0,002226091 |
| 99901 / 32463001 | AMM | 8262867 | 9502298 | 0,50005 | 0,00413184664335 | 0,0047516241149 |
| 99801 / 38620948 | Controlador | 3875985 | 4457383 | 0,1 | 0,0003875985 | 0,0004457383 |
| 99801 / 38620952 | AMM | 8272279 | 9513121 | 0,1 | 0,0008272279 | 0,0009513121 |

A prioridade observada foi zero. Os dois provedores confirmaram cada estimativa. Na Testnet, as duas URLs podem compartilhar infraestrutura. As quatro etapas também passaram em eth_simulateV1, sem alterar saldo ou código de conta por override. A simulação encadeada da Mainnet registrou 3.807.852 unidades para o mandato e 478.802 para ativar. São medições simuladas, sem teto autorizado e sem recibos. O checkpoint posterior exige cálculo próprio. Não somar essas medidas como orçamento definitivo.

## Recuperação e segurança

Uma intenção interrompida precisa ser reconciliada pelo domínio de assinatura, conta, nonce e hash antes de qualquer outra ação. O estado local bloqueia nova entrega de uma transação LP ambígua. A recuperação por hash exige coincidência do remetente e calldata nos dois RPCs. O registro de inclusão depende dos eventos e das transferências exatas. A finalidade exige confirmação independente do bloco. Em caso de troca de conta ou rede, reabrir somente na conta e rede originais. Não presumir falha pela ausência do hash no navegador.
