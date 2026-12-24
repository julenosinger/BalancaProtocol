# Reconciliação de taxas do assistente V5 nas duas redes

## Mainnet após a rotação de observadores

O proprietário informou que a Rabby mostrou apenas a taxa base em `receipt.effectiveGasPrice` na etapa 7. O campo `tx.gasPrice` no mesmo caminho já incluía a prioridade. A comparação foi repetida com o RPC da Elysium, o explorer, o bloco de inclusão, os campos assinados e o débito da Treasury. A captura identifica o caminho que devolveu a projeção. Ela não identifica se a omissão nasceu no nó, no cache ou na extensão.

| Etapa | Bloco | Gas usado | Teto assinado em gwei | Preço pago em wei/gas | Custo em wei |
|---|---:|---:|---:|---:|---:|
| [5 · setRisk](https://elysium.kinetiq.xyz/tx/0x4502500ccf4f63d47f1f5b292e2d87980cb16330a2a7cdb2b28408fe4ccd357f) | 30.303.211 | 83.310 | 0,7151 | 500.000.000 | 41.655.000.000.000 |
| [6 · bindMandate](https://elysium.kinetiq.xyz/tx/0x060bcb7125dcbafe189768349ddb8a6eb1a242ed29150f7279aa1c08cbdb592c) | 30.305.044 | 63.197 | 0,7150 | 500.000.000 | 31.598.500.000.000 |
| [7 · rotateObserver](https://elysium.kinetiq.xyz/tx/0x097e824c8a2edb9e3aa3088d533d998f974e388119757ec7d236cc312d7894fa) | 30.319.672 | 118.207 | 0,7152 | 500.100.001 | 59.115.320.818.207 |

O RPC público e o checkpoint de finalidade da Alchemy coincidiram no bloco 30.333.656 (`0x7f263de3b4d5a258c690ebbea4e4d11aefa77c1cccf6ed3a36f43ad32f8de2c5`). As sete transações tiveram sucesso e foram finalizadas. O total pago foi 0,006215101114348207 HYPE. Restaram 0,003624898885651793 HYPE do orçamento de 0,00984 HYPE. O proprietário reconheceu apenas os desvios históricos de teto das etapas 5 a 7. Cada desvio continua marcado como `SIGNED_PRICE_CAP`. O limite para a próxima solicitação continua em 0,6 gwei.

### Por que a etapa seguinte ficou bloqueada

O preço EIP-1559 é calculado em wei inteiros como `base + min(prioridade, teto - base)`, respeitando os limites dos campos. Na etapa 7, a taxa base de 500.100.000 mais a prioridade de 1 resulta em 500.100.001 wei por unidade. Aceitar apenas a base subestimaria o débito em 118.207 wei. Tanto o débito exato quanto o explorer confirmam o preço maior. Não existe margem de arredondamento nem exceção por hash.

O Worker anterior usava `redirect: 'error'`, que o runtime workerd rejeitou antes da requisição ao explorer. Na reprodução, o serviço respondeu 503 e o checkpoint alternativo ainda estava no bloco 30.318.173, abaixo da inclusão. O alerta não diferenciava essa espera de uma contradição financeira. A consulta corrigida usa `manual`, recusa redirecionamentos e exige resposta 200 e recibo compatível. Uma divergência real do explorer permanece bloqueante. Quando a fonte está indisponível, a alternativa continua exigindo débito, nonce, blocos adjacentes e checkpoint finalizado. Se este estiver atrasado, o aviso agora mostra as duas alturas.

Os hashes reconhecidos permitem localizar os recibos quando o histórico local é um prefixo incompleto e compatível. Todo recibo passa pelas verificações normais. O histórico serve exclusivamente para recuperação. O código não assina nem reenvia na recuperação. Uma sessão que já registrou outra transação ou perdeu a resposta da carteira deve conferir o hash antes de qualquer nova ação.

## Verificação da etapa 8 já incluída

A [oitava transação](https://elysium.kinetiq.xyz/tx/0xd2f78eed67f4638f98fb74536937c997e63e3e4e5e6fdde1d5c5803623b6f848) foi incluída em 24/12/2026 às 00h08min40s de Brasília no bloco 30.343.613, com status 1. A Treasury já consumiu o nonce 7. **Não envie a operação de novo.** A sequência abaixo serve apenas para conferir o resultado.

1. Abrir o [assistente Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet) no mesmo perfil da Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822` na Elysium 99901. Recarregar sem apagar o armazenamento. Usar o arquivo de identidades original e o teto de `0.6` gwei.
2. Usar **Load & check plan**. Conferir o plano `0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68` e a lista em **Confirmations**. Caso ainda haja só sete hashes e a finalidade esteja confirmada, colar o oitavo hash `0xd2f78eed67f4638f98fb74536937c997e63e3e4e5e6fdde1d5c5803623b6f848` em **Next transaction hash** e usar **Verify & recover**. Se já houver oito, dispensar a recuperação.
3. Com os oito hashes, usar **Check & simulate** em **Verify final state**. A operação consulta o estado. Se algum RPC estiver atrasado, aguardar a finalidade. Se houver outro hash na oitava posição, interromper e investigar. Não usar **Confirm in wallet**.
4. O resultado esperado após a verificação completa é **All eight transactions finalized** e o link **Open verified V5**. A assinatura financeira e a ativação do mercado continuam fora deste procedimento.

A transação chama `configure(0x0000000000000000000000000000000000000000, 0, 0)` no AtomicMandate `0xaD83788CcAE7A419D91CF4D3b76073641f0E571E`, sem transferência de valor. O hash da calldata é `0xfe692b3d2c5480c9cbb6dde351e8a6a1966f4b31ef2788f3a67cc6e8f9014f24`. A simulação anterior ao envio estimou 69.883 gas no bloco 30.341.631. O recibo consumiu 69.025 gas de 104.823 assinados. A prioridade foi zero, o preço pago foi de 500.050.000 wei por gas e a taxa exata de 0,00003451595125 HYPE coincidiu com o débito da Treasury. O teto assinado de 715.000.000 wei por gas também excedeu os 600.000.000 permitidos. A aplicação aponta a exceção. O total das oito operações foi de 0,006249617065598207 HYPE e a diferença para o orçamento original é de 0,003590382934401793 HYPE. Esse valor não autoriza despesas adicionais.

No bloco da inclusão, foram verificados o envelope assinado, o evento `Mandate` com os três campos zerados, os três hashes de runtime, o vínculo recíproco entre AMM e Mandate, o estado pausado, os saldos e a contabilidade zerados nos dois ativos, o Operator revogado, a revisão 5, a sequência 1 e o epoch 1. O RPC e o explorer concordaram. O assistente interrompeu a revisão assim que os nonces confirmado e pendente mudaram para 8. A tentativa de verificar os oito recibos com `finalized` ainda em 30.333.656 foi corretamente recusada.

Em nova leitura, o RPC e o explorer da Elysium retornaram o mesmo bloco para `safe` e `finalized`, 30.349.209, hash `0x73a747e8d34123d32867fdcb1a9d36fbc5158a16b7fcc5957f800056187742e9`. O hash de inclusão permaneceu `0xd1d7819f598070b2a70e0cd176dc16a3b1cb8dcd50e702cf8c1db68e9aca05d5`, índice 1. A chamada de leitura `T.review` com os oito hashes e o serviço de recibos publicado retornou estado completo no bloco 30.350.313, nenhuma transação para assinatura e custo acumulado de 6.249.617.065.598.207 wei. O desvio da etapa 8 continua em aberto para reconhecimento separado. As etapas 5 a 7 foram reconhecidas pelo proprietário. Não foi possível identificar a versão da extensão ou repetir a sessão particular da Rabby.

## Verificação reproduzível

As [evidências de leitura](automation/evidence/fee-reconciliation-v32.json) incluem os oito hashes e os valores em wei. A [execução após publicação](https://github.com/julenosinger/BalancaProtocol/actions/runs/51498521510) verificou também os arquivos efetivamente servidos.

O [código do assistente](https://github.com/julenosinger/BalancaProtocol/commit/54469c10f278b6af8f1e6642e757ada2cb7bbab6) passou pela [rotina de regressão](https://github.com/julenosinger/BalancaProtocol/actions/runs/51496660580). A rotina usa as duas redes, carteiras descartáveis em Anvil e adaptadores de leitura em Chromium. O teste [configure](automation/test/fee-proof.configure.cjs) lê as sete transações públicas, reconstrói seus hashes e emissores, verifica os eventos, a inclusão e os custos, e reproduz em memória apenas os preços que o proprietário observou nas etapas 3, 4 e 7. Usa o mesmo RPC público nos dois adaptadores, com evidência adicional pelo explorer ou pelo débito e checkpoint da Alchemy. Não acessa a extensão real nem recria o arquivo do proprietário. O teste interrompe a simulação se o nonce 7 já estiver em uso.

```sh
node automation/test/fee-proof.configure.cjs
node automation/test/fee-proof.configure.cjs --debit
node automation/test/fee-proof.configure.cjs --published
node automation/test/fee-proof.configure.cjs --published --final=0xd2f78eed67f4638f98fb74536937c997e63e3e4e5e6fdde1d5c5803623b6f848
```

## Publicação no preview

Em 24/12/2026 às 00h08min25s de Brasília, o Worker `balanca-automation-preview` passou integralmente para a versão 32, `50385978-19b2-4df5-b6ea-28890fc97b35`, implantação `cbf281c3-3766-4b86-a41c-e658b4ae0749`. O SHA-256 `c112034284b37b0996be62579d69e6ab648afc294695a5d2023b83c24aa17ed0` coincidiu com o build local e o do GitHub. As oito vinculações foram comparadas antes da promoção. A consulta ao [recibo histórico pelo preview](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/fee-receipt?network=mainnet&hash=0x097e824c8a2edb9e3aa3088d533d998f974e388119757ec7d236cc312d7894fa) retornou HTTP 200 e 500.100.001 wei por gas.

A versão passou em 866 testes Node (254 do aplicativo e 612 da automação), 50 testes Foundry, 1.024 execuções de fuzzing, 2.048 chamadas de invariantes, seis ensaios de implantação completos em Anvil, dez suítes de navegador e 128 comparações visuais sem diferenças. Após a publicação, o JavaScript servido nos dois assistentes teve SHA-256 `9d7929e91d0527a6f00eb08ff26126f2ecd167adf8214d43d46f2d7b61c84b75`. O aplicativo, os dois assistentes e os arquivos de manifesto e compilação coincidiram com os artefatos locais. O navegador verificou oito recibos públicos da Testnet em duas leituras por adaptador, Rabby e MetaMask, com projeções alteradas apenas no teste. Nenhuma solicitação de envio foi feita pelo teste. O hash público de uma transação não identifica a versão da página que gerou o pedido de assinatura.

Se for preciso reverter o aplicativo, suspender novas confirmações, preservar o diário e usar **Workers & Pages → balanca-automation-preview → Deployments → Rollback** para a versão 31, `b627e7b4-9f41-4202-9927-66574c316364`. Conferir os oito vínculos e o SHA-256 `f5eb0739f64da90e3010274d2d83f220363f2fcfa80227804b74529973ab4bb0`. Essa versão pode voltar a falhar na consulta ao explorer. O rollback não reverte transações on-chain.

## Histórico da versão 31

Os dados e passos a seguir documentam o estado anterior. Para a implantação atual, use a verificação da etapa 8 acima.

### O que mudou

O assistente confundia divergência no preço apresentado pelo RPC com divergência na cobrança da rede. A primeira recuperação cobria apenas o recibo de `setGuardians`. Depois que a Treasury executou `setLimits`, o comparador estrito interrompeu a próxima revisão pelo mesmo motivo na etapa 4.

A rotina de produção em [fee-proof.cjs](automation/v5/fee-proof.cjs) recebe a etapa, a ação do plano, a transação, o bloco e os dois conjuntos de leituras. Não há lista de hashes autorizados a passar pela reconciliação. A mesma rotina atende às duas criações de contratos e às seis chamadas administrativas em 99801 e 99901, com carteiras EIP-1193. O adaptador histórico de testes continua exercitando a antiga amostra. A rota de consulta da versão anterior continua disponível para abas que já estavam abertas.

O histórico de hashes públicos e o reconhecimento do proprietário ficam em [deployment-acknowledgments.json](automation/evidence/deployment-acknowledgments.json). São pistas de recuperação e anotações de auditoria. Cada recibo precisa passar pelas verificações de execução e finalidade. O assistente preserva diários incertos, divergentes ou bloqueados por outra sessão.

### Critérios para reconhecer o custo

1. [treasury23.cjs](automation/v5/treasury23.cjs) confere rede, emissor, destino ou endereço criado, nonce, valor zero, calldata, logs, índice da transação e bloco canônico. Compara os dois caminhos na mesma altura finalizada. Uma reorganização ou finalidade insuficiente interrompe a revisão.
2. [fees233a.cjs](automation/v5/fees233a.cjs) compara quantidades inteiras em wei. No modelo EIP-1559, o cálculo segue o menor valor entre o teto assinado e a soma da taxa base do bloco com a prioridade. Nos tipos 0 e 1 vale o preço assinado. O teto de uma transação tipo 2 pode aparecer em `tx.gasPrice` e não deve ser usado como custo efetivo.
3. Se houver conflito, somente a projeção de preço de uma fonte pode ser isolada. A outra precisa concordar com o cálculo. A rotina reconstrói o envelope assinado e exige o hash exato da transação incluída. Valores contraditórios em campos assinados, taxa base, gas consumido, índice ou identificação do bloco impedem a recuperação.
4. A confirmação adicional vem do recibo no explorer da própria rede. Se o serviço estiver indisponível, a rotina verifica o saldo e o nonce da Treasury nos blocos adjacentes, o vínculo entre esses blocos e a mesma referência finalizada obtida da Alchemy. O nonce precisa avançar exatamente uma vez, com débito igual ao custo calculado. Outro movimento no bloco que torne essa diferença ambígua impede o uso desse caminho. Uma resposta contraditória do explorer bloqueia a operação.
5. As observações originais continuam disponíveis em **Fee comparison**. O cálculo passa novamente pelo comparador e pelo orçamento cumulativo. Os dois caminhos do navegador podem compartilhar o mesmo provedor. O débito é uma verificação contábil complementar. A referência da Alchemy corrobora a altura finalizada. Ela não fornece um segundo preço.
6. A reutilização de uma verificação concluída dura até 120 s em memória, por plano e sessão de provedores. O assistente reconfere os cabeçalhos, a inclusão, a finalidade e a taxa base. A próxima operação sempre usa dados atuais para nonce, saldo, gas, código e simulação. A validade de observações financeiras não mudou.

### Evidência Mainnet

O [recibo de setLimits](https://elysium.kinetiq.xyz/tx/0x926acf0074f979b42d0ba7bcb71a3225fbff2fbf86d1548bdf1ef9c43b98a1e5) corresponde à Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822`, nonce 3. A inclusão aconteceu em 23/12/2026 às 21h36min46s de Brasília no bloco 30.287.406, índice 1. O bloco finalizado 30.287.866 cobriu a inclusão. O código de AtomicAMM, o evento Risk e os cinco limites lidos no bloco corresponderam ao plano.

| Campo | Valor |
|---|---:|
| Gas assinado | 77.915 |
| Gas consumido | 51.550 |
| Taxa base | 500.000.000 wei |
| Prioridade | 10.000 wei |
| Preço efetivo | 500.010.000 wei |
| Teto assinado | 715.100.000 wei |
| Teto autorizado | 600.000.000 wei |
| Custo da etapa 4 | 0,0000257755155 HYPE |
| Total das quatro etapas | 0,00608273229353 HYPE |
| Saldo do orçamento de 0,00984 HYPE | 0,00375726770647 HYPE |

O proprietário reconheceu somente o desvio histórico de teto da quarta assinatura, registrado como `SIGNED_PRICE_CAP`. O limite original e o orçamento permanecem inalterados. O valor efetivamente pago ficou abaixo do teto de preço.

#### Validação com a extensão Rabby

O proprietário confirmou no Preview 31 que as etapas 3 e 4 foram reconciliadas, a simulação de `setRisk` passou e **Confirm in wallet** ficou habilitado. A implantação pública da Mainnet tinha quatro etapas finalizadas no momento da consulta. A etapa 5 ficou em revisão.

| Transação | RPC via Rabby em wei/gas | RPC público em wei/gas | [EIP-1559](https://eips.ethereum.org/EIPS/eip-1559) em wei/gas | Custo verificado em HYPE |
|---|---:|---:|---:|---:|
| [3 · setGuardians](https://elysium.kinetiq.xyz/tx/0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55) | 500.000.000 | 500.010.000 | 500.010.000 | 0,00005342756853 |
| [4 · setLimits](https://elysium.kinetiq.xyz/tx/0x926acf0074f979b42d0ba7bcb71a3225fbff2fbf86d1548bdf1ef9c43b98a1e5) | 500.000.000 | 500.010.000 | 500.010.000 | 0,0000257755155 |

Os valores vieram de **Fee comparison** na extensão real com o RPC público da Elysium configurado manualmente. A resposta recebida via carteira mostrava só a taxa base. Faltavam os 10.000 wei de prioridade por unidade de gas. Usar esse preço teria subestimado o total das duas transações em 0,00000000158403 HYPE. O proprietário confirmou o débito reconciliado e o total das quatro etapas. Esses dados localizam a divergência no caminho da carteira. A origem exata dentro da extensão, de um cache ou do nó RPC não foi determinada.

O endpoint do explorer via Preview devolveu HTTP 503 durante um dos testes. A API direta respondeu e a verificação alternativa por débito e finalidade foi exercitada. Na MetaMask, a cobertura usa um provedor de teste compatível com EIP-1193. Não há confirmação manual de uma extensão MetaMask real.

A simulação de `setRisk` na Mainnet retornou 84.224 gas no bloco 30.297.770 e novamente no bloco 30.302.428 após a publicação. A estimativa é pontual e deve ser atualizada em cada revisão. O ensaio em [fee-proof.public.cjs](automation/test/fee-proof.public.cjs) usa os dados públicos das quatro etapas anteriores e a calldata identificada na captura do proprietário. Não exporta outro manifesto, não tem acesso ao arquivo original de identidades e não chama a carteira.

### Procedimento histórico da versão 31

1. Abrir o [assistente Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet) no perfil da Treasury e manter o diário existente. Importar o mesmo `roles.json` com o teto de `0.6` gwei.
2. Usar **Load & check plan** e conferir o plano `0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68`. Com as quatro operações finalizadas, a próxima é **Step 5 of 8**, `setRisk`, nonce 4, destino `0xaD83788CcAE7A419D91CF4D3b76073641f0E571E`, valor zero.
3. Usar **Check & simulate**. Conferir **Fee comparison** e o hash da calldata `0x603eb0564d3504a37acc691a9e8b8dfb01121b271d973fb038273a5597749ec8`. Para validar o hotfix, parar antes de **Confirm in wallet**.
4. Se uma transação já tiver sido transmitida, recuperar pelo hash e aguardar a finalidade. Não repetir uma operação, mesmo se a carteira tiver alterado o teto. Uma solicitação da carteira que eleve parâmetros acima dos revisados deve ser rejeitada. Nenhuma nova permissão financeira resulta desta entrega.

### Publicação e validação

O [código publicado](https://github.com/julenosinger/BalancaProtocol/commit/4bba0295366cf81becd94dfa853bf431d7a73089) substitui a exceção por etapa no fluxo do navegador. Os commits seguintes acrescentam verificações e documentação. O assistente da [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) e o da [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet) compartilham o mesmo código. As redes mantêm planos, contratos e históricos distintos.

O Worker `balanca-automation-preview` passou para a versão 31, `b627e7b4-9f41-4202-9927-66574c316364`, implantação `3e6f32ea-5cfb-4e23-befe-6fdae351e36e`, com 100% do tráfego. O SHA-256 completo `f5eb0739f64da90e3010274d2d83f220363f2fcfa80227804b74529973ab4bb0` coincidiu entre o build da CI e o conteúdo carregado da Cloudflare. Os oito vínculos existentes foram mantidos. O procedimento não altera contratos, manifestos, chaves, D1 ou serviços privados.

A [execução anterior à publicação](https://github.com/julenosinger/BalancaProtocol/actions/runs/51480497266) cobriu o build candidato. A [execução posterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/51481795641) compara também o JavaScript servido e executa os testes de divergência no Preview. Os dados por hash estão em [fee-reconciliation.json](automation/evidence/fee-reconciliation.json).

| Cobertura | Resultado |
|---|---|
| Node | 254 do aplicativo e 601 de automação. Total de 855, com 24 novos desde a versão 30 e 44 desde `41bc9c5`. |
| Foundry | 50 testes, incluindo 1.024 execuções de fuzz e 2.048 chamadas de invariantes, sem reversões no invariante. |
| Navegador | Dez suítes anteriores e 128 comparações visuais da interface com dados históricos da V4 sem diferenças, em relação a `41bc9c5`. O assistente V5 teve verificações próprias. |
| Integração local | Seis sequências completas de oito etapas com Anvil e Chromium nas duas redes configuradas, cobrindo preço tradicional e EIP-1559. |
| Leituras públicas | Os 12 recibos originais foram revalidados. Para exercitar o caminho de recuperação, uma cópia de cada leitura recebeu um preço incorreto controlado. Os custos recuperados coincidiram com os originais. |
| Controles negativos | Conflitos de gas consumido, assinatura, teto, prioridade, preço base, bloco, finalidade, recibo auxiliar ou ausência de um valor corroborado bloquearam a validação. |

O teste de navegador sobre a Testnet usa adaptadores EIP-1193 para reproduzir oito projeções incorretas simultâneas e repetir a leitura duas vezes por carteira. O teste público da Mainnet consulta o histórico da Treasury e simula a próxima chamada enquanto o nonce disponível for 4. Não usa a carteira do proprietário. A verificação na Rabby instalada, descrita acima, confirmou a passagem da etapa 4 para a 5. Os testes também abriram as seis abas do aplicativo publicado nas duas redes.

### Como reproduzir

A definição em [v5-fee-evidence.yml](.github/workflows/v5-fee-evidence.yml) registra as dependências e os comandos usados. Em ambiente com Node 24 e dependências de `vault` instaladas, os comandos abaixo verificam o algoritmo e os blocos públicos. Os dois últimos exigem RPCs disponíveis. O ensaio de leitura encerra a simulação da etapa 5 se o nonce tiver avançado ou estiver pendente.

```sh
node --test automation/test/fee-proof.test.cjs
node automation/test/fee-proof.public.cjs mainnet
node automation/test/fee-proof.public.cjs testnet
```

### Rollback histórico da versão 31

Suspender confirmações e preservar o diário por rede e o arquivo de identidades. Em Cloudflare, abrir **Workers & Pages → balanca-automation-preview → Deployments**. Em caso de regressão, selecionar a versão 30, `d9ff09c7-473e-465f-b52a-4a95eff7c941`, e usar **Rollback**. Conferir o SHA-256 `f964c39a4ac3b8b837e5a8aa752ab133d1f8ff46e83f26675fa783800f10039e` e os oito vínculos antes de retomar as consultas. Essa versão pode voltar a bloquear a etapa 4. Manter qualquer envio suspenso até reconciliar os hashes já conhecidos. Um rollback do aplicativo não reverte uma transação na blockchain.
