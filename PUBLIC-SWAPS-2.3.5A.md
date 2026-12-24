# Balança Protocol · 2.3.5A

## Serviço público de swaps

O serviço contínuo substitui a autorização temporária de swaps no Preview e nos dois conjuntos de Workers. O D1 guarda o estado do serviço, a geração de segurança e um número de controle. Não há expiração administrativa, contador de swaps, intervalo de sequências aprovado pela Treasury, lista de traders ou direção predefinida. Nenhuma carteira administrativa precisa estar conectada durante uma cotação ou uma troca. O serviço pode ser interrompido em emergência.

A permissão é para obter provas vinculadas à própria ordem. O comprador ou vendedor conserva o controle dos tokens. O coordenador não tem chave, não recebe calldata livre e não envia transações. A carteira do trader realiza a aprovação ERC-20 exata quando necessária e confirma o swap. O operador de hedge continua sem direitos de execução.

## Motivo técnico e compatibilidade

A barreira anterior estava no caminho entre a rota pública e os signatários. O serviço procurava uma política temporária da Treasury, aplicava validade, faixa de sequências e limite por política antes de assinar. A tela de controle também solicitava esses campos. A V5 implantada já verifica as quatro assinaturas, a carteira que chama o contrato e o estado do mercado. O contrato não pede uma quinta assinatura da Treasury para um swap.

- `automation/v5/src/AtomicAMM.sol` exige `msg.sender == o.trader`, valida o par de posição e comprova os preços, consome o livro uma vez e liquida a ordem em `swapAtomic`.
- `AtomicProofs` vincula a ordem ao domínio, rede, endereços, sentidos, valores, limites, nonce, revisão, sequência e blocos. Um terceiro não pode redirecionar a saída usando as provas de outra carteira.
- `AtomicMandate.recordPair` aplica as observações de posição e margem. O resultado só persiste se toda a operação passar. Uma transferência rejeitada também reverte a atualização da posição.
- O mandato mantém as condições de margem e redução de risco em `vault/HedgeMandate.sol`, funções `checkSwap` e `_withinOrReducing`. Operador revogado impede ordens de hedge. A margem continua relevante para um swap que aumente a exposição.

Nenhuma migração é necessária. Nenhum Solidity, manifesto, identidade, reserva V4/V5, limite financeiro ou contrato instalado foi modificado. A migração de dados desta versão é aditiva e isolada por rede.

## Caminho de uma ordem pública

1. Na [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading) ou na [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/trading), o trader conecta a própria carteira e escolhe o sentido e o tamanho da ordem. A leitura das abas públicas independe da conexão.
2. A rota `POST /api/v5/quote` aceita apenas rede, hash do plano, trader, direção e quantidade. A aplicação usa o campo de quantidade do contrato em unidades base de WHYPE nos dois sentidos. O limite inicial é o valor verificado do contrato. Alterações de configuração exigem verificação de compatibilidade do plano.
3. O coordenador confirma a geração ativa e a implantação, consulta a revisão, a próxima sequência e o nonce do trader. Witness, Reconciler, Reporter e Verifier usam Service Bindings privados, identidades distintas, domínios EIP-712 e leituras próprias. A posição Hyperliquid Info e a leitura externa HyperEVM são verificadas, e ArbSys ancora o bloco da Elysium. Essas fontes têm dependências compartilhadas. Os quatro papéis não correspondem a quatro bolsas independentes.
4. Cada assinatura exige registros de evidência e reserva condicional no D1 da rede. A recuperação de uma tentativa parcial aceita somente a mesma evidência e o mesmo digest dentro da validade. A expiração exige nova coleta. O serviço confere a geração, o bloco e o estado novamente antes de entregar as provas.
5. A interface renova leituras temporariamente indisponíveis e revalida os termos antes de abrir a carteira. Mudanças materiais requerem revisão. A janela de revisão visual continua separada da validade curta da ordem. Uma outra negociação que avance a sequência global pode exigir uma nova cotação automática.
6. O contrato só altera a posição, os preços, a contabilidade e os saldos se toda a transação for bem-sucedida. O hash, o evento `AtomicTrade`, o recibo canônico e a finalidade são a evidência de liquidação. Em caso de transmissão incerta, recuperar pelo hash antes de cogitar nova operação.

