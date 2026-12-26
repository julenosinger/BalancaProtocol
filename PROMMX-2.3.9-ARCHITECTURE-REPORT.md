# PROMMX 2.3.9 · Arquitetura e compatibilidade com V5

## Por que mudar o fluxo

Na rota direta, a carteira precisa confirmar dados que contêm uma ordem com prazo, quatro assinaturas e uma âncora de bloco. A revisão de 180 s não dá mais tempo às evidências. Alterar a ordem depois que ela chega à extensão altera os dados a confirmar. O erro de 26 de dezembro confirma que a evidência venceu. Não há traço suficiente daquela tentativa para atribuir a demora a um RPC, a um signatário ou ao tempo de decisão do titular.

O protótipo IntentRouter238 era um contrato por titular. Exigia igualdade da autorização do token e não incluía uma política de pagamento do executor. Foi mantido no laboratório. A nova versão usa uma fábrica imutável, uma implementação compartilhada e um endereço individual determinístico por titular em cada implantação.

## Identidade e fluxo

1. A carteira controla o saldo e assina uma intenção de 16 campos. O domínio PROMMX Settlement, versão 1, inclui chainId e verifyingContract. O destinatário é obrigatoriamente o próprio titular. Há suporte a endereços com assinatura ECDSA recuperável. Carteiras contratuais EIP-1271 não foram habilitadas.
2. O valor máximo inclui a taxa exata do executor no token de entrada. O tamanho de base é em WHYPE com 18 decimais. O teto da taxa da pool é sempre em USDC com 6 decimais. A compra fixa o tamanho e limita o custo. A venda fixa tamanho líquido de taxa do executor e exige saída mínima.
3. O adaptador EIP-1167 nasce via CREATE2 no primeiro preenchimento. A fábrica, a implementação e o sal derivado do titular vinculam o endereço previsto. Nenhuma inicialização pública, chave de administrador, destino arbitrário ou função de saque foi adicionada.
4. O supervisor verifica assinatura, contrato, autorização, saldo, pausa e os dois nonces em um bloco conferido por dois clientes. Só então pede prova para o adaptador. A autorização da carteira e a ordem V5 têm nonces independentes. A conta de gas tem seu próprio nonce EVM.
5. Em uma transação o adaptador puxa até o máximo do titular, autoriza exatamente order.maxIn no AMM, chama swapAtomic, zera a autorização intermediária e repassa saída, remuneração e troco. Os saldos anteriores do adaptador são preservados. Não envie ativos diretamente ao adaptador.
6. AtomicAMM._position exige msg.sender igual a order.trader. A chamada parte do clone. AtomicProofs confere a ordem e as assinaturas. AtomicMandate.recordPair registra posição e margem dentro da mesma operação. Permanecem as validações de sequência, revisão, época, livro único, exposição, liquidez e preço. Uma falha reverte também o checkpoint de margem. Não se exige reconciliação administrativa por negociação.

## Relógios

| Objeto | Limite e controle |
|---|---|
| Dados indicativos | Mercado e livro com idade inferior a 15 s. Não fornecem provas ao contrato |
| Revisão | Até 180 s no aplicativo. Cancelável antes da assinatura |
| Intenção | 300 s a partir do bloco da revisão. Máximo de 600 s no contrato. A expiração é exclusiva |
| Coleta | Quatro papéis independentes. Observações de até 15 s. Nova leitura após o consentimento |
| Ordem contínua V5 | Bloco do coordenador mais 18 s. Verificador exige prazo entre o bloco atual e mais 30 s. Âncora ArbSys de até 256 blocos |
| Executor | Confere a expiração do pacote e da ordem antes e depois de assinar. Recusa se o tempo restante for insuficiente |
| Finalidade | Bloco canônico, transação, posição no bloco, recibo e eventos em duas leituras. Não decorre da simples passagem do tempo |

O pedido público de prova não inclui saldo inventado. Em [duas verificações ao vivo](https://github.com/julenosinger/BalancaProtocol/actions/runs/51998918810) a identidade prevista ainda não possuía bytecode, saldo de entrada ou allowance para o AMM. Foram recuperados os quatro endereços autorizados para cada direção. A verificação de fundos do titular ocorre em validate e novamente em fill. A transferência só existe dentro de execute. Não foi necessário modificar os serviços privados nem migrar as reservas.

A interface passa por vault/bundle-settlement239.cjs. O compilador exige pontos de integração únicos e mantém o build observado da fase anterior. O registro de implantações está vazio. Nenhum parâmetro de URL ou armazenamento local o habilita. A revisão pública informa essa restrição.
