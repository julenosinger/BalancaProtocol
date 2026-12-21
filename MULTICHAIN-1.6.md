# Fase 1.6 · operação de validação em 21/12/2026

[Monitor](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) · [estado](https://balanca-automation-testnet.julenosinger.workers.dev/status) · [evidências](automation/evidence/phase16.json)

O commit inicial da branch feature/autonomous-protocol-engine era 0b6e92a40ad1b81f3e3ae09c72c1c5129769e987. Implementação bc7c366050d3a9085d980cef79d686cbbf987233. Nenhuma transação pública foi enviada. A conta dedicada, os dois contratos V4, a main, os dois previews, a UI e os dois signatários privados foram preservados.

## Treasury · guia da operação manual

1. Antes de operar, conferir o histórico da carteira para evitar duplicidade. Revalidar com `node automation/audit/treasury.cjs review-now.json` em uma cópia da branch com Node 24 e as dependências do vault. Se a rotação já constar no histórico ou se houver divergência, não repetir. O arquivo de saída precisa de nome novo e será utilizado na verificação. [Ficha de referência](automation/evidence/rotation16.json) histórica.
2. Abrir o [ABI Playground do ContractForge](https://0692fb46.contractv4.pages.dev/abi-playground). A seleção inicial pode ser Arc Mainnet. Usar **Change network → Testnets → Elysium Testnet** e conferir 99801. Apenas então usar **Connect Wallet** com a Treasury 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d.
3. Em **Contract address** colar 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC. Selecionar **ABI source → Paste custom ABI**. Colar a linha abaixo e clicar em **Load contract**. O [ABI mínimo](automation/evidence/rotation16.abi.json) contém somente o item extraído de vault/HedgeMandate.abi.json.

```json
[{"inputs":[{"internalType":"address","name":"observer","type":"address"},{"internalType":"address","name":"second","type":"address"}],"name":"rotateObserver","outputs":[],"stateMutability":"nonpayable","type":"function"}]
```

4. Em **Write Functions → rotateObserver**, preencher **observer** com 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 (Reconciler). Em **second** preencher 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 (Witness). A ordem é obrigatória. Não usar atalhos de preenchimento da própria carteira.
5. A mudança revoga o Operator e invalida observações. Somente se o proprietário aprovar, clicar uma vez em **Send tx**. O Playground faz callStatic. Conferir rede, remetente, destino, 0 HYPE, função, parâmetros, nonce e custo atual na carteira. Cancelar em caso de divergência ou impossibilidade de conferência. Para comparar um rascunho com nova consulta usar `node automation/audit/treasury.cjs review-final.json draft.json` conforme o [formato de revisão](MULTICHAIN-1.5.md). A calldata prevista é
```
0x7ac45a130000000000000000000000001f10cc82f0007430d6c9dddfabad0cab54cde383000000000000000000000000ca54803244eb16ad50e5c1dbeeef5bad2ec8f8c4
```
6. Após a assinatura, guardar o hash público. Se a resposta for incerta, consultar a carteira e o explorador antes de qualquer nova tentativa. Executar `node automation/controlled/profile.cjs review-now.json 0xHASH` com o arquivo efetivamente usado e o hash real. O verificador confere transação e nonce, recibo, canonicalidade, finalidade, eventos PositionInvalidated e Mandate e getters no bloco de inclusão e no estado recente. Exigir Guardian preservado, Operator nulo, Reconciler preservado, novo Witness, sequência 1→2, revisão 6→7, epochs 1, mesma pausa e limites, sem primeiro registro ou crédito anterior. Qualquer alteração inesperada exige análise.
7. Manter a automação parada. Uma segunda autorização deve estabelecer o hash final da rotação, a geração, o prazo, os limites de gas e exatamente um attestPosition e um reconcilePosition no mercado fixado. A publicação atual não contém um executor de escrita. O candidato em controlled requer revisão e publicação específica antes de um envio. Não basta alterar flags. Não reautorizar o Operator.

**Referência da consulta.** No bloco 37.504.981, 15:23:33 de Brasília, Treasury com saldo 0,01309589025119 HYPE, nonce latest e pending 10, zero ordens, mercado pausado, Guardian ainda Witness, Operator ativo, limites verificados, posição e margem zero. eth_call retornou 0x sem reversão. Estimativa de 110.194 gas a 100.000.000 wei, custo indicativo 0,0000110194 HYPE. Não reutilizar taxas ou nonce automaticamente. O limite mínimo continua em 10 USDC e margem zero bloqueia aumento de risco.

## Evidência do navegador

A página pública retornou HTTP 200. Comparamos recursos com o checkout [ContractForge d0ef98b](https://github.com/julenosinger/contratforg/tree/d0ef98bef5347b504af653e61d92208ef246d7d0/contractforge-deploy). O teste `CHROME=/caminho/chromium python automation/test/contractforge.py /caminho/contratforg` requer checkout limpo nesse commit, executa os arquivos localmente e intercepta a rede. O provider descartável recebeu exatamente um eth_sendTransaction depois de eth_call e eth_estimateGas. Destino, valor, Treasury e calldata coincidiram. O stub rejeitou a solicitação. Isso não valida uma extensão instalada nem constitui envio público.

## RPC e simulação sem chave de carteira

O caminho público anterior expirou durante a preparação. Uma experiência isolada com duas leituras HyperEVM simultâneas reduziu o tempo das fontes para 9.004 ms, mas terminou com a leitura mais antiga em 16.482 ms. Não adotamos esse aumento de concorrência. No Worker, o agendamento faz primeiro a verificação de contrato e só então adquire Hyperliquid Info e HyperEVM L1Read externo via RPC autenticado. A mesma política de conta, ordenação, saldo, ordens, nonces, bytecode, estado, expiração e simulação continua ativa. Não se reutilizam as leituras de mercado da página de monitoramento. A atividade é apenas diagnóstico horário, sem chamadas pagas disparadas por HTTP, com reserva de CU persistida antes de consultar, sob o teto total de 900.000 CU/dia. A verba de 28.800 CU/dia desta rotina foi retirada dos seis orçamentos de diagnóstico. O contador não inclui outros apps nem WebSockets. A rede sem deployment confirmado não executa o ensaio.

Em 18:10:34 UTC o Worker preparou attestPosition para o Witness vigente no bloco 37.503.419, com snapshot em 264 ms, fontes em 726 ms, total de 1.755 ms, idade máxima 2.192 ms, gas estimado 217.325, 20 respostas HTTP Alchemy e 556 CU estimadas. Info e L1Read 998 bloco 72.865.458 concordaram em posição e margem zero. A sequência permaneceu 1. Não foi produzido hash de transação. É um ensaio independente do coordenador, não uma observação assinada, nem prova da latência dos Workers privados. A segunda assinatura depende de existência da primeira observação no contrato. As tolerâncias continuam em menos de 15 s, adiantamento de até 1,5 s e janela contratual de 300 s.

[Conexão Elysium](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) lista Alchemy e os endpoints públicos. No secundário 99901, o monitor anterior registrava eth_getBlockByNumber limitado no grupo de cabeçalhos. As leituras individuais latest e finalized responderam em 3.831 e 372 ms em uma amostra externa. Passamos a serializar os envelopes do secundário Mainnet sem remover validações ou reduzir o espaçamento. A causa exata da quota no servidor não é observável. Execute `node automation/audit/rpc.cjs --public-only mainnet` para testar o secundário. A conferência histórica por `node automation/audit/corroborate.cjs monitor.json` encontrou MATCH em todas as seis redes no snapshot inicial. Isso não garante disponibilidade contínua.

## Contratos, fontes e hackathon

A conferência do ContractForge incluiu o HTML do link e os 14 scripts diretamente referenciados. Os 15 arquivos coincidiram com o checkout, sem afirmar auditoria de dependências transitivas ou da carteira.

A prova demonstrável hoje combina a custódia e os papéis do V4 na Elysium, observação da Hyperliquid Info, comparação externa com HyperEVM L1Read e simulação na própria Elysium. Não houve nova reconciliação confirmada nem execução de hedge. O [guia de mercado](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) descreve EL1Read. O destino do quickstart retornou a introdução geral, e as rotas Markdown específicas não forneceram uma ABI. O [guia de execução](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descreve ElysiumCoreWriter associado a uma atualização. Não há evidência suficiente de endereço, versão e interface para chamá-los. ArbSys 0x64 identifica a cadeia e a altura, sem atestar posições. O protocolo não interpreta os endereços HyperEVM como precompiles da Elysium.

## Mainnet para revisão

[Tokens oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses.md) na Elysium 99901. WHYPE 0xbA876237B0F021A6c6D852d6c26E107997cC5E81, USDC 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65. A conferência independente de chain ID, bloco, código, decimais e canonicalidade demorou 11.538 ms em Mainnet e 8.778 ms em Testnet no ambiente de desenvolvimento. Blocos e hashes estão em tokenChecks. Cuidado com o restante da latência ao usar o transporte público. Se a preparação ultrapassar a validade, descartar o plano e exigir nova leitura.

1. Designar contas Mainnet exclusivas e aprovar limites. O formato de roles.json está em [1.4](MULTICHAIN-1.4.md). A primeira versão requer Treasury EOA. Conferir que endereços, permissões, nonces, responsáveis e plano de recuperação pertencem à rede correta. Prever isolamento entre bancos, DO, perfis de administração, credenciais e signatários antes de ativar escritas. Nenhum recurso Mainnet de escrita foi criado.
2. `node automation/readiness.cjs mainnet roles.json` calcula o plano sem transmitir. Os cabeçalhos e a estimativa de implantação têm envelopes separados, os demais dados permitem grupos pequenos com ritmo controlado. A verificação agora detecta mudança de nonce durante a estimativa. Conferir os endereços previstos a partir do nonce. Não usar esse plano se a Treasury emitir outra transação.
3. Na máquina de laboratório, iniciar `anvil --chain-id 99901 --port 18677` apenas em loopback, com cadeia vazia. Executar `node automation/test/readiness-local.cjs mainnet roles.json >lab.json`. O ensaio usa tokens locais nos endereços previstos e não representa um deployment real. A conferência de laboratório inclui manifesto, ABIs, recibos, configuração e limites.
4. `node automation/audit/budget.cjs mainnet roles.json lab.json PRECO_WEI` exige preço inteiro em wei como cenário. Conferir a impressão digital das oito ações. Uma mudança de papel, rede, calldata, ordem ou nonce invalida o vínculo com o ensaio. A soma não inclui custos públicos de dados e não autoriza envio. Exigir recotação no ambiente real e revisão manual dos oito passos antes de qualquer implantação.
5. A sequência verificada em Anvil foi BalancaAMM (3.781.162 gas), HedgeMandate (3.798.736), setGuardians (106.841), setLimits (48.875), setRisk (83.309), bindMandate (63.066), rotateObserver (118.172), configure (59.680). Total consumido 8.059.841 e estimativa 8.060.639. Os endereços, as chaves descartáveis e os limites de exemplo não definem a implantação real.
6. Em eventual implantação aprovada conferir cada recibo, endereço, evento e bloco canônico, realizar verificação pública das fontes e usar `node automation/readiness.cjs mainnet roles.json deployment-manifest.json` sobre o manifesto real. Se interrompido, reconciliar cada hash e nonce antes de continuar. Conservar pausa e Operator revogado. Um rollback de software não desfaz transações.

## Regressão e publicação

- Node 24 com dependências de vault e fixtures V4 da baseline. `node --test *.test.cjs vault/replay.test.cjs automation/test/*.test.cjs` passou de 432 para 441, zero falhas e zero ignorados. As dez suítes *.browser.py passaram. O teste de handoff do ContractForge foi adicional.
- `python automation/test/visual.py ../screens16 ../baseline14` resultou em 128 imagens e geometrias idênticas com captura congelada, temas e quatro resoluções contra a referência visual c93fac8. Nenhum arquivo de UI foi alterado.
- Workerd isolado validou políticas privadas, agenda duplicada, emergency stop, D1 e DO antes e depois da rotação local. O laboratório Anvil descartável executou um par com reinício, resposta perdida e recibo atrasado nas duas configurações. Sequência 2→3 em 141 e 140 segundos de cadeia simulada. Os hashes sob localOnly são exclusivos do laboratório.
- Somente balanca-automation-testnet foi atualizado no Cloudflare. Versão intermediária 59c9836f-e99d-4597-86a1-00d1121a4fc9, módulo remoto conferido com o artefato reconstruído, SHA-256 e7d0023d4acff411d5d9bb657d95c03808fd07d6085581f81358fd8400c82aa5. Bindings herdados, dois Secrets Alchemy confirmados por nome, cron */5, D1 stopped=1, emergency_stop=0, generation=1, escrita desativada. Sem migração nem modificação de signatários.
- Rollback pelo histórico de versões do coordenador após confirmar a versão ativa. Restaurar a27f48c6-a0b5-431f-98f8-8017d946cb23, conferir bindings, cron, ausência de tráfego de escrita e stopped=1. Não apagar D1 nem DO. No Git, reverter os commits de implementação em ordem inversa na branch com git revert. Não alterar main.

### Evidências complementares

O utilitário de preparação de deployment e os testes adicionais de nonce estão no commit 56adad65bdccdf079a5fe82a1b4d31fc4d03001e. Os testes de contrato foram locais, com chaves descartáveis. A própria integração de navegador do ContractForge usa uma rejeição programada e nenhum provedor externo. O campo blocked nulo da simulação só significa que a pré-validação daquela chamada passou. A margem livre insuficiente continua impedindo liberar novas operações de risco.

Consultas reais de ArbSys por `node automation/audit/arbsys.cjs` confirmaram arbBlockNumber, arbChainID e arbOSVersion em 37.504.236 (99801) e 28.966.204 (99901), versão 116 em ambas. A comparação de cabeçalhos históricos não confere finalidade ao bloco mais recente. Usar apenas a âncora finalizada para alegações de finalidade.

| Rede | Chain ID | Diagnóstico Alchemy em ms | Bloco observado na admissão | Verificação posterior pelo RPC público |
|---|---:|---:|---:|---|
| Elysium Testnet | 99801 | 2617 | 37503408 | MATCH |
| Elysium Mainnet | 99901 | 827 | 28964044 | MATCH |
| HyperEVM Testnet | 998 | 348 | 72865461 | MATCH |
| HyperEVM Mainnet | 999 | 845 | 54512747 | MATCH |
| Arc Testnet | 5042002 | 844 | 78537429 | MATCH |
| Arc Mainnet | 5042 | 949 | 37566945 | MATCH |

Cada amostra possui seu horário próprio em coordinator.rows[].admission.at. As latências são tempos de uma rotina, e não percentis de disponibilidade. A versão publicada é de validação e o mesmo diagnóstico no perfil pós-rotação requer conferir o recibo e selecionar explicitamente a compilação posterior. A configuração do Worker não altera o papel gravado em contrato.

## Conferência da publicação final

O cron de 18:20 UTC chegou cerca de 100 ms antes do prazo de recuperação do secundário Mainnet. O Worker respeitou o prazo, perdendo a oportunidade até o cron seguinte. Para um registro concluído em intervalo anterior com até um segundo restante, a rotina agora aguarda o restante e lê o estado novamente. Um prazo prorrogado ou uma reserva concorrente continuam bloqueando a chamada. Nenhuma tolerância de dados foi modificada.

A versão final de validação 4d1ad3cd-8ec5-4df2-878b-30f2eb82072d recebeu 100% do tráfego do coordenador. O módulo publicado coincidiu com o build local de 176.196 caracteres, SHA-256 48a7ee4021cdb29f3d414c3d2267ca324a1eb648db5d81bfffa3a20430792ffd. Após a publicação, a API confirmou os dois nomes de Secrets, o agendamento de cinco minutos e a consulta D1 retornou stopped=1, emergency_stop=0 e generation=1.

Às 18:25 UTC, a rotina da Elysium Testnet completou 108/108 consultas primárias e 52/52 secundárias, com leitura de estado em 259 e 4.113 ms respectivamente. HyperEVM Testnet e as duas Arc não reportaram erro. As seis admissões autenticadas mais recentes passaram. A verificação simultânea da Elysium Mainnet permaneceu incompleta. O primário completou 3/3, o secundário completou 2/3 e limitou eth_getBlockByNumber. A serialização permitiu avançar, mas não resolveu a quota. A rotina HyperEVM Mainnet também registrou RPC_THROTTLED. Tratar ambas como degradadas até nova comparação satisfatória. Conservar o recuo automático e avaliar com o provedor a quota para cabeçalhos por origem antes de reduzir intervalos. Não liberar operações por concordância histórica.

A captura de 18:25:51 UTC registrou 116.998 CU de HTTP estimadas com reservas do dia UTC, sendo 97.908 de Testnet e 19.090 de Mainnet. O consumo global da conta permanece desconhecido. A ficha da Treasury foi renovada às 15:23 de Brasília, sem mudança de identidade, parâmetros ou nonce.
