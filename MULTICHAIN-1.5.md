# Fase 1.5 · 21/12/2026 · validação parcial

Base 04e29a6a04af994614bbf0288fb226bb30ae181e. Código fc6c87b58cf4c607391ef126b73396796aba8eaf em feature/autonomous-protocol-engine. [Dados auditáveis](automation/evidence/phase15.json). Horários em UTC, exceto onde indicado. Todos os dados arquivados são históricos e não autorizam operações.

## Roteiro da Treasury

A interface aprovada não tem ação integrada específica para rotateObserver. O utilitário de revisão usa o simulador existente. Não possui adaptador de assinatura. Execute na raiz com Node 24 e dependências do vault instaladas. Conserve o arquivo gerado para verificar a transação.

1. Executar `node automation/audit/treasury.cjs review-15.json` com um nome novo. Conferir que a simulação terminou, rede 99801, Treasury 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d, destino 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC, valor 0 HYPE, mercado pausado, zero ordens, nonce livre e saldo suficiente. Se houver falha, não prosseguir.
2. Apenas após decisão do proprietário, em uma ferramenta de interação com contrato que permita revisão decodificada na carteira Treasury, selecionar rotateObserver(address,address). Primeiro 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 (Reconciler), segundo 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 (novo Witness). Conferir o seletor 0x7ac45a13, os argumentos e todos os bytes com a nova saída intent.data. Se a ferramenta não permitir conferir, interromper. A carteira continua responsável pela assinatura.
3. Para comparação adicional, salvar somente o objeto do rascunho com chainId numérico, from e to em checksum, value em hex 0x0 e data em hex. Executar `node automation/audit/treasury.cjs review-final.json draft.json`. Rejeita campos extras, divergências ou arquivo de saída existente. Conferir separadamente nonce e taxas atuais. Em dúvida sobre envio anterior, recuperar pelo histórico antes de nova tentativa.
4. Após eventual envio executar `node automation/controlled/profile.cjs review-final.json 0xHASH` com a última ficha usada e o hash real. Exigir recibo final, canonicalidade, PositionInvalidated e Mandate, Guardian preservado, Reconciler mantido, Witness dedicado, Operator zerado, observações invalidadas, pausa mantida, sequência 1→2, revisão 6→7, epochs 1 e limites inalterados. As mudanças esperadas ainda não ocorreram nesta intervenção.
5. Manter escrita desligada. O ciclo público exige nova autorização para somente um par e confirmação do perfil pós-rotação. A renovação contínua requer mandato próprio. Não há autorização para restaurar Operator.

Simulação em 37.468.072 às 10:18:35 de Brasília. eth_call retornou 0x sem reversão, nonce latest/pending 10/10, estimativa 110.171 gas a 100.000.000 wei, custo estimado 0,0000110171 HYPE, saldo 0,01309589025119 HYPE. Limites no JSON rotation.before, inclusive posição máxima 2, residual 0,2, ordem máxima 0,5 e margem mínima 10 USDC. A leitura atual da conta dedicada foi zero HYPE e zero USD livres. Não conceder risco adicional.

## Continuidade, fontes e risco

O planejador em controlled/renewal.cjs agora exige que a sequência final corresponda à confirmação no diário. Sem essa correspondência exige recuperação. minIntervalSeconds regula o espaçamento de pares quando configurado, sem adiar a segunda observação de um par aberto. A janela precisa comportar ambos os passos antes da expiração da posição, margem e sessão. Manter controles de nonce, escopo, orçamento e pausa. A primeira observação invalida o crédito anterior. O planejador está isolado no laboratório.

Dois recibos públicos manuais anteriores tiveram finalidade reconfirmada. O teste adicional de workerd local com fontes reais falhou na simulação Witness com STALE_OBSERVATION. Na execução direta de diagnóstico, sources levou 13.024 ms. As idades de Info e L1Read passaram de 9.379/9.594 ms para 18.215/18.430 ms após mais 8.836 ms. Posição e margem coincidiram, mas não há autorização para reutilizar leituras vencidas. Não há comprovação de causa exclusiva de rede ou de estabilidade contínua. Repetir `node automation/test/runtime-read.cjs ../build15 --read-testnet` localmente, com Miniflare, sem chaves. Exigir evidências abaixo de 15 segundos, adiantamento até 1,5 s e contrato de 300 segundos.

