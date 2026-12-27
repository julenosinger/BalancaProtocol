# PROMMX 2.3.9 · Validação financeira

## Estado verificado

A [leitura por dois RPCs](https://github.com/julenosinger/BalancaProtocol/actions/runs/52108624757) comparou a rede, código, proxies, saldo, aprovação e nonce. A fotografia usa o bloco 32.330.781, hash `0x5bcab480e2e5ab0c649c95c27e27b6edcd4eb425caffd5e8c5abfa9c367d0c8d`, em 27/12/2026, 09h29min37s de Brasília. O bloco finalizado comum foi 32.322.138. Seu timestamp excede a expiração das ordens anteriores. Trata-se de uma amostra histórica. Antes de assinar, a validação deve ser repetida no estado canônico.

| Conta | HYPE | Ativo preparado | Allowance do adaptador | Nonce confirmado e pendente | Nonce de intent |
|---|---:|---|---|---|---:|
| Executor | 0,004 | — | 0 | 0 e 0 | 0 |
| Vendedora | 0,000064357938 | 0,0028 WHYPE | 0,0028 WHYPE | 2 e 2 | 0 |
| Compradora | 0,000031768149 | 0,24 USDC | 0,24 USDC | 1 e 1 | 0 |

A verificação posterior de nonce no bloco 32.330.809 foi consistente. Não há déficit demonstrado nessa amostra. Nenhum financiamento, wrap ou aumento de allowance foi solicitado.

## Sete recibos preparatórios históricos

| Operação | Bloco | Hash público |
|---|---:|---|
| HYPE do executor | 32123649 | [0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d](https://elysium.kinetiq.xyz/tx/0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d) |
| HYPE da vendedora | 32123788 | [0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6](https://elysium.kinetiq.xyz/tx/0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6) |
| HYPE da compradora | 32123980 | [0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a](https://elysium.kinetiq.xyz/tx/0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a) |
| USDC da compradora | 32124142 | [0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec](https://elysium.kinetiq.xyz/tx/0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec) |
| Wrap da vendedora | 32129791 | [0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2](https://elysium.kinetiq.xyz/tx/0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2) |
| Allowance de WHYPE | 32129814 | [0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1](https://elysium.kinetiq.xyz/tx/0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1) |
| Allowance de USDC | 32129802 | [0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896](https://elysium.kinetiq.xyz/tx/0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896) |

Os sete recibos estão finalizados. A [criação anterior](https://elysium.kinetiq.xyz/tx/0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397) também é distinta de uma liquidação.

## Cotação de 0,002 WHYPE no bloco 32.330.892

| Direção | Livro em USDC | V5 em USDC | Taxa da pool estimada | Limite antes da remuneração |
|---|---:|---:|---:|---:|
| Venda | 0,137600 | 0,137366 | 0,000138 | Piso de 0,136912 USDC |
| Compra | 0,137878 | 0,139407 | 0,000140 | Teto de 0,140104 USDC |

A compra usa o preço V5 com ajuste de estoque e taxa, diferença de 0,001529 USDC sobre o livro. O teto da compra é arredondado para baixo depois de aplicar 50 pontos-base. A venda usa o maior entre o piso V5 de 0,136680, o piso externo de 0,136912 e o mínimo de 0,12. As quantias são inteiras nas precisões de cada token. Essa amostra não autoriza reutilizar uma cotação vencida.

## Liquidações

| Operação | Limite global | Recibo de swap |
|---|---|---|
| Venda de 0,002 WHYPE | Até 0,0028 WHYPE e pelo menos 0,12 USDC líquidos | Pendente |
| Compra de 0,002 WHYPE | Até 0,24 USDC | Pendente |

Sem recibos de swap, faltam os eventos Settled, Swap, AtomicTrade e Transfer, as diferenças finais de saldo e allowance, o custo efetivo, a taxa do executor, a verificação de unicidade e a prova de Activity. Os hashes acima não devem ser usados para preencher essas lacunas.

## Revalidação às 10h17min49s de Brasília

A [nova verificação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52114316475) no bloco 32.347.184 e com finalidade comum em 32.336.802 confirmou os mesmos saldos, os sete recibos e as mesmas aprovações. O hash do bloco lido foi `0xffe0627ca124d02d8bd46308ab8bb23a41ad8a7b870c8d8d9dc68471feeacbe2`. Os nonces continuaram iguais no bloco 32.347.211. Não houve reaproveitamento de uma ordem expirada.

O quadro independente de preço no bloco 32.347.319 estimou compra em 0,139903 USDC contra 0,138307 no livro e venda em 0,137881 USDC contra 0,138027 no livro. Para a compra, o teto V5 antes da remuneração era 0,140602 USDC. Para a venda, o piso externo de 0,137337 USDC era mais protetivo que o piso V5 de 0,137192 USDC. A leitura deve ser renovada na execução.