## Validação de 24 de dezembro de 2026

O [registro de evidências](automation/evidence/phase235a.json) contém os blocos conferidos, hashes de runtime, resultados dos testes e versões publicadas. As três compras foram pedidos reais ao Preview, sem wallet da Treasury e com endereços aleatórios distintos, gerados sem chaves controladas. O verificador recuperou os endereços dos quatro signatários de cada ordem e conferiu o hash e o bloco pai, o domínio, a revisão, a sequência e o nonce. Os limites de entrada são os valores máximos assinados, não débitos.

| Preview e serviços | WHYPE comprado na cotação | Máximo em USDC | Tempo até a resposta | Assinaturas validadas |
|---|---:|---:|---:|---:|
| 45 | 0,0006 | 0,042561 | 10,974 s | 4 |
| 46 | 0,0007 | 0,049654 | 10,304 s | 4 |
| 46 com a revisão final dos Workers | 0,0008 | 0,057116 | 10,278 s | 4 |

A primeira e a última consulta começaram com intervalo de 1.287,444 segundos. As três usaram o mesmo identificador de serviço, sem permissão administrativa temporária. Todas superavam a antiga autorização de 0,0005 WHYPE. O serviço retornou a próxima sequência 2 com revisão 8 e nonce inicial de cada carteira. Como não houve envio, a sequência on-chain continuou em 1. As respostas são evidência de serviço contínuo e autenticação das provas, sem comprovar por si só a liquidação.

O `eth_call` de cada compra chegou à transferência do token e retornou `ERC20: insufficient allowance`. Os endereços não haviam feito aprovações. Nenhuma aprovação foi criada, nenhuma assinatura de transação foi pedida e nenhuma operação financeira foi transmitida. Não existe recibo público de swap ou reconciliação desta entrega.

- **Mainnet 99901**. Mercado aberto, 0,01 WHYPE e 0,70 USDC contabilizados, posição observada zero, margem livre zero, piso de 10 USDC e Operator revogado. A compra pelo usuário reduz o inventário da pool. A venda de 0,0001 WHYPE aumentaria a exposição e foi recusada por `INSUFFICIENT_MARGIN`. A margem pertence à conta dedicada. A reserva de USDC não conta como margem.
- **Testnet 99801**. Os quatro serviços estão ativos e as identidades conferem. A consulta da V5 confirmou pausa, revisão 5 e reservas zero. O pedido público de 0,0001 WHYPE terminou em `MARKET_PAUSED`. A amostra agendada registrou 5.622 bps de divergência de preços. Não houve abertura, aporte ou uso de preços da Mainnet.
- **Disponibilidade**. As leituras públicas incidentais incluíram uma resposta de getter sem resultado utilizável durante a validação externa da Mainnet. A amostra foi descartada e a conferência repetida. Na Testnet houve throttling, indisponibilidade de cabeçalhos e de finalidade e uma verificação inconclusiva. A consulta completa voltou a retornar `VERIFIED_V5`. O D1 registrou cinco ciclos consecutivos com quatro identidades na Mainnet e dois ciclos consecutivos com a leitura da posição recuperada na Testnet. O monitor não assinou, não enviou transações nem consumiu a sequência.
- **Anvil**. Com ativos, fontes e contas de teste, as duas redes locais liquidaram compra e venda independentes, sequências 6 e 7. Consumo de 491.774 e 491.708 gas para o perfil 99901 e 491.737 e 491.652 para 99801. Esses números são dos ensaios locais.
- **Pendente**. A demonstração pública completa requer uma negociação voluntária de carteira com saldo, allowance, provas atuais e condições de risco válidas. Conferir recibo, finalidade, evento, posição, sequência e contabilidade após esse negócio. Não é preciso renovar a política nem assinar como Treasury. Os provedores e a rede continuam sendo dependências externas. A janela observada não é garantia de disponibilidade.

