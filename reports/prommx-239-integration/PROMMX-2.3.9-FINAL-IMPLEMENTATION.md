# PROMMX 2.3.9 · Implementação final

O [Swap](https://prommx-swap.julenosinger.workers.dev/) abre a interface original de WHYPE/USDC em Elysium Mainnet 99901. A rota usa os contratos existentes e foi aberta após a confirmação canônica da compra e da venda. Veja [os recibos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52137373459) e [a execução do Chrome](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990111).

A recuperação incorporou os onze arquivos originais e as revisões posteriores. A interface e os consumidores públicos ficam no repositório. Os módulos de custódia, persistência e reconciliação são mantidos no ambiente privado. Foram conferidos os módulos implantados, as versões ativas e a separação entre o executor e as carteiras usadas na validação. A branch main e a administração do AMM foram preservadas.

## Identidades implantadas

| Item | Endereço |
|---|---|
| IntentSettlement239 | `0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633` |
| Trader239 | `0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797` |
| AtomicAMM V5 | `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` |
| Executor | `0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66` |

## Caminho de uma ordem

O usuário conecta a carteira, informa o valor, verifica o preço do V5 e as taxas e autoriza o token somente quando a allowance não cobre o limite. A carteira assina o intent. O executor recebe a ordem, coleta provas de quatro participantes, exige que o V5 respeite os limites assinados e executa estimativas e simulações em dois provedores. Persiste o hash antes da transmissão. O aplicativo acompanha inclusão e finalidade separadamente. Activity reconstrói os registros a partir dos eventos. A rota aceita ECDSA e ERC-1271 sem cadastro individual. As duas operações reais utilizaram contas ECDSA privadas.

## Rastreabilidade

Base 8bd1ac93adb85a3b0a97a8fa97085feab3ee7d0a. Correção de preço f57c497e27a02638d9fed9cc146960094445b98e. A compilação pública reproduzida é a de 02f7a79df72b5a4325e0317835c8c298dc00f792. O commit final do pacote público e a árvore de fontes são registrados por COMMIT.txt e TREE.txt no pacote de evidências. Os documentos desta pasta e mainnet.json distinguem o estado anterior e o posterior às liquidações.

## Preço e consentimento

O cálculo usa inteiros nas unidades dos tokens. A compra considera o ajuste de estoque e a taxa do V5. O limite de 50 pontos-base é aplicado à referência do V5. A venda preserva o piso externo e o mínimo aceito pelo titular. A diferença em relação ao livro é distinta da tolerância aplicada à cotação da pool. A observação prévia no bloco 32.380.897 registrou 0,138939 USDC no livro e 0,140542 USDC no V5 para a compra. Essa amostra antecede a execução. Os débitos efetivos e os limites assinados constam no relatório financeiro.

A entrada da interface representa o total a pagar. Nos testes de liquidação, 0,002 WHYPE é o tamanho negociado na pool. Na venda, a remuneração do executor é somada a essa quantidade. Assim, digitar 0,002 WHYPE em You pay gera uma quantidade líquida de negociação menor que a do teste.
