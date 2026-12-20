# Balança · Continuidade da Fase 1.1 em 20/12/2026

**Preparação parcialmente aprovada. Rotação bloqueada. Ciclo automático público bloqueado.** A intervenção foi feita na branch feature/autonomous-protocol-engine. O ponto inicial remoto era ec8c0d9d1dda2200eb416cd55e3f04b303368267, descendente do candidato 18d636991366bdc5ca62728ad2e593d343752f75 e da revalidação cb593164e6d74e1178d15ea70395545c683e5e46. A referência visual continua c93fac8f428b2539e6a7e2fc7c410a5156b3c2be.

Conferimos os três PDFs da fase, os relatórios no repositório, a captura do manifesto original (SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d), as versões remotas, as configurações e os registros de controle e monitoramento. As evidências anteriores são históricas. Os resultados desta rodada estão abaixo.

## O que mudou na preparação

A simulação validava identidade, pausa, limpeza de pendências e parte dos limites. A sequência e a revisão exatas eram exigidas no perfil posterior. A comparação de limites deixava de fora os getters de inventário da AMM. Uma alteração de configuração podia portanto ser descoberta só após a decisão administrativa.

Agora automation/rotation.cjs lê mais oito getters no mesmo grupo de leituras e bloco. Exige antes da revisão sequência 1, revisão 6 e epochs 1. Os perfis compartilham os limites esperados. A prova exige também que remetente, destino, valor, calldata e argumentos da ficha local coincidam com a intenção reconstruída. Continua necessária a conferência independente do conteúdo real na extensão. Nenhum arquivo JSON autoriza assinatura. Descartar fichas antigas incompletas e simular novamente antes de uma eventual decisão.

| Limite fixado para esta operação | Valor |
|---|---|
| Alvo, mínimo, máximo de inventário | 1, 0, 2 WHYPE |
| Swap, exposição bruta, desvio máximo | 0,1, 2, 1 WHYPE |
| Volume diário permitido e usado | 10 e 0 WHYPE |
| Ordem, posição e residual máximos | 0,5, 2, 0,2 HYPE |
| Limite diário do mandato e uso | 10 e 0 HYPE |
| Margem mínima, janela | 10 USDC, 300 s |

A conferência pós-rotação exige a transação, recibo, eventos PositionInvalidated e Mandate, cadeia canônica, finalidade, getters no bloco e atuais. Exige novo Witness, Guardian e Reconciler preservados, Operator nulo, sequência 2, revisão 7, epochs 1, sem crédito nem primeira observação. O perfil não aprende novos valores da rede. Ver [ficha e protocolo manual](WITNESS-ROTATION.md).

## Cloudflare e custódia

Os cinco hashes SHA-256 de código dos Workers coincidiram com os artefatos locais. Cada versão recebia 100% do tráfego do serviço. Isso mede código do Worker. A comparação de telas é separada.

| Worker | Versão | SHA-256 |
|---|---|---|
| balanca-wallet-review-preview | f3ee2f09-de46-4238-8456-5212f89ce3d0 | 9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20 |
| balanca-automation-preview | 38072f87-2c3d-41c9-b99e-c04ffc7ce3fc | 9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20 |
| balanca-automation-testnet | de6698a7-5848-4466-aca5-372cbe5086b8 | 2b9856d74748afa776d06e25d2bfdd6f37bceb6d9d0b8e55f673dc7d5bda9c75 |
| balanca-witness-testnet | 3f003f31-c530-4c23-997a-69648959060b | 7f863fa3678f1116005d26be3d470d05bf7918b664384685d5157b4ec5a954e0 |
| balanca-reconciler-testnet | 7cf0a1cf-7271-4760-ac44-4eb798838629 | ecda3b50960e36778253a8f8f8d1055402e0e9dcf3ed6f8d2c3fe5cc88864932 |

O preview de automação usa o D1 38cdca82-1a76-4851-b4e3-6a9a2ad12b26. O coordenador usa fd685b1c-7eec-401b-a9c5-079cd9f17a4e, MarketCycle com SQLite, cron de cinco minutos e bindings WITNESS e RECONCILER. Controles lidos no D1 com stopped=1, emergency_stop=0, geração 1. Não houve escrita de manutenção.

Nos três módulos, AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false, MAX_DAILY_WRITES=0, CHAIN_ID=99801, GAS_CEILING=500000. Nenhum Secret no coordenador. Cada política privada tem apenas o respectivo binding secret_text, WITNESS_PRIVATE_KEY ou RECONCILER_PRIVATE_KEY. A identidade criptográfica é evidência da rodada anterior. Não foi reatestada nesta leitura de metadados.

