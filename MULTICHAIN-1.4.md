# Balança 1.4 · validação operacional em 21/12/2026

**Aprovação parcial.** A branch feature/autonomous-protocol-engine passou de 0175863010245c49fed2b1abfc9d5628a3094b4b para d41e515ee1c6513718ef2841b467e5cec3c1e223 no código. [Amostras históricas, simulação e laboratório](automation/evidence/phase14.json). O JSON é evidência de auditoria. Não o use como autorização ou estado atual.

## Observabilidade e publicação

Apenas o coordenador balanca-automation-testnet mudou. [Monitor](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) e [estado](https://balanca-automation-testnet.julenosinger.workers.dev/status). Os dois previews [isolado](https://balanca-automation-preview.julenosinger.workers.dev/) e [original](https://balanca-wallet-review-preview.julenosinger.workers.dev/), os Workers privados Witness e Reconciler, as políticas de assinatura, o frontend e o Solidity foram preservados. A consulta de metadados confirmou ALCHEMY_API_KEY e ALCHEMY_MAINNET_API_KEY do tipo secret_text antes e após o lançamento. Não houve leitura ou exportação dos valores.

A primeira amostra vem da versão 2bbd64ca-4f30-4635-a067-3e0df6944246, a ampliada de 74e16351-b87d-4e3a-854a-c37a8467c3a0. A versão final f56a9a5f-8d5f-4b07-9f05-b44dce8cbb96 agrupou leituras de canonicalidade. Conferi o módulo remoto com o arquivo reconstruído por `node automation/build.cjs ../proof14`. SHA-256 do coordenador 268f9eebfd14049fc7030a79ae4bdcd7d626c9dc63ab2812b7910c4e5a86e669. Tráfego de validação 100%, cron */5, bindings herdados, D1 stopped=1, emergency_stop=0, generation=1. DRY_RUN ativo, automação, hedge e escritas públicas desativados. Sem migração, criação de recurso ou alteração na main.

## RPC

Primeira varredura autenticada no runtime. O tempo abrange o diagnóstico completo de cada rede. A última coluna é a conferência posterior pelo RPC oficial do bloco comum e código, com âncora de finalidade distinta. Um bloco recente não ganha finalidade por ter o mesmo hash.

|Rede|ID|Bloco|ms|HTTP OK|CU estimadas|Histórico|
|---|---:|---:|---:|---:|---:|---|
|Elysium Testnet|99801|37464638|998|7|206|MATCH|
|Elysium Mainnet|99901|28855449|1217|7|192|MATCH|
|HyperEVM Testnet|998|72845929|316|12|206|MATCH|
|HyperEVM Mainnet|999|54493532|735|10|186|MATCH|
|Arc Testnet|5042002|78499000|776|12|206|MATCH|
|Arc Mainnet|5042|37528542|705|10|186|MATCH|

58/58 respostas HTTP e 1.182 CU estimadas em uma coleta. Para repetir, salvar /multichain em monitor.json e executar `node automation/audit/corroborate.cjs monitor.json`. A admissão isolada não substitui a comparação ao vivo. Os contadores acumulados de cada linha incluem versões anteriores. Em 12:55 UTC a comparação Elysium Testnet mediu 248 ms na leitura de estado Alchemy e 4.097 ms na pública, com STALE_BLOCK no ciclo completo. Elysium e HyperEVM Mainnet registraram RPC_THROTTLED. As leituras públicas avulsas das duas Elysium funcionaram em outros blocos. Bloquear com dados antigos ou divergentes permanece obrigatório. Sem evidência de disponibilidade contínua ou SLA.

Os métodos usam hosts fixos e credenciais por ambiente. O diagnóstico independente respeita orçamento, intervalos e recuo por fonte. O consumo HTTP local até 12:59 UTC, incluindo reservas, somava 41.610 CU Testnet e 2.190 Mainnet. Teto de planejamento de 900 mil/dia, até 27,9 milhões em 31 dias. A franquia de [30 milhões por conta](https://support.alchemy.com/articles/5827006872-what-is-included-in-the-free-tier) é compartilhada. Conferir Usage na Alchemy incluindo outros apps e streams, reduzir a frequência se necessário. Valores externos desconhecidos ficam nulos. O sinal de bloco WSS Elysium tem configuração por ambiente. Não foi comprovada uma sessão WSS Mainnet. [HyperCore streaming](https://www.alchemy.com/blog/hypercore-is-live) é candidato para mercado. Não foi incorporado como prova de conta.

## Fontes e hedge

ArbSys 0x64 retornou número, chain ID e versão 116 em ambas as Elysium. A segunda amostra inclui preços brutos L1Read nas duas HyperEVM, externos à Elysium. Hyperliquid Info fornece a leitura da conta. [Mercado Elysium](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) menciona EL1Read, mas a referência específica não forneceu endereço e ABI verificáveis. [Execução](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descreve ElysiumCoreWriter como evolução futura. Nenhum dos dois foi tratado como operacional.

O relatório de risco agora distingue inventário, posição, exposição bruta e líquida, desvio, residual e cobertura em relação ao total e ao alvo. A leitura WHYPE de zero com alvo 1 gera desvio −1, sem inferir short. Posição e margem atestadas vencidas ficam ausentes. A proposta explicita premissas, custos e restrições das estratégias existentes. Projeções com ordens pendentes não confirmam fills. Nenhuma ordem real.

## Rotação manual · ficha histórica

Elysium Testnet 99801, bloco 37465288 em 21/12 às 09:55:48 de Brasília. Treasury 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d, HedgeMandate 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC, valor zero. Mercado pausado, zero ordens abertas. Guardian ainda Witness. Operator ainda autorizado. Saldo Treasury 0,01309589025119 HYPE. Nonces latest e pending 10. eth_call retornou 0x sem reversão. Estimativa 110155 gas a 100000000 wei, 0,0000110155 HYPE. A conta dedicada apresentou posição e margem livre zero, abaixo do mínimo de 10 USDC. Limites, endereços, hashes e observação em rotationUnsigned.

1. Antes da revisão executar `node automation/rotation.cjs --simulate-testnet > review.json`. Em caso de erro ou divergência, parar. Conferir o novo bloco, pausa, vínculos, ordens, saldo, nonce, limites e custos. Descartar a estimativa antiga.
2. Somente por decisão manual da Treasury, revisar rotateObserver(address,address) no contrato verificado com Reconciler 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 primeiro e Witness 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 segundo. Conferir o destino e a decodificação na carteira. A simulação gerou os bytes abaixo.
3. Após eventual assinatura, conservar review.json e usar `node automation/controlled/profile.cjs review.json 0xHASH` com o hash real. Exigir recibo, eventos, bloco canônico, finalidade e getters. Para esse estado esperar sequência 1→2, revisão 6→7, epochs 1, Guardian e Reconciler mantidos, Operator revogado, observações invalidadas e pendência limpa, pausa e limites preservados.
4. Manter stopped=1. Uma futura autorização independente deve limitar um único par, contratos, identidades, sequência, prazo e gas. Com margem insuficiente não liberar risco nem renovação normal. Não reautorizar Operator.

```
0x7ac45a130000000000000000000000001f10cc82f0007430d6c9dddfabad0cab54cde383000000000000000000000000ca54803244eb16ad50e5c1dbeeef5bad2ec8f8c4
```

## Mainnet e ensaios

[Conexão](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) e [tokens](https://elysium.kinetiq.xyz/docs/contract-addresses.md) para 99901. WHYPE 0xbA876237B0F021A6c6D852d6c26E107997cC5E81, USDC 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65. Nenhum mercado próprio Mainnet foi atestado. Antes de produção separar controle administrativo, banco, DO, signatários, permissões, Secrets e política de emergência. A auditoria administrativa continua parcial devido ao Super Admin comum e tokens amplos. Não houve nova investigação de tokens.

- Criar roles.json local sem chaves, com chain numérico 99901, nonce decimal em string e endereços públicos distintos treasury, guardian, recoveryAdmin, reporter, verifier, account, reconciler, witness e operator. Definir target, maxSize, minInventory, maxInventory, maxGrossExposure, maxSkew, dailyVolumeLimit, maxPosition, maxResidual, minMargin e dailyLimit como strings de inteiros em unidades brutas dos contratos. Não copiar valores ou identidades da Testnet.
- `node automation/readiness.cjs mainnet roles.json` prepara o plano sem assinatura para Treasury EOA, endereços esperados e primeira estimativa. Simular a sequência inteira com a configuração definitiva e revisar custos, tokens, identidades e cada chamada antes de considerar qualquer publicação. A sequência termina com Operator desabilitado. Para um futuro deployment verificar fontes no explorer com o build fixado e usar `node automation/readiness.cjs mainnet roles.json deployment-manifest.json` para comprovar configuração pausada e finalizada. Não há orçamento completo nem endereços definitivos sem esses dados.
- No Anvil descartável usar porta 18677, chain ID 99901 ou 99801 e `node automation/test/readiness-local.cjs mainnet` ou testnet. Executamos os dois contratos V4 e seis passos administrativos em cada rede local, com tokens de laboratório, verificando manifesto e recusando limites alterados. Medidas de gas locais em localOnly não são cotações públicas.
- Em instâncias independentes na porta 18676, executar `node automation/test/automatic.cjs --once`, trocar --once por --zero-audit ou remover o argumento para seis pares. Acrescentar --mainnet-lab para 99901. O primeiro ensaio de renovação detectou que attestPosition invalida o crédito anterior. Corrigimos a decisão intermediária para conferir a primeira observação pendente sem dispensar a segunda fonte. A repetição passou. Seis pares por ambiente, reinício, SQLite, resposta perdida e parada de emergência. Ciclo único de sequência 2→3 em 141 e 140 segundos simulados respectivamente em 99801 e 99901. Caso de auditoria zerada em pausa com Operator revogado sem liberar risco. Assinaturas locais descartáveis e fontes sintéticas.
- O planejador de renovação exige escopo, orçamento por papel, geração, sequência, margem e tempo para terminar. Continua no laboratório. Nenhum signatário público foi armado. Os dois recibos manuais históricos foram reconfirmados. Duas novas tentativas de preparação pública sem envio falharam por STALE_OBSERVATION. Preservados 15 s para evidência externa, até 1,5 s de adiantamento e 300 s contratuais. Não há par automático público.
- Na versão final às 13:00 UTC a admissão autenticada Mainnet Elysium foi atualizada em 1.114 ms. O total local chegou a 44.198 CU com reservas. A comparação simultânea dessa rede ainda apontava limitação anterior. Não antecipamos a próxima tentativa.

## Regressões e reversão

Node 24 com dependências do vault, manifesto original e captura de leitura disponíveis. `node --test *.test.cjs vault/replay.test.cjs automation/test/*.test.cjs` passou de 413 para 427 (254 + 173), zero ignorados na execução final. A primeira execução sem fixtures ficou incompleta. Repetimos com o manifesto de SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d e captura de teste V4 do bloco 37464017. A captura de laboratório usou exceção TLS no navegador devido ao proxy local, sem mudança no produto. Snapshot não registrado no índice. Dez suites browser, execution, hardening, live, multi, position, reserve, review, unified e verify passaram. Comparação contra c93fac8 com mesma captura em 1920×1080, 1440×900, 768×1024 e 390×844 produziu 128 imagens e zero diferenças. Workerd local validou três módulos, política privada, alarmes, duplicação, D1 e emergency stop antes e depois da rotação simulada. Diff check e reconstrução idêntica.

Arquivos de código em automation/ incluem admission.cjs, allocation.cjs, audit/{arbsys,corroborate,providers}.cjs, controlled/renewal.cjs, exposure.cjs, fleet.cjs, head-event.cjs, observer.cjs, readiness.cjs, runtime.mjs e test/{admission.test,automatic,readiness-local,readiness.test}.cjs. Acompanham este relatório e evidence/phase14.json.

Para reverter, confirmar que a versão ativa permanece f56a9a5f-8d5f-4b07-9f05-b44dce8cbb96 e manter a parada. Em Workers & Pages → balanca-automation-testnet → Deployments restaurar 6689912f-5ee7-4ddd-a9bb-a907186559ab após conferir compatibilidade dos bindings. Revalidar nomes dos Secrets, cron, DO, D1, stopped e ausência de escritas. Não restaurar dados antigos sobre o histórico. Usar git revert do commit de implementação na branch, preservando o registro da auditoria. Reverter código não desfaz uma eventual rotação on-chain.
