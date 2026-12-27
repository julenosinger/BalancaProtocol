# Conferência do executor depois da variação de reservas

A observação da mudança de reservas motivou uma leitura adicional da Mainnet 99901. O [job de leitura](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166688673) confere Kinetiq e dRPC. O relatório econômico anterior continua sendo uma comparação histórica de tarifas no mesmo quadro.

| Bloco comum | Estado | Nonce | HYPE | WHYPE | USDC |
|---:|---|---:|---:|---:|---:|
| 32461125 | Finalizado à época | 3 | 0,002729749069 | 0,000686034474 | 0,108360 |
| 32471563 | Incluído à época | 6 | 0,0016886804202 | 0,00205525104 | 0,162260 |

O nonce pendente informado por ambos também era 6. A primeira tentativa exigia igualdade entre o nonce finalizado e o pendente. As leituras de blocos distintos explicam a recusa. Agora o verificador busca cada transição de nonce, verifica o hash canônico do bloco nas duas fontes, a posição da transação, o recibo, o remetente, o destinatário, o evento Settled e os fluxos de tokens. A conciliação do saldo de inclusão ocorre separada do saldo finalizado. A coluna de capacidade para decisões financeiras permanece nula enquanto houver mudança sem finalidade comprovada.

| Nonce e recibo | Bloco | Débito total | Taxa do executor | Taxa da pool em USDC | Recebimento | Gas usado | Custo em HYPE |
|---|---:|---:|---:|---:|---:|---:|---:|
| [3](https://elysium.kinetiq.xyz/tx/0x46cf78478d5d2932e677408ae81d6d85fd0108fbaa68e9b1648356c75a549df1) | 32466093 | 0,002 WHYPE | 0,000684608283 WHYPE | 0,000093 | 0,092239 USDC | 730447 | 0,000365953947 |
| [4](https://elysium.kinetiq.xyz/tx/0xe0e02bf4837c5b43b5464aef88f1ad3e72bdcf9b96db53d3342bea3e75e9a374) | 32470612 | 0,002 WHYPE | 0,000684608283 WHYPE | 0,000093 | 0,092079 USDC | 670020 | 0,000335881026 |
| [5](https://elysium.kinetiq.xyz/tx/0x874671728d527d7871d085cb0f4b3f64e62cd0e1ccaeb83beea1e77e5a3f602c) | 32471215 | 0,242886 USDC | 0,053900 USDC | 0,000189 | 0,002658191023286309 WHYPE | 676978 | 0,0003392336758 |

Os três recibos indicam sucesso e inclusão. O V5 foi acessado pelo roteador compartilhado. Não foi possível atribuí-los a uma publicação específica pelo recibo. O agente não assinou nem transmitiu operações nesta fase. Os registros de Activity testados automaticamente com a interface correspondem aos três recibos mais antigos do relatório [BROWSER.md](BROWSER.md).

A redução de 0,0010410686488 HYPE equivale à soma dos três custos efetivos. As duas remunerações em WHYPE somam 0,001369216566 WHYPE e a remuneração em USDC é 0,053900 USDC. As unidades de token não pagam gas diretamente. Na altura incluída, o saldo nativo comportava aritmeticamente duas liquidações ao máximo de 0,00071994 HYPE, ou uma após separar 0,00084 HYPE. Faltavam 0,157740 USDC para atingir o lote autorizado de 0,32 USDC. Esta conta não considera intenções ainda fora da cadeia. Antes de qualquer uso é indispensável rever saldo, reservas de gas, nonce, compromissos e finalidade. Nenhuma reciclagem, alocação de saldo ou transferência foi acionada pelo agente.

O arquivo ledger/final-ledger.json no pacote contém os hashes, preços efetivos e âncoras desta leitura. Um novo estado deve ser verificado independentemente dos dados históricos aqui registrados.

## Atualização da finalidade e conversão de WHYPE

Uma [segunda verificação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52169239880) confirmou o avanço da finalidade e interrompeu a conciliação restrita a swaps em IDENTITY no nonce 6. O destino era outro contrato. Uma [verificação específica](https://github.com/julenosinger/BalancaProtocol/actions/runs/52169696981) confirmou separadamente os três hashes de swaps nos dois RPCs, desta vez finalizados, e identificou uma operação de conversão de WHYPE no nonce 6. O arquivo canonical/receipts.json preserva os dois estados.

| Bloco comum | Estado na leitura mais recente | Nonce | HYPE | WHYPE | USDC |
|---:|---|---:|---:|---:|---:|
| 32476539 | Finalizado | 6 | 0,0016886804202 | 0,00205525104 | 0,162260 |
| 32479537 | Incluído | 7 | 0,0030353262792 | 0,000684608283 | 0,162260 |

Na [transação do nonce 6](https://elysium.kinetiq.xyz/tx/0x586943cb52e03a43357ac407e3f09ac6e40981a0243f92eb6be78874dda4fa2f) no bloco 32476984, o executor chamou withdraw(uint256) do WHYPE. O contrato registrou Transfer do executor para o endereço zero. O valor foi de 0,001370642757 WHYPE. O limite assinado era de 100.000 unidades a até 0,511051 gwei, total de 0,0000511051 HYPE, dentro do teto da conversão. O gasto efetivo foi de 47.898 × 0,501 gwei, ou 0,000023996898 HYPE. A variação nativa líquida foi de +0,001346645859 HYPE. A transação estava incluída, com finalidade ainda pendente na altura comum consultada. O nonce pendente também era 7. Não há evidência no recibo da origem do disparo fora da blockchain.

Os três swaps de venda observados desde o início do executor consumiram ao todo 0,001209506790 HYPE. A conversão incluída já reporia esse custo com 0,000137139069 HYPE líquidos excedentes, restando ainda WHYPE. As três compras gastaram 0,0011018127898 HYPE e geraram 0,162260 USDC. Esse USDC ainda não é gas utilizável. O saldo nativo após a conversão comportaria quatro liquidações ao teto, ou três descontando o teto do lote. Até a finalidade e uma nova leitura de compromissos, isso é apenas capacidade aritmética.

O modelo de admissão isolado recusa histórico incompleto ou com nonces fora da sequência de liquidações. A conversão exige que o diário persistente passe a reconciliar também recibos de reciclagem e o saldo remanescente, antes de reservar excedente para uma tarifa menor. Não se deve usar a fotografia anterior de três recibos para autorizar despesas atuais. O relatório de conferência é somente leitura.
