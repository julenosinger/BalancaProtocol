# PROMMX 2.3.8 · Execução do swap

**A comprovação chega ao pedido EIP-1193 interceptado e às simulações independentes. Não houve assinatura do trader, envio real ou liquidação.** [Actions 51983378237](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983378237) verificou o leitor da versão 21 publicado em [Mainnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) e [Testnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview). O código corresponde a [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8).

## Estado real durante a validação

| Leitura | Elysium 99901 | Elysium 99801 |
| --- | --- | --- |
| Bloco consultado | 31.969.385 em Kinetiq e PublicNode, mesmo hash | 38.419.838 em Kinetiq |
| Mercado V5 | Aberto, revisão 8 e sequência 1 | Pausado |
| WHYPE e USDC em reserva | 0,01 e 0,70 | 0 e 0 |
| WHYPE e USDC da conta consultada | 0,09 e 1,357064 | 0,001 e 15 |
| HYPE nativo | 0,093338079071401793 | 0,01695640019404 |
| Allowance WHYPE e USDC | 0,003 e 0 | 0 e 0 |
| Margem mínima | 10 USDC | 10 USDC |
| HyperCore | Registrada, livre e patrimônio 11,8 USDC | Sem registro, livre 0 no corte verificado |
| Operator | Endereço zero | Endereço zero |

Os exemplos usam a carteira pública 0x228DD6CfE98D736B2EF5e21e3E9e520528549822 na Mainnet e outra conta 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d na Testnet. A leitura da conta pública dispensa controle da respectiva carteira. São checkpoints históricos, não recomendações de preço ou saldo disponível agora.

A conta de hedge 0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF foi conferida na Hyperliquid Info e no HyperEVM 999 L1Read. A resposta de modo de abstração foi disabled. A margem usada, posição HYPE e ordens abertas eram zero. O livro contábil do mandato ainda registrava margem zero antes do swap. Os dois componentes independentes apresentaram 11.800.000 unidades de seis casas nas simulações. A revisão V5 admitiu reconciliação atômica nesse estado, sem reconciliação prévia independente. Não ocorreu gravação. O limite de swap consultado era 0,005 WHYPE. Um lote externo precisa respeitar seus próprios mínimos. O tamanho de uma ordem de hedge não é o tamanho mínimo do swap. O Operator continua revogado e o limite de ordem consultado era zero. Não foi estimado capital de executor real, pois não há executor do protótipo em produção.

## Fluxo observável

1. A carteira seleciona a rede e a conta. Saldos e prefetch não autorizam envio. A preparação verifica estado da implantação, preço e limites. O nonce do trader é lido no mesmo bloco em uma consulta separada do lote de 64.
2. A venda tem débito conhecido. Com allowance suficiente segue direto à simulação. Se faltar, prepara apenas o valor exato sem coletar as quatro provas. Uma allowance menor e não nula pode exigir redefinição para zero em revisão separada. A compra informada em USDC usa o custo da cotação assinada para fixar a aprovação exata.
3. Depois da inclusão verificada da aprovação, o cliente confere a allowance e retoma o mesmo tamanho e direção. O registro acompanha finalidade separadamente. A inclusão de aprovação não é autorização de swap. Se o novo custo exceder o permitido, a operação fica bloqueada até nova decisão.
4. A revisão exibe os limites econômicos. A confirmação reutiliza simulação ainda atual ou renova evidências em tentativas limitadas. São validados conta, chain ID, canonicidade, nonce nos dois caminhos, revisão, gas, resultado do eth_call atual e prazo mínimo. Falha impede o pedido. Nenhum erro de leitura repete o envio.
5. O diário local e o bloqueio de concorrência reservam a operação. Rejeição explícita 4001 libera o pedido. Resultado incerto deve ser recuperado pelo hash. Só o recibo canônico e os eventos pertinentes dão suporte à atualização financeira. A verificação real de pós-liquidação ainda depende do titular.

## Provas e simulações da Mainnet

| Operação independente | Bloco da prova | Entrada | Saída | Taxa da pool em USDC | Provas | Gas simulado do swap |
| --- | --- | --- | --- | --- | --- | --- |
| Venda | 31.971.870 | 0,001 WHYPE | 0,069869 USDC | 0,000070 | 4 em 6.195 ms | 790.168 |
| Compra | 31.972.123 | 0,070869 USDC | 0,001 WHYPE | 0,000071 | 4 em 6.318 ms | 785.532 |

O eth_simulateV1 da Kinetiq executou cenários independentes, ambos a partir das reservas reais. A venda não precisou de aprovação. A compra incluiu uma aprovação simulada com 56.350 de gas. As duas simulações projetaram sequência 2, revisão 14 e eventos Checkpoint, Observation, Capital, Capital, Swap, HedgeRequested e AtomicTrade. O resultado de uma simulação não foi usado como saldo inicial da outra.

