# Liquidações financeiras reais · 99901

| Evidência | Venda | Compra |
|---|---:|---:|
| Carteira | `0x6903eB5d8796f60554f8AD9cfD64C920F6230C57` | `0x003337e5FC6E292518Fe382F549ea3233e5Cc98a` |
| Status | Finalized, 1 | Finalized, 1 |
| Bloco | 32.392.996 | 32.393.401 |
| Nonce do executor | 0 | 1 |
| Quantidade | 0,002 WHYPE | 0,002 WHYPE |
| Débito máximo assinado | 0,002686034474 WHYPE | 0,196099 USDC |
| Débito efetivo | 0,002686034474 WHYPE | 0,195396 USDC |
| Mínimo assinado | 0,138417 USDC | 0,002 WHYPE |
| Crédito verificado | 0,138891 USDC | 0,002 WHYPE |
| Taxa da pool incluída | 0,000140 USDC | 0,000141 USDC |
| Taxa do executor incluída | 0,000686034474 WHYPE | 0,054460 USDC |
| Estimativa coincidente | 1.228.896 | 980.920 |
| Limite assinado | 1.413.231 | 1.128.058 |
| Gas consumido | 1.013.317 | 771.107 |
| Custo efetivo | 0,000507671817 HYPE | 0,000386324607 HYPE |
| Transferências registradas | 5 | 6 |
| Envios por ordem | 1 | 1 |

- Venda [0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25](https://elysium.kinetiq.xyz/tx/0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25)
- Compra [0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8](https://elysium.kinetiq.xyz/tx/0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8)

Os recibos passaram pela [reconstrução independente em Kinetiq e dRPC](https://github.com/julenosinger/BalancaProtocol/actions/runs/52137373459). Os provedores inicialmente divergiram no avanço de finalidade. Ambos chegaram ao bloco finalizado 32.405.511. Cada recibo contém um Settled com o identificador do intent, um Swap e um AtomicTrade. Os dois últimos coincidem no identificador do negócio. Origem, destinatário e débito foram conferidos. Na compra, o adaptador recebeu 0,196099 USDC e devolveu 0,000703 USDC na mesma transação. Assim, a redução de allowance excedeu o débito líquido em 0,000703 USDC. O arquivo mainnet.json inclui os identificadores dos eventos, as transferências, custos, blocos e saldos canônicos no bloco anterior e no bloco da operação. O histórico dos dois endereços apresentou um registro por hash.

| Carteira | WHYPE antes | WHYPE depois | USDC antes | USDC depois |
|---|---:|---:|---:|---:|
| Vendedora | 0,0028 | 0,000113965526 | 0 | 0,138891 |
| Compradora | 0 | 0,002 | 0,24 | 0,044604 |
| Executor | 0 | 0,000686034474 | 0 | 0,054460 |

O saldo nativo do executor passou de 0,004 para 0,003106003576 HYPE no encerramento dos testes. Os dois testes custaram 0,000893996424 HYPE, dentro do limite de 0,00143988. As respectivas allowances restantes foram 0,000113965526 WHYPE e 0,043901 USDC. Os dois nonces de autorização avançaram de zero para um. Houve duas reservas de transmissão distintas, dois hashes e dois recibos. Os quatro intents de venda anteriores não produziram hash. As permissões de teste foram consumidas.

## Preparação anterior preservada

| Preparação existente | Bloco | Recibo |
|---|---:|---|
| Gas do executor | 32123649 | [0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d](https://elysium.kinetiq.xyz/tx/0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d) |
| HYPE da vendedora | 32123788 | [0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6](https://elysium.kinetiq.xyz/tx/0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6) |
| Gas da compradora | 32123980 | [0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a](https://elysium.kinetiq.xyz/tx/0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a) |
| USDC da compradora | 32124142 | [0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec](https://elysium.kinetiq.xyz/tx/0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec) |
| Wrap | 32129791 | [0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2](https://elysium.kinetiq.xyz/tx/0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2) |
| Aprovação de venda | 32129814 | [0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1](https://elysium.kinetiq.xyz/tx/0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1) |
| Aprovação de compra | 32129802 | [0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896](https://elysium.kinetiq.xyz/tx/0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896) |

A [leitura antes das operações](https://github.com/julenosinger/BalancaProtocol/actions/runs/52127142245) confirmou a suficiência dos saldos e allowances. A expiração anterior foi confirmada separadamente no bloco finalizado 32.390.766. Nenhum novo financiamento, wrap, aprovação, contrato, saque ou alteração administrativa do V5 foi necessário. As reservas variaram com os swaps.