## Regressão e reprodução

A base foi [e65329b](https://github.com/julenosinger/BalancaProtocol/commit/e65329b53415d1f0ada8fe4cf667b1fb3c54bb17). O [motor público](https://github.com/julenosinger/BalancaProtocol/commit/f4d3a1287866b6b1b60aab8a682cf549433aac96) e o [ajuste de RPC](https://github.com/julenosinger/BalancaProtocol/commit/487841fe02e61741df244c5c719d04da9790f12a) estão na branch de automação.

| Verificação | Base | Resultado |
|---|---:|---:|
| Node | 983 | 1.002 aprovados, 254 do aplicativo e 748 da automação |
| Foundry | 55 | 50 da V5 e 5 de participação |
| Fuzzing | 1.280 | 1.280 |
| Chamadas de invariantes | 2.048 | 2.048, nenhuma reversão |
| Suítes de navegador | 10 | 10 aprovadas |
| Comparações visuais de referência | 128 | 128 idênticas |

Foram exercitados ainda 60 cenários de interface, tempos de revisão em três tamanhos, as seis abas de cada rede sem carteira no Preview, recuperação do RPC, concorrência, identidade, expiração, parada e retomada. As comparações históricas cobrem a interface pré-existente. O painel independente da Treasury teve a ação de renovação substituída por parada e retomada.

Os [testes do primeiro commit](https://github.com/julenosinger/BalancaProtocol/actions/runs/51686642052) incluíram uma repetição da comparação contra o Preview depois da publicação. A primeira execução comparou o build 46 com o 45 ainda servido. Os sete ativos foram conferidos novamente sem mudar as asserções. A [validação do código final](https://github.com/julenosinger/BalancaProtocol/actions/runs/51688111264) inclui integração de navegador, ensaios locais e leituras públicas. Os onze módulos em execução foram comparados por SHA-256 com os artefatos locais e as versões ativas foram verificadas separadamente.

Para reproduzir, usar a versão Node 24 e as dependências fixadas no workflow. Com a árvore preparada, os seguintes comandos não transmitem transações públicas. O último solicita uma cotação pública com endereço aleatório sem chave, sem armazenar as assinaturas.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node automation/test/permit234a.runtime.cjs
(cd automation/v5 && forge test --use 0.8.30)
(cd automation/participation235 && forge test --use 0.8.30)
node automation/test/continuous235a.public.cjs mainnet buy 800000000000000
```

## Operação contínua e recuperação

A versão ativa é construída com `node automation/activation21/build234.cjs /tmp/balanca-workers --continuous`. O modo antigo é preservado para os testes de compatibilidade. Não publique a variante histórica sobre os serviços ativos.

- A tabela `v5_public_service` é vinculada à rede, plano, bloco finalizado de referência e geração de segurança. A lógica em `continuous235a.cjs` verifica a geração e a parada de emergência em cada reserva. A serialização condicional no banco evita assinaturas conflitantes para a mesma combinação de rede, papel, trader, nonce e sequência. O ID retornado como `publicGrant` identifica o serviço, sem assinatura de usuário ou expiração administrativa.
- O Preview usa `V5_MAINNET` e `V5_TESTNET`. Os coordenadores existentes são `balanca-automation-mainnet` e `balanca-oracle-testnet`. Cada um acessa somente os quatro signatários de sua rede. Cada signatário usa seu próprio Secret. Os oito signatários e os dois coordenadores têm workers.dev e URLs de preview individuais desativados. Os escopos de banco e as verificações permanecem separados entre as redes.
- Os Durable Objects usam alarmes a cada cinco minutos. Comparam a posição observada com o registro da V5 e registram o diagnóstico em `activation_samples`. A amostragem ocorre sem navegador. As provas financeiras são geradas sob demanda para a ordem solicitada. Registros temporários antigos são removidos em lotes limitados após conferência do tempo finalizado. Não há renovação de autorização ou gasto recorrente de gas.
- A reconciliação financeira ocorre automaticamente na liquidação de cada swap. Os estados `REFRESH_IN_SWAP` e `UNVERIFIED` distinguem uma posição que precisa ser atualizada pela operação de uma leitura insuficiente. Sem negociações não há chamada periódica paga de `reconcileAtomic`. A função administrativa avulsa continua separada e autorizada por escopo, pois consome a sequência compartilhada. Ela não é pré-requisito do swap.
- A consulta `GET /api/v5/quorum?network=mainnet` ou `?network=testnet` mostra `mode=CONTINUOUS_PUBLIC`, `automaticProofs`, `execution=TRADER_WALLET` e `positionUpdate=IN_SWAP`. Os campos `active` e `standalonePermitActive` se referem à permissão avulsa. `automatic=false` e `broadcast=false` preservam a trava de transmissão automática. A rota com `/quorum/check` inclui leituras on-chain e pode recusar dados indisponíveis.
- O tempo da ordem é limitado a 18 segundos desde o bloco usado para a prova. A validação de atualidade continua abaixo de 15 segundos. A tolerância de preço não mudou. A Testnet tem uma única origem Elysium nos Workers. A segunda leitura nessa rede reconfirma o bloco e o checkpoint em momentos diferentes. Não é um segundo provedor. Na Mainnet, o caminho primário usa PublicNode e há verificação adicional de cabeçalhos com dRPC e fallback de transporte pela Kinetiq.
- Na Testnet, a seleção do caminho primário permitia rajadas contra a mesma origem. O transporte agora é escolhido pelo endereço efetivamente usado. O prazo de transporte das leituras serializadas na Testnet é de 14,5 segundos, sujeito à mesma expiração da evidência. Uma pausa já verificada encerra o pedido antes de iniciar a assinatura. Uma resposta antiga ou inconsistente não permite assinar.
- A aplicação limita a recuperação automática a leituras e pedidos idênticos de provas com falha transitória. Não reenvia transações. Persistem riscos de congestionamento, indisponibilidade do RPC e concorrência em torno da sequência global. Uma política contínua não garante disponibilidade ininterrupta de provedores ou execução de toda cotação.

## Segurança e reversão

1. Para impedir novas provas, a Treasury acessa **Liquidity → V5 · Independent proofs → Review public proof stop** na rede afetada, verifica o contrato e confirma **Sign stop in wallet**. Conferir `marketPolicy.enabled=false`. A restauração deliberada usa **Review public proof restart** e uma assinatura nova vinculada ao estado interrompido. Reiniciar o Worker não desfaz a parada.
2. O bloqueio impede novas emissões. Provas já entregues podem ser apresentadas até o vencimento. Para uma emergência que exija interrupção on-chain, utilizar o fluxo administrativo de pausa do mercado com a carteira autorizada e verificar o recibo. Não presumir cancelamento de transações em trânsito.
3. Em caso de falha de versão, manter a parada. No Dashboard Cloudflare, reverter em **Workers & Pages → serviço → Deployments** para o UUID anterior do inventário em `automation/evidence/phase235a.json`. Restaurar como conjunto os coordenadores, signatários e Preview da mesma versão, conferindo bindings, rotas privadas, hashes e travas. Os controladores anteriores voltam ao modelo temporário. Verificar que não há autorização histórica ativa antes de restabelecer o tráfego.
4. Preservar Secrets, bancos, tabelas de segurança, histórico, vínculos dos Durable Objects e alarmes. Não redefinir números de controle, nonces ou o registro de provas para liberar operações. Uma reversão de software não desfaz uma transação finalizada. Em caso de divergência, reconciliar por hash e manter a emissão interrompida até confirmar a causa.
