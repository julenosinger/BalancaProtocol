# Balança Protocol · 2.3.3

23 de dezembro de 2026 · branch `feature/autonomous-protocol-engine` · [evidências, valores em unidades inteiras e hashes](automation/evidence/phase233.json)

**Testnet parcialmente operacional.** Os oito recibos da V5 estão finalizados. A Treasury concluiu a implantação. Não há uma nona operação nem uma etapa para repetir. O mercado V5 está pausado, com capital zero e Operator revogado. **Mainnet aguarda as nove identidades públicas independentes.** O assistente de identidade, a revisão e a recuperação estão publicados. Nenhuma escrita pública em blockchain foi realizada nesta fase.

## Onde conferir

- [Verificação do plano completo](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) e [oito recibos](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/release?network=testnet). Conecte a Treasury na rede 99801 e use **Verify final state**. A verificação é uma leitura. **Confirm in wallet** deve permanecer inativo. A sessão nova usa os hashes publicados quando compatíveis com o diário local. Em caso de envio incerto, preserve o diário e recupere pelo hash da etapa. Um registro divergente requer conferência do plano, da conta e do nonce. Nunca limpe o armazenamento para reenviar.
- V5 na Testnet [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview), [Unified Balance](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/balance), [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/liquidity), [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/trading), [Risk](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/risk) e [Activity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/activity). O parâmetro v5 seleciona explicitamente a implantação da rede correspondente. Activity apresenta os eventos de implantação com links e os registros locais da carteira. O arquivo histórico da V5 é separado dos snapshots D1 da V4.
- [Reservas V4](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/liquidity) e [histórico V4](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/activity). A seleção padrão preserva a V4. Ambas usam o mesmo aplicativo.
- [Identidades Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup), [implantação](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet), [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) e [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity). Dados externos podem existir sem uma pool própria. Campos de reserva ausentes ficam indisponíveis.
- [Control Center existente](https://balanca-automation-testnet.julenosinger.workers.dev/automation), [diagnósticos V5 Testnet](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot), [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot?network=mainnet) e [finalidade](https://balanca-automation-preview.julenosinger.workers.dev/api/atomic?network=testnet). O centro continua mostrando a automação anterior. Não concede permissões à V5. A leitura da V5 está integrada à aba Risk, ao assistente e às rotas do preview.

## Execução, estado e autorização financeira

Plano `0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9`. Treasury `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`. Chain ID 99801. [Manifesto autorizado](automation/v5/manifest23.json), SHA-256 `0d1bf0f3d3f972254f20c1dc06f658fa9ae1b5fbc655a2270d1ca8535c2cba3a`. Os parâmetros e o bytecode permanecem intactos.

| Contrato | Endereço | Keccak-256 do runtime |
|---|---|---|
| AtomicAMM | [`0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC`](https://testnet.elysium.kinetiq.xyz/address/0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC) | `0x0db4fb322dce3ef1be110378ad02b8808a641b5a0284e11fd115767acc2cbf3a` |
| AtomicProofs | [`0x24CDa32933878143D7D9cE55C4084E724fe27889`](https://testnet.elysium.kinetiq.xyz/address/0x24CDa32933878143D7D9cE55C4084E724fe27889) | `0x42a8f34e8265f1ff4ea374a5da79072b89073e842f793417ef2fb572e7da68d8` |
| AtomicMandate | [`0x495345867327EDC68116497b1e2fF46C788364B0`](https://testnet.elysium.kinetiq.xyz/address/0x495345867327EDC68116497b1e2fF46C788364B0) | `0xdad7778875208555d26776a6f01df167b6b8982e8c18117c23283497a3cab498` |

O verificador [reconcile233.cjs](automation/v5/reconcile233.cjs) comparou o endpoint JSON-RPC da Elysium e a API proxy do explorer. São dois caminhos de consulta e podem compartilhar infraestrutura upstream. Reconstruiu a transação assinada e o remetente, validou chain ID, hash, nonce, valor zero, criação ou destino, hash integral da calldata, eventos previstos e posição da transação no bloco. Verificou preço efetivo, bloco canônico, finalização e três runtimes no bloco comum **37875098**, `0x88120747940e6e15921c94c338c37ffb94b801610e327d6691efd3eb0ea881aa`. Releitura do estado em 37876144 e 37880430. A ausência de evento na criação do Mandate é compatível com o manifesto. Verificaram-se também endereço, código e vínculo.

| Etapa e recibo | Nonce | Bloco | Gas assinado / autorizado | Usado | Preço em gwei | Pago em HYPE | Eventos |
|---|---:|---:|---:|---:|---:|---:|---|
| [1. AtomicAMM](https://testnet.elysium.kinetiq.xyz/tx/0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640) | 17 | 37752498 | 12407355 / 10200000 | 8204455 | 0.1 | 0.0008204455 | Paused |
| [2. AtomicMandate](https://testnet.elysium.kinetiq.xyz/tx/0x42f6d90202cc0fc5d3388462c8450704f5e0202fff1939984edf7ab235a5b8c8) | 18 | 37855686 | 5765895 / 5000000 | 3812074 | 0.1 | 0.0003812074 | Nenhum |
| [3. setGuardians](https://testnet.elysium.kinetiq.xyz/tx/0x1e0acb4f36a2a0a44dfefa7a5b71d96738ea6d5153059a4239ca06f723138891) | 19 | 37857991 | 161937 / 200000 | 106933 | 0.1 | 0.0000106933 | Permission, Permission |
| [4. setLimits](https://testnet.elysium.kinetiq.xyz/tx/0x583484e2a4dcd99c0155f96e1515de150066f13293990bdd49003e113f3fbff1) | 20 | 37860008 | 78080 / 200000 | 51644 | 0.1 | 0.0000051644 | Risk |
| [5. setRisk](https://testnet.elysium.kinetiq.xyz/tx/0x307b182537852533780f9615967f0939ae2dfd80a401403b952d03171ca301cc) | 21 | 37861328 | 126543 / 200000 | 83426 | 0.1 | 0.0000083426 | Limits |
| [6. bindMandate](https://testnet.elysium.kinetiq.xyz/tx/0x8dc655834ddff6a53f3282104d6bb1a86d1c56f52368757b82b0449fb903efd0) | 22 | 37863194 | 96186 / 200000 | 63272 | 0.1 | 0.0000063272 | MandateBound |
| [7. rotateObserver](https://testnet.elysium.kinetiq.xyz/tx/0x27dff4afe4b01eec62e5aa9555c053a718ff043c2353d1dad5a39739ed81f0b1) | 23 | 37865014 | 179042 / 200000 | 118289 | 0.1 | 0.0000118289 | PositionInvalidated, Mandate |
| [8. configure](https://testnet.elysium.kinetiq.xyz/tx/0xf75f6ccf9bf3ca3f00f8f905799b5e037b19fdd7d77af65eedd17fb8c3f352f6) | 24 | 37867640 | 105015 / 200000 | 69106 | 0.13 | 0.00000898378 | Mandate |

Todos os recibos têm status 1. As oito transações são do tipo 2. Nas sete primeiras o preço máximo foi de 0,10 gwei. Na última, a base do bloco foi 0,10 gwei, o teto de prioridade 0,10 e o teto total assinado 0,13. O preço efetivo foi o menor entre o teto total e a base mais prioridade. A prioridade paga foi 0,03 gwei. **configure** consumiu 69.106 gas e custou 0,00000898378 HYPE, com **0,00000069106 HYPE** acima do custo a 0,12 gwei. O consumo ficou abaixo de 200 mil. Nas criações, os dois limites assinados excederam os limites individuais. A soma dos limites assinados foi 18.920.053, acima dos 16.400.000 do plano.

- Consumo total de 12.509.199 gas. Despesa exata de **0,00125299308 HYPE** ou 1.252.993.080.000.000 wei. Teto agregado de 0,001968 HYPE. A soma teórica de gas assinado vezes tarifa máxima foi de 0,00189515575 HYPE. A folga global não compensa uma violação individual.
- **Reconhecimento do proprietário em 23/12/2026** restrito às três ocorrências históricas das etapas 1, 2 e 8. Permanecem marcadas como desvios em cada recibo. Nenhuma nova autorização financeira, alteração de teto ou assinatura da Treasury. O registro do reconhecimento está no JSON em `publicDeployment.gas.acknowledgment`. Os avisos permanecem visíveis no preview.
- A rotina anterior de [treasury23.cjs](automation/v5/treasury23.cjs) lançava GAS_OUT_OF_SCOPE durante a inspeção e interrompia a conferência dos fatos. A verificação histórica agora separa execução válida, estado e cobrança. A inspeção estrita continua disponível. O assistente anterior pedia gas limitado e gasPrice. O envelope minerado é EIP-1559. A simulação original exata e o pedido individual entregue à extensão do proprietário não foram preservados. A cadeia não identifica quem ajustou os campos. Não se pode atribuir a diferença a uma extensão ou a edição manual.
- Futuras solicitações registram no diário o plano, nonce, hash da calldata, limite e tarifa antes de abrir a carteira. A revisão, a exclusão entre abas, a nova simulação e a conferência de identidade continuam obrigatórias. O aplicativo compara o pedido com o envelope recuperado. Uma carteira EIP-1193 pode editar uma transação depois da entrega. Antes de assinar, rejeite alterações inesperadas. Uma resposta perdida exige recuperação por hash. Uma transação já incluída jamais deve ser reenviada por causa de preço.

## Estado financeiro e primeiro swap

Em 37880430, o nonce confirmado e pendente da Treasury era 25. V5 com revisão 5, sequência 1, epochs 1, pausada, Operator zero, WHYPE e USDC reais e contabilizados em zero. Conta dedicada `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73`. Posição externa de 0 HYPE, margem livre de 0 USD e zero ordens abertas na amostra. Posição contratual sem reconciliação atual. Uma conta vazia não prova proteção de hedge. Em 37876862, a V4 mantinha 0,004 WHYPE e 5 USDC, sem comprometimentos, revisão 10 e mercado aberto. As reservas foram novamente lidas no preview no bloco 37879018. Nenhum saldo foi transferido entre versões.

[Pré-verificação reproduzível](automation/v5/activation233.cjs) em 37880430, com tarifa de 0,10 gwei e saldo nativo da Treasury de 0,01695640019404 HYPE. Saldos pessoais de 0,001 WHYPE e 15 USDC, ambas as allowances da V5 em zero. Todos os valores abaixo são leituras e estimativas históricas. Não houve pedido de assinatura.

| Chamada | Resultado | Estimativa de gas | HYPE à tarifa amostrada |
|---|---|---:|---:|
| resume() | eth_call aceito | 51.834 | 0,0000051834 |
| approve(AMM, 10¹²) no WHYPE | true | 54.295 | 0,0000054295 |
| approve(AMM, 1000) no USDC | true | 57.244 | 0,0000057244 |
| deposit(WHYPE, 10¹²) | EnforcedPause, 0xd93c0665 | — | — |
| quote(true, 10¹²) e quote(false, 10¹²) | Error("stale"), 0x08c379a0 | — | — |

A chamada quote consulta a observação armazenada. A swapAtomic usa provas novas e pode atualizar preços dentro da mesma transação. Não existe cotação executável sem provas, saldo e simulação da chamada exata. A leitura de approve de USDC usou 0,001 USDC como entrada de diagnóstico. Não use esse valor como autorização para um swap.

| Amostra de HYPE | Índice | Mark | Oracle | Diferença absoluta relativa ao oracle |
|---|---:|---:|---:|---:|
| Testnet, HyperEVM 998 | 135 | 54,746 | 104,99 | 47,855986% |
| Mainnet, HyperEVM 999 | 159 | 66,8776 | 66,8765 | 0,001645% |

Nesses instantes a Info e a L1Read externa concordaram em cada rede nos dois preços. A comparação usa preço com 18 casas no coletor e micro-USDC no contrato. A identidade e escala foram conferidas por ambiente. A divergência Testnet aparece antes da conversão e nas duas leituras. São caminhos de leitura distintos do mesmo mercado econômico. Os dados não demonstram por que o oracle da rede de testes está distante do mark. Um preço Mainnet jamais substitui essa observação. O limite de 1%, o prazo de 30 s para preço, a janela de posição de 300 s e o prazo mais curto das provas permanecem em vigor.

### Sequência operacional sujeita a autorizações separadas

1. Conferir a implantação já concluída, o estado e o plano. Manter as operações paradas enquanto houver falhas de provedor, dados divergentes ou signatários pendentes. A chamada de diagnóstico pode apresentar RPC_THROTTLED ou STALE_BLOCK. Uma amostra de headers via Alchemy não equivale à confirmação de um recibo.
2. Validar identidades e políticas privadas. Fazer nova coleta antes de qualquer autorização. Obter quatro leituras atuais, validar referências, livro, posição e margem. Um ensaio de provas com o mercado pausado exige escopo próprio. Nenhuma autorização antiga está ativa.
3. Caso as verificações passem e o proprietário autorize separadamente, a Treasury poderá revisar **Resume Market** em [Liquidity V5](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/liquidity). A V5 exige abertura para depósitos. Abrir o mercado muda a disponibilidade pública e exige revisão de risco. A abertura não concede privilégios de automação.
4. Para uma primeira compra de WHYPE, usar como proposta mínima prática **0,000001 WHYPE**, ou 10¹² wei de WHYPE. Só com autorização de capital, selecionar Single Asset na V5 e aprovar e depositar essa quantidade de WHYPE em etapas distintas. Não há necessidade de 50/50. Para uma venda, o protocolo precisa ter USDC livre para o valor bruto da cotação e verificar a exposição crescente. Os dois ensaios de interface demonstraram a recusa correta. A quantidade é um candidato de demonstração, sem garantia de execução. Recalcular o piso de poeira com as fontes atuais. O contrato exige valor bruto superior a 1 micro-USDC.
5. A Treasury revisa o escopo EIP-712 do trader, lado, quantidade, entrada máxima, saída mínima, nonce, sequência, revisão, bloco final e prazo de até 300 s por autorização. Os quatro serviços coletam e verificam suas próprias evidências. Na compra, o trader fornece USDC e a reserva WHYPE cai. Na venda, fornece WHYPE e o inventário aumenta. Se a margem estiver abaixo de 10 USDC, a exceção de redução estrita de risco exige queda da exposição absoluta sem cruzar zero. Uma posição pendente não é proteção executada.
6. Usar [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) ou [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/trading) para revisar preço, taxa, gás e quantidades exatas. Aprovação ERC-20 limitada ao necessário, se faltar. Renovar cotações e assinaturas vencidas. A carteira do trader confirma apenas após simulação. A versão V5 exige limites exatos e valida o contrato, a rede e o bloco nativo. **Ainda não há swap público autorizado ou executado.**
7. Conferir Checkpoint, AtomicTrade, Swap, os dois Capital, nonce, sequência, revisão, solvência e canonicidade. A versão verifica os saldos dos dois tokens no bloco de inclusão e distingue-os do estado imediatamente posterior ao negócio. Preservar o hash até finalidade. Cancelar a automação se houver inconsistência. Uma assinatura, uma ordem pendente e uma reconciliação de posição não comprovam um fill.

Limites iniciais da Testnet em WHYPE ou HYPE conforme o ativo. Meta de 0,004, inventário entre 0 e 0,01, swap máximo de 0,0005, bruto de 0,02, desvio de 0,006, posição de 0,01, residual de 0,005 e limites diários de volume e hedge de 0,002 cada. A V4 mantém seus próprios limites.

## Assinaturas, isolamento e Mainnet

| Worker privado Testnet | Secret | Identidade pública on-chain | Situação |
|---|---|---|---|
| [balanca-witness-testnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-witness-testnet/production/settings/variables) | `WITNESS_PRIVATE_KEY` | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` | MATCH, sem assinatura financeira |
| [balanca-reconciler-testnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reconciler-testnet/production/settings/variables) | `RECONCILER_PRIVATE_KEY` | `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` | MATCH, sem assinatura financeira |
| [balanca-reporter-testnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reporter-testnet/production/settings/variables) | `REPORTER_PRIVATE_KEY` | `0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8` | NOT_CONFIGURED |
| [balanca-verifier-testnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-verifier-testnet/production/settings/variables) | `VERIFIER_PRIVATE_KEY` | `0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33` | NOT_CONFIGURED |
| Operator | Nenhum configurado | Zero no contrato | Worker e transporte não publicados |

A leitura on-chain das permissões é independente da prova de posse das chaves. As consultas privadas retornaram MATCH para Witness e Reconciler, com falhas intermitentes de validação de fontes ou limitação de RPC. A mesma leitura de estado não foi reproduzível em todos os Workers. As permissões de Reporter e Verifier existem no contrato. Seus Secrets continuam ausentes. O Operator futuro previsto é `0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f`, sem autorização atual. Os quatro endpoints workers.dev dos signatários estão desabilitados. O inventário de bindings e versões está no JSON. Não houve auditoria de todos os tokens administrativos ou domínios personalizados da conta.

**Para configurar somente as duas identidades faltantes**, o proprietário pode abrir os links Reporter e Verifier, conferir o sufixo **-testnet**, ir a Settings → Variables and Secrets → Add, selecionar **Secret**, usar o nome exato da linha e inserir o valor apenas no Dashboard do respectivo serviço. Salvar e conferir o diagnóstico depois da atualização do cache. Verificar a identidade, a autorização do contrato e a saúde das fontes separadamente. Não substituir as duas chaves existentes. Nunca inserir chaves no preview, no coordenador, no chat, em arquivos públicos ou no GitHub. O segmento production no endereço do Dashboard designa a versão ativa do Worker cujo nome termina em testnet.

Os bindings vivos do preview apontam a V5Read, que só executa leitura. A assinatura financeira requer a versão privada de [service232.mjs](automation/v5/service232.mjs), vínculos do coordenador e políticas [admin232.cjs](automation/v5/admin232.cjs) nos recursos isolados da rede. A versão atual não possui os bindings operacionais V5_TESTNET e V5_MAINNET. Nenhuma chave foi copiada, nenhum grant foi criado e nenhum Worker privado foi atualizado nesta publicação. A agregação aguarda o encerramento de todas as assinaturas parciais, permite retomar o mesmo desafio e reconfere o estado e a política antes da resposta. Os controles D1, diário e segregação de papéis continuam necessários. A administração da mesma conta Cloudflare é risco comum. A fase não concedeu permissão para ativar o mecanismo. O módulo de Operator está no repositório, mas serviço privado, transporte real da conta dedicada e confirmação de fills ainda faltam. O hedge público permanece indisponível.

### Mainnet em 99901

A Mainnet não depende de uma negociação na Testnet. [Tokens oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses) confirmados por endereço, decimais, proxy, beacon e implementação. WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` com 18 casas e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` com 6. O bloco 30083178 retornou 500050000 wei por gas. Os dois ensaios locais com carteiras descartáveis consumiram 12.499.379 e 12.499.391 gas. O último equivale a aproximadamente 0,00625032046955 HYPE à tarifa amostrada. É um cenário de custo. Não há como medir com precisão o saldo, o nonce, o gas das criações nem os endereços da Treasury real antes de obter as identidades e o estado da rede.

1. Em [Mainnet setup](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup), selecionar 99901 e informar nove endereços públicos distintos e independentes da Testnet. Manter Treasury EOA, Guardian, Recovery Admin e Dedicated Account sob controle próprio. Reporter, Verifier, Witness e Reconciler precisam de identidades operacionais separadas. Operator é uma identidade separada para uso posterior, revogada no lançamento. Não configurar uma chave no assistente.
2. Revisar meta, limites e margem em ativos reais, verificar a Treasury, o saldo, o nonce e as três previsões de endereço. A exportação do arquivo público confere também a ausência de código e nonce no endereço previsto para AtomicProofs, no mesmo bloco. Guardar o arquivo original. Sem essas informações, campos de contrato e saldo permanecem indisponíveis.
3. Em [V5 Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet), importar o arquivo público exportado, definir o teto de tarifa em gwei e conferir o plano gerado, as implementações, o custo máximo, os destinatários e os hashes. Para uma implantação, obter autorização específica do novo plano. Nenhuma identidade ou transação Testnet é importada.
4. Somente com autorização, usar a Treasury da rede 99901. Simular e revisar cada etapa, validar a transação na carteira e aguardar o recibo canônico e finalizado. A ordem é criação do AMM e Proofs, criação do Mandate, guardiões, limites, risco, vínculo, observadores e configuração com Operator zero. Se a resposta se perder, recuperar pelo hash e pelo arquivo original, sem gerar outro plano.
5. Verificar runtime, vínculos, papéis, mercado pausado e ausência de capital. O registro verificado fica no navegador da cerimônia. Para distribuir a outros usuários, validar os recibos por duas rotas com reconcile233, registrar o pacote público Mainnet e configurar apenas bindings Mainnet. Os Workers existentes da Mainnet não têm chaves financeiras configuradas. Abertura, aporte, assinatura operacional e negociação exigem escopos independentes.

## Elysium e demonstração

- **ArbSys nativo** em `0x0000000000000000000000000000000000000064`, ArbOS 116 observado nas duas redes. O [adaptador](automation/v5/anchor233.cjs) compara arbChainID, arbBlockNumber e arbBlockHash do pai com o cabeçalho RPC. Um pai incompatível impede a preparação de provas. A leitura de saldo independente permanece disponível. Os hashes e alturas constam no JSON.
- A posição, margem e preços são de [Hyperliquid Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) e [L1Read externa](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore). Não há prova de escrita HyperCore. As páginas oficiais de [leitura](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [escrita](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium) e [contratos](https://elysium.kinetiq.xyz/docs/contract-addresses) não forneceram um par endereço e ABI operacional confirmável para EL1Read ou ElysiumCoreWriter. O link el1read levou à introdução do protocolo. Nenhuma chamada foi inventada.
- O módulo [stress233.mjs](worker/stress233.mjs) lê o [preço e a variação de 24 horas](https://docs.coingecko.com/reference/simple-price) de HYPE para dimensionar o choque adverso da Mainnet e sinalizar desvios em Risk. Um valor antigo, futuro, ausente ou inválido não alimenta a decisão. A referência é opcional e não participa da autorização de preço. Houve leitura direta do endpoint e teste local do cálculo. A amostra publicada de /api/live não retornou essa referência. A validação contínua desse sinal e o atendimento ao bounty estão pendentes.
- [Guia oficial](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) e [bounties](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/bounties). Janela de construção de 21/01 a 04/02/2027 no calendário do organizador. O código deste relatório é preexistente. Separar commits criados dentro da janela. O guia exige ao menos um bounty. Candidato técnico **CoinGecko · Best DeFi Protocol Powered by the Coingecko API**. Para o envio, comprovar acesso aceito pelo patrocinador e gravar decisão com dados reais. A rota pública anônima sozinha não comprova o requisito. Conferir se ArbSys é aceito na trilha principal. Gravar até três minutos mostrando entradas, bloqueios de risco, contratos, saldo, efeito da precompile e links de transação verificáveis. Não usar o Anvil como execução pública.

## Testes e publicação

| Verificação | Baseline reexecutado | Final |
|---|---:|---:|
| Node, aplicativo | 254 | 254 |
| Node, automação | 495 | 532 |
| Node, total | 749 | **786** |
| Foundry | 50 | 50 |
| Execuções fuzz | 1.024 | 1.024 |
| Chamadas de invariantes | 2.048 | 2.048, zero reverts |
| Suítes de navegador existentes | 10 | 10 |
| Comparações de imagens e geometria | 128 de referência | 128 idênticas |
| Casos adicionais de UX | — | 60 |

O replay de posição exige RPC_CAPTURE e BALANCA_MANIFEST. Foi executado com os dois arquivos e o cenário histórico de dois signatários. As comparações controlam a variação dinâmica. A verificação pública separada cobre as seis abas de cada ambiente, tamanhos 390, 768 e 1440, as duas recusas de swap, descoberta de carteira com endereço público de teste, recarga da sessão e oito links. Não comprova o comportamento de toda extensão instalada. O Control Center anterior passou em quatro larguras e três temas. Os ensaios locais de implantação nos dois chain IDs cobriram oito etapas, HTTP 429/503, -32017 e resposta perdida. Os dois ambientes Anvil completaram compra, venda e reconciliação com provas locais. O diário detectou reorganização e recusou reenvio. Dados e gas locais estão exclusivamente no grupo regression.labs.

Em tentativas intermediárias foram corrigidos um erro de sintaxe e o uso de objeto imutável nos novos testes, e seletores que aguardavam um painel oculto. O primeiro acesso na propagação da versão não encontrou o registro. Revalidação após distribuição confirmou os dez artefatos públicos e o fluxo completo. As verificações não excluem latência e limitação de leitura. O monitor remoto registrou RPC_THROTTLED e STALE_BLOCK em amostras posteriores. O controle de validade permaneceu ativo. Não foi feita auditoria profissional.

Reprodução a partir da raiz com dependências do projeto, Node 24, Foundry 1.7.1, solc do projeto, Chromium, Playwright, Pillow, @metamask/providers e Miniflare compatível. Os scripts do laboratório exigem Anvil isolado com os parâmetros da rede local, sem chaves reais.

```bash
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-preview.mjs
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test)
for suite in *.browser.py; do python "$suite"; done
python automation/test/visual.py /tmp/phase233-visual /tmp/phase232a-baseline
node automation/v5/reconcile233.cjs
node automation/v5/activation233.cjs
mkdir -p /tmp/balanca-public
node automation/test/public233.cjs /tmp/balanca-public/ceremony --reload
node automation/test/tabs233.cjs /tmp/balanca-public/tabs
node automation/test/paused233.cjs /tmp/balanca-public/sides
python automation/test/dual-preview232.py /tmp/balanca-public/dual
python automation/test/setup21.py
python automation/test/center.py /tmp/balanca-public/control
```

Capturas [recibos](automation/evidence/phase233/ceremony.png), [liquidez](automation/evidence/phase233/testnet-liquidity.png), [atividade](automation/evidence/phase233/testnet-activity.png), [compra](automation/evidence/phase233/directions-buy.png), [venda](automation/evidence/phase233/directions-sell.png) e [todos os arquivos](automation/evidence/phase233/). As verificações de swap pausado são específicas ao estado inicial documentado e deverão mudar de resultado após abertura e aportes.

- Início `bd3db146373cb7de90c49deb5df78bcc8c67fe1f`. Implementação do preview `d677be24d881e77a2a1a6795b3ef900b06f8aad6`. Capturas `55d4b1f09f44fbcfa532e2acf5861640adef2f8d`. Último código de validação `af695cbb0ef958b387c5e6ea0b244c8074444a63`. O commit que contém este documento acrescenta apenas o relatório e evidências.
- Worker `balanca-automation-preview` versão `a2f584db-90fc-4274-9546-2c39997eab22` a 100%. Deployment `444d2e8f-feb5-40d7-a8c8-3ffbbc9a0ed6`. SHA-256 do módulo local e baixado `737130efce23a126ff7e485ee6cb55a4880605dcdd249bce42651fa3f4eaa1c3`. As dez respostas públicas verificadas coincidiram com o módulo. Os oito bindings foram preservados. A main, a produção, o preview visual original, os recursos D1, as migrações, os Secrets e os demais Workers foram preservados.

## Recuperação e emergência

1. Se o problema for na interface, em [Deployments](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-automation-preview/production/deployments), conferir que a versão ativa ainda é a deste relatório. Reativar apenas a anterior `4a84e285-9b55-4ee1-9c66-5db60da81b3f` a 100%. Hash anterior `4b909a7aa52aefe4d8abdf36235246d574e02e1ce95b1f0d8047010f35d6147d`. Não apagar o diário do navegador nem restaurar D1 ou Durable Objects. Revalidar bindings e ativos. A versão anterior pode voltar a mostrar GAS OUT OF SCOPE. Não refazer as transações.
2. Se houver risco financeiro em uma ativação posterior, suspender novos grants e submissões no controle privado, acionar o Emergency Stop e conferir os serviços das duas redes separadamente. Se o mercado estiver aberto e exigir pausa, Guardian ou Treasury revisa pause() na rede e no AMM corretos. Uma pausa não cancela transações já transmitidas. Não abrir o mercado para testar a pausa.
3. Verificar nonces, hash da transação, logs, inclusão, canonicidade, finalização, sequência e saldos antes de nova autorização. Isolar reorganizações e operações sem recibo. Um rollback de aplicação não reverte transações finalizadas. Qualquer ação compensatória exige avaliação e autorização próprias.