| Simulação | Reservas projetadas em WHYPE e USDC | Carteira projetada em WHYPE e USDC |
| --- | --- | --- |
| Venda | 0,011 e 0,630061 | 0,089 e 1,426933 |
| Compra | 0,009 e 0,770798 | 0,091 e 1,286195 |

### Identidades verificadas por ambiente

| Papel | Mainnet | Testnet |
| --- | --- | --- |
| witness | 0xB3aBA356DeB5a73f922D30acCe4935a7667A0cb4 | 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 |
| reconciler | 0x4527c601cf8972dD984021962596c7C181Cf4657 | 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 |
| reporter | 0x78B494BB088aEAF70CD1E6D29991E204C17f70a5 | 0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8 |
| verifier | 0x3d0b424aa6F0F0770Bc3549984E6900B5C3c625e | 0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33 |

A verificação de identidade e conexão nas duas redes foi feita por [Actions 51976472504](https://github.com/julenosinger/BalancaProtocol/actions/runs/51976472504). A recuperação das quatro assinaturas das operações públicas abrangeu a Mainnet. O modo CONTINUOUS_PUBLIC não exigiu permissão por trader. Três endereços sem papel administrativo receberam quatro provas cada, dois em paralelo, e nenhuma transação. Não houve liquidação com carteira independente. A Testnet sem reserva e com conta sem registro não forneceu swap real elegível.

## Chamadas à carteira na versão 21

| Tela, adaptador | Pedido único observado | Confirmação até pedido | Evidência e inclusão restantes |
| --- | --- | --- | --- |
| Overview, Rabby | swapAtomic · 0xa6b3ad6a | 715 ms | 5.999 e 10.999 ms |
| Trading, MetaMask | swapAtomic · 0xa6b3ad6a | 708 ms | 5.917 e 10.917 ms |
| Overview, Rabby | approve USDC · 0x095ea7b3 · 0,071271 | 5.044 ms | Não se aplica |

Todos os pedidos foram recusados localmente pelo adaptador com código 4001. A cotação da terceira linha não é a simulação de compra da tabela anterior. São rodadas diferentes. As capturas da revisão pertencem ao navegador do Preview. Não são capturas de extensões reais.

O exercício de continuidade reproduziu o nonce e a allowance anteriores à primeira aprovação do titular em um navegador isolado. O adaptador retornou o hash já existente uma vez. A conferência do recibo, as leituras posteriores e as provas vieram da rede. As duas execuções, português e inglês, registraram uma aprovação com zero pedidos de prova, seguida da revisão de 0,001 WHYPE e um único pedido de swap mesmo com duplo clique. Preparação da aprovação em 4.868 e 4.356 ms. Nenhuma aprovação foi repetida na rede.

## Recibos anteriores

- [Arbitrum, depósito](https://arbiscan.io/tx/0x42df3039fac63bb8754ade6fc64602ec2f18bb6b91e4b93956016b0ca3cc666d) no bloco 536.725.449, verificado pelos RPCs da Arbitrum e dRPC. O evento de saída indica 12 USDC. A margem de 11,8 USDC vem da leitura da conta. O recibo isolado não determina a razão da diferença.
- [Aprovação WHYPE de 0,001](https://elysium.kinetiq.xyz/tx/0x92d189188931015822bb43aa3d2e38f176a9a9c5260d520e1a46ab04bb3f7841) no bloco 31.533.246 e [aprovação de 0,002](https://elysium.kinetiq.xyz/tx/0x4f9545114f540b3b863bc190676bc20c7c59d4f9b13123d5342b5b9871a323e7) no bloco 31.536.624, finalizadas em ambos os provedores. O histórico registrou uma [zeragem intermediária](https://elysium.kinetiq.xyz/tx/0x93f011074d8069d72a7be72ee2543d5ac0ff9ee4c5d68a19a5e95d55d77590ba) no bloco 31.536.208. Não se somam aprovações. A allowance atual do corte foi consultada diretamente.
- A consulta de arquivo da Kinetiq obteve os quatro estados anteriores em [Actions 51980272979](https://github.com/julenosinger/BalancaProtocol/actions/runs/51980272979). A segunda origem recusou leituras profundas. O job teve falhas separadas de tradução do teste e acesso L1. As duas confirmações de recibo foram repetidas com sucesso em [Actions 51983378237](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983378237).

Nenhum desses hashes comprova swap. O procedimento do titular está em [Prontidão](./PROMMX-2.3.8-HACKATHON-READINESS.md).