ArbSys 0x64 em Elysium retornou arbBlockNumber, arbChainID e arbOSVersion 116 em 37.467.390/99801 e 28.863.083/99901. Reproduzir com `node automation/audit/arbsys.cjs`. O Balança lê contratos V4 da Elysium e registra contexto de rede. A conta HYPE é comparada por Hyperliquid Info e HyperEVM L1Read externo na rede 998 (0x80a, 0x800, 0x80f). [Mercado Elysium](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) remete a EL1Read, mas /docs/el1read.md retornou 404. [Execução](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descreve upgrade para ElysiumCoreWriter. Sem endereço e ABI confirmados, nenhum desses dois foi invocado. A demonstração comprova contexto nativo e reconciliação externa, sem alegar hedge nativo.

Em allocation.cjs a função stress mede posição e residual de um preenchimento hipotético, rejeita excesso e frações fora do lote, sinaliza aumento de risco, cruzamento do alvo e necessidade de reconciliação. Não credita ordens pendentes. Em Testnet o inventário WHYPE observado foi zero e alvo 1, com desvio −1, sem posição short inferida. A margem confirmada está indisponível. Os cenários positivos, funding adverso, correção de excesso, liquidez limitada e fills foram simulados. Roteamento entre redes permaneceu em simulação.

## Plano Mainnet para revisão

1. Confirmar [tokens oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses.md) na 99901. WHYPE 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 e USDC 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65. Não reutilizar identidades Testnet. Preencher roles.json com as nove identidades públicas e limites em unidades brutas definidos em [1.4](MULTICHAIN-1.4.md). Aprovar limites específicos, administração independente dos dois signatários, banco e DO isolados antes de operação. Sem chaves no arquivo. Auditoria administrativa continua parcial.
2. Usar `node automation/readiness.cjs mainnet roles.json` para plano não assinado, nonce, colisões, bytecode e endereços previstos. Em Anvil local vazio na porta 18677 com chain ID 99901 executar `node automation/test/readiness-local.cjs mainnet roles.json PRECO_WEI` substituindo o último argumento pela hipótese de preço de gas. Isso prepara labManifest V4 exclusivamente local com hashes, ABIs, estimativas e recibos locais. Sem os argumentos opcionais gera identidades descartáveis, sem custo monetário atribuído. Não importar labManifest em rede pública.
3. No ensaio descartável Mainnet foram estimados 8.060.615 gas e consumidos 8.059.817 para as oito etapas. Ver detalhes de cada chamada no JSON. Tokens simulados no Anvil. Reestimar no ambiente alvo, incluindo custos de dados, antes de propor valores definitivos. Implantar BalancaAMM e HedgeMandate apenas com aprovação posterior, configurar setGuardians, setLimits, setRisk, bindMandate, rotateObserver e configure com Operator revogado. Conferir fontes no explorer e executar `node automation/readiness.cjs mainnet roles.json deployment-manifest.json` com manifesto público real. Exigir pausa, limites e recibos finalizados. Nenhum deployment público executado ou solicitado.

## Regressão e infraestrutura

432/432 Node (254 aplicativo e 178 automação), 10/10 suítes *.browser.py, 128 imagens e geometrias idênticas contra c93fac8 com captura congelada, quatro resoluções. Node 24, manifesto V4 e captura de leitura do laboratório 1.4. Executar `node --test *.test.cjs vault/replay.test.cjs automation/test/*.test.cjs`, `python automation/test/visual.py ../screens15 ../baseline14` e `node automation/test/runtime.cjs ../build15` após `node automation/build.cjs ../build15`. Workerd sem saída externa passou com DO, D1, políticas privadas e emergency stop. O teste extra com fontes públicas está separado acima.

Laboratório em Anvil 99801 e 99901, seis pares consecutivos em cada, recuperação, reinício, recibos atrasados, uma sessão única e uma sessão de margem zero por rede conforme roteiro 1.4. Um recibo local inicialmente nulo motivou espera limitada pelo mesmo hash sem reenvio. Ambas as configurações passaram após a correção. Não houve assinatura pública.

[Coordenador](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) versão a27f48c6-a0b5-431f-98f8-8017d946cb23, módulo conferido com SHA-256 3f45d18c46632d825545525432d52cc5be424bb45b7e94cb3b61f4baeb5a5419. Cron */5, ambos os Secrets Alchemy preservados, D1 stopped=1, generation=1, emergency_stop=0. Nenhuma migração. Workers privados e previews [isolado](https://balanca-automation-preview.julenosinger.workers.dev/) e [original](https://balanca-wallet-review-preview.julenosinger.workers.dev/) preservados. Para voltar, conferir versão ativa, manter parada, restaurar f56a9a5f-8d5f-4b07-9f05-b44dce8cbb96 nos Deployments de balanca-automation-testnet, revalidar cron, bindings, Secrets, stopped e ausência de escrita. Reverter fc6c87b por git revert sem apagar histórico. Rollback não reverte transações on-chain.

## Revalidação pública às 14:57 de Brasília

A simulação mais recente (rotation no JSON) foi concluída sem envio no bloco 37.501.755 às 14:57:23. Mesma intenção e perfis, nonces 10/10, saldo Treasury 0,01309589025119 HYPE e gas atualizado 110.201 a 100.000.000 wei (0,0000110201 HYPE). Não usar os parâmetros históricos para assinar.

Agrupamos as verificações canônicas independentes e a leitura de código com o marcador de finalidade. As coletas pagas são serializadas por ambiente e isoladas entre aplicativos. O monitor agora mede diferença de alturas e idade do bloco antes da leitura. A tabela usa diferenças dos contadores do coordenador entre 13:17 e 17:57 UTC. A coluna Alchemy mede o último diagnóstico autenticado isolado em cada rede. A coluna de sucesso mede a rotina completa, dupla nas Elysium e pública nas outras redes, e não a taxa de disponibilidade da Alchemy.

|Rede|Alchemy ms|Sucesso da rotina|Último resultado da rotina|
|---|---:|---:|---|
|Elysium 99801|2598|40/52|MATCH V4, pausado|
|HyperEVM 998|342|52/56|OK|
|Arc 5042002|619|56/56|OK|
|Elysium 99901|945|0/7|RPC_THROTTLED em eth_getBlockByNumber no secundário|
|HyperEVM 999|908|39/52|RPC_REJECTED na rede e RPC_THROTTLED no mercado|
|Arc 5042|656|56/56|OK|

Na última comparação Elysium Testnet o bloco comum tinha 1.230 ms e diferença de uma altura. A leitura de estado levou 277 ms via Alchemy e 4.099 ms via RPC oficial. A comparação e o snapshot completo levaram 6.970 ms. Não há evidência de que todos os erros diminuíram. As limitações do secundário da Elysium Mainnet ainda impedem admissão dupla. Não promover sucesso isolado a autorização.

Consumo diário HTTP estimado com reservas de 109.268 CU (91.688 Testnet e 17.580 Mainnet). O teto de 900 mil/dia deixa 2,1 milhões em um mês de 31 dias para outros usos na franquia de 30 milhões. WebSockets e outros projetos não estão incluídos nos contadores. Conferir Usage da conta antes de ampliar cadência. Não foi verificada a franquia remanescente da conta.

Uma segunda coleta direta terminou em L1_REORG_OR_STALE. O código reúne bloco reorganizado e evidência antiga nessa mensagem. Não há prova de reorganização. A comparação fresca continua sendo requisito antes de qualquer ciclo.