Nos dois signatários, workers.dev e preview desabilitados, sem cron, domínio personalizado ou alias público identificado no inventário consultado. O único consumidor identificado via Service Binding foi o coordenador. Nas três configurações, nenhum consumidor de tail, traces, invocation logs e Logpush do script desativados. Logs de aplicação habilitados. Workers Observability respondeu nesta rodada. Entre 18:19:21 e 20:19:21 UTC, a busca retornou 53 eventos do coordenador e zero de cada signatário. Nenhum padrão de segredo detectado na amostra. Não há garantia sobre eventos omitidos, retenção ou exportação externa.

**Pendências administrativas.** HTTP 403 nas rotas de oito zonas, membros, funções, grupos, tokens de conta, trilha de auditoria e jobs Logpush da conta. Dashboard sem sessão autenticada. Permanecem incertos os curingas, acesso comum aos dois serviços, tokens de CI/CD, privilégios herdados e destinos globais. Seguir uma única [lista de conferência no painel](AUTOMATION-CLOUDFLARE-AUDIT.md#como-conferir-sem-fornecer-credenciais), incluindo a janela atual. Registrar somente resultado, período e escopos. Não conceder permissões de escrita.

## Limites do candidato

O contrato permite ao Witness também invalidar posição, atestar margem e endossar execução. A política do serviço limita o Witness a attestPosition e o Reconciler a reconcilePosition. A limitação externa depende do controle de quem pode substituir código. Por isso a auditoria administrativa continua necessária.

O candidato separado em automation/controlled não integra os Workers publicados. approval e APPROVED_TESTNET_DIGEST permanecem nulos. O candidato vincula autorização, mercado, contrato, rede, conta, rotação, época, sequência, revisão, prazo e orçamento por papel. A reserva persiste antes da assinatura. O hash é guardado antes do envio. Em caso de dúvida, recuperar por leitura sem repetir. Ao concluir, COMPLETE impede outra passagem da mesma sessão. Não há autorização de recorrência. O modo de auditoria exige mercado pausado, Operator nulo, posição e margem zero, déficit e risco mantidos. Não concede crédito de negociação. Uma sessão pública futura precisa de revisão própria, autorização distinta, coordenação persistente dos serviços e verificação de desligamento. Alterar flags não habilita o candidato atual.

## RPC e evidência pública

O [guia de conexão da Elysium](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) informa o RPC público compartilhado testnet-rpc.elysium.kinetiq.xyz e o provedor Alchemy com credencial própria. Não havia acesso configurado ao segundo para aferir rede, blocos ou disponibilidade. Não foi incorporado fallback. HyperEVM 998 continua como fonte externa. Mantidos validade externa inferior a 15 s, adiantamento máximo de 1,5 s, janela contratual de 300 s e proteções de transporte.

O manifesto foi revalidado no preview isolado no bloco 37.326.834. A leitura direta e agrupada coincidiu em 0x23990b4. O runtime local com RPC público simulou attestPosition com o Witness então vigente em 0x2399137. Não havia first para simular reconcilePosition publicamente. Os recibos manuais [Witness](https://testnet.elysium.kinetiq.xyz/tx/0x5a30a243e363c62738e114ca6909fcaf4b5e605df6113457302a395230fb1ecc) e [Reconciler](https://testnet.elysium.kinetiq.xyz/tx/0x63b38bf895b7289a65f1610da2b91fe4408b0600b9c49c506c391190361909fa) estavam finalizados nos blocos 37.272.613 e 37.272.927. O crédito da sequência 1 expirou às 13:29:47 UTC.

### Janela fixa do D1

Do primeiro ciclo concluído após 19:56:51 UTC até 20:39:26 UTC, 17 ciclos distintos. Quatro simulações de attestPosition (23,5%), 10 RPC_THROTTLED, três STALE_OBSERVATION, zero envios registrados. Mediana das simulações bem-sucedidas de 23,7905 s. As três primeiras recuperações levaram aproximadamente 81 a 86 s após o erro. Entre o primeiro erro da sequência das 20:10:20 e a recuperação das 20:27:37 passaram 17 min 17 s. O breaker voltou a OPEN no recorte. A classificação agregada não distingue HTTP 429 de cada código JSON-RPC. A série não estabelece uma taxa futura. Revalidar a estabilidade antes de considerar uma sessão. Não usar o prazo contratual como substituto da validade da fonte.

| UTC em 20/12 | Slot D1 | Resultado | Duração em ms | Envios |
|---|---|---|---|---|
| 19:59:05.758 | 59926557 | RPC_THROTTLED | 15432 | 0 |
| 20:00:30.558 | 59926560 | attestPosition SIMULATED | 24799 | 0 |
| 20:02:45.890 | 59926565 | RPC_THROTTLED | 15283 | 0 |
| 20:04:07.323 | 59926567 | attestPosition SIMULATED | 21431 | 0 |
| 20:06:37.768 | 59926572 | RPC_THROTTLED | 30444 | 0 |
| 20:08:03.640 | 59926575 | attestPosition SIMULATED | 25871 | 0 |
| 20:10:20.719 | 59926580 | RPC_THROTTLED | 17027 | 0 |
| 20:11:27.878 | 59926582 | RPC_THROTTLED | 7158 | 0 |
| 20:13:34.634 | 59926586 | RPC_THROTTLED | 6710 | 0 |
| 20:17:44.869 | 59926595 | RPC_THROTTLED | 10234 | 0 |
| 20:26:14.865 | 59926611 | STALE_OBSERVATION | 29995 | 0 |
| 20:27:37.650 | 59926614 | attestPosition SIMULATED | 22782 | 0 |
| 20:30:00.880 | 59926619 | RPC_THROTTLED | 23178 | 0 |
| 20:31:28.229 | 59926622 | STALE_OBSERVATION | 27348 | 0 |
| 20:32:40.896 | 59926624 | RPC_THROTTLED | 12666 | 0 |
| 20:35:01.708 | 59926629 | RPC_THROTTLED | 20768 | 0 |
| 20:39:26.374 | 59926638 | STALE_OBSERVATION | 24621 | 0 |

## Regressão desta rodada

Versão do código revisado 225748129b02f962f4ca3cc6b802d5294ed0bf6e. Node 24.24.0. Nenhum teste anterior foi alterado.

| Escopo | Resultado |
|---|---|
| Node antes e depois | 254 + 112 = 366 antes. 254 + 116 = 370 depois. Sem falhas ou skips. |
| Novos testes | Deriva de campos antes e depois, transição exata e adulteração da intenção na ficha. |
| Dez suítes Python de navegador | Dez aprovadas nesta rodada na base recuperada. Frontend intacto. |
| Comparações de imagem e geometria | 128 de 128 sem diferença contra c93fac8. 1920×1080, 1440×900, 768×1024, 390×844. Dark, Light e System. |
| Centro isolado | Quatro tamanhos nos três temas. Na captura pública em Chromium houve exceção local de certificado do ambiente de testes. |
| D1 local e workerd | Journal e indexação passaram. Nos dois perfis passaram agendamento, duplicação, políticas privadas e parada. Os dois builds após a mudança foram idênticos aos builds anteriores. |
| Anvil manual | Trading, reconciliação com duas identidades, posições e 32 invariantes da AMM passaram. A primeira invocação extra de vault/local.cjs usou a rede local errada (31337), rejeitada corretamente. Passou com 99801. |
| Anvil em tempo real na base | A primeira execução parou na verificação de relógio em automatic.cjs linha 55. Causa precisa não isolada. Nova execução intacta passou com cinco pares, dez recibos, 1.064 s de relógio e 1.064 s locais. |
| Anvil acelerado antes e depois | Seis pares, retomada SQLite, bloqueio de duplicação, perda após assinatura, expiração e emergency stop passaram. |
| Auditoria de saldo zero | 160 s locais com leituras atrasadas, sem renovação. Mercado pausado, sem Operator e sem aumento de risco. |
| Candidato de ciclo único repetido | 141 s de blockchain local, sequência 2 → 3, uma submissão por papel, quatro alarmes duplicados, reinício, perda de resposta e estado COMPLETE. |

Dados externos sintéticos no Anvil, contas descartáveis, sem extensão ou chave do proprietário. Os hashes seguintes pertencem somente à última cadeia local descartável do candidato.

Witness `0x3dd7a09adf9718e2860887d5c2c3f9d8248f67042ba6b780bcb7b87971d2457a` e Reconciler `0x8ebfebac98bbb6279266d249d694ab5bcdf87fcb77d388792f09b94968b5ae6e`.

Para reproduzir, usar os pré-requisitos de [configuração](AUTOMATION-SETUP.md), [testes](AUTOMATION-TEST-REPORT.md) e [preservação visual](UI-PRESERVATION-REPORT.md). Iniciar uma cadeia Anvil local nova em 127.0.0.1 porta 18676 com chain ID 99801 e contas aleatórias descartáveis para **cada** execução de automatic.cjs. Manter o relógio real para --realtime.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node worker/local-check.cjs
node automation/test/automatic.cjs --once
node automation/test/automatic.cjs --zero-audit
node automation/test/automatic.cjs fast
node automation/test/automatic.cjs --realtime
```

## Retorno e ponto de parada

Nenhum deploy ou migração feito. Para reproduzir a versão anterior sem mexer na branch, usar outro worktree em ec8c0d9. Para retirar o ajuste, revisar um revert de 2257481 em branch separada, sem sobrescrever histórico. Não utilizar o revisor anterior para contornar os novos bloqueios. Em incidente operacional seguir [rollback](AUTOMATION-ROLLBACK.md). Reverter Git não desfaz uma transação. Uma rotação futura requer revisão própria. Não restaurar o Operator nem reenviar uma transação incerta.
