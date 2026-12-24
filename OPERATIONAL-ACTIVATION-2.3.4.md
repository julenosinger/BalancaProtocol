# Balança Protocol · Operação V5 nas duas redes · 2.3.4

Em 24 de dezembro de 2026, a V5 estava implantada, pausada, sem reservas contabilizadas e com Operator revogado nas duas redes. **Leitura e monitoramento da Mainnet publicados. Ativação financeira pendente.** Nenhuma operação financeira foi assinada ou transmitida pela equipe nesta entrega.

| Rede | Aplicativo | Operação pública |
|---|---|---|
| Mainnet 99901 | [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) · [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading) | [Monitor](https://balanca-automation-preview.julenosinger.workers.dev/operations?network=mainnet) · [Papéis](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot?network=mainnet) · [Ciclo agendado](https://balanca-automation-preview.julenosinger.workers.dev/api/activation?network=mainnet) |
| Testnet 99801 | [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) · [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/liquidity) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/trading) | [Monitor](https://balanca-automation-preview.julenosinger.workers.dev/operations?network=testnet) · [Papéis](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot?network=testnet) · [V4 separada](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/liquidity) |

O [registro verificável](automation/evidence/phase234.json) contém os 16 recibos por rede e nonce, eventos, hashes de bloco, taxas, leituras brutas, saldos, chamadas, simulações, controles, versões dos serviços e resultados do navegador. Os valores são amostras históricas. Cada revisão da carteira precisa de dados novos.

## Entrega e verificação

- [Base V32](https://github.com/julenosinger/BalancaProtocol/commit/8f24ea3ff83de2c484b11601974ef23f0b2fd58b) · [Código publicado](https://github.com/julenosinger/BalancaProtocol/commit/c7838c02731e2d461c88a666c27f74c5b7a480b2) · [Alterações de código](https://github.com/julenosinger/BalancaProtocol/compare/8f24ea3ff83de2c484b11601974ef23f0b2fd58b...c7838c02731e2d461c88a666c27f74c5b7a480b2) · [GitHub Actions](https://github.com/julenosinger/BalancaProtocol/actions/runs/51597948881).
- Preview 36 do Worker existente, versão `08f6f803-19ab-4183-be63-ae25d38a5344`, implantação `d694d6d2-9254-4bde-b793-c6bfdbfd2a19`. O SHA-256 do módulo ativo confere com o build local `308d8b4a68742330c791652643794a8d22d953af32b3980e5300fd5578941ce8`. A distribuição consultada atribuía 100% à versão 36. Os seis arquivos públicos em `assetsSha256` foram baixados e comparados com o build.
- A aplicação passou a reconhecer os contratos sem arquivo de identidades, diário local de implantação ou carteira. A Mainnet usa a V5 publicada por padrão. Na Testnet, o parâmetro de versão mantém a V4 separada. Histórico e recuperação continuam disponíveis. Não repita as etapas da cerimônia.
- A consulta pública valida rede, código do AMM, Mandate, Proofs, proxies e implementações de tokens, autorizações, vínculo, lançamento finalizado e bloco canônico. A tela separa Treasury, carteira conectada, reservas contabilizadas, quantidades comprometidas e conta dedicada. Um RPC de preços indisponível não remove as reservas verificadas. A leitura de contingência de preços descarta contas e estados de outras versões.
- O Preview consulta as reservas da Mainnet por PublicNode com alternativa Kinetiq em falha transitória. O bloco inteiro é lido novamente na troca. A carteira usa verificação própria. O serviço histórico já existente ainda pode fornecer dados opcionais autenticados por rede. A operação da V5 Mainnet foi revisada com os destinos Testnet bloqueados no navegador.
- A versão 36 agrupa 12 leituras conhecidas de reservas e contas no mesmo bloco. Confere código do Multicall3, rede, tempo e codificação. Um saldo auxiliar indisponível fica desconhecido. Ausência de uma reserva impede validar o conjunto. Simulações, autorizações, chamadas com remetente e consultas da carteira permanecem diretas.
- Foram corrigidos o erro de atualização da Activity, a migração da API dos explorers e o compartilhamento indevido de promessas de I/O entre requisições de Workers. O redirecionamento 308 só permite a origem verificada da mesma rede e o mesmo recibo. Divergências de preço efetivo preservam a reconciliação V32 e as exceções financeiras originais.

## Estado dos contratos

| Item | Mainnet | Testnet |
|---|---|---|
| AMM | `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` | `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC` |
| Mandate | `0xaD83788CcAE7A419D91CF4D3b76073641f0E571E` | `0x495345867327EDC68116497b1e2fF46C788364B0` |
| Proofs | `0x80f295C45c05010b5AB7756827F47CFFd01e8743` | `0x24CDa32933878143D7D9cE55C4084E724fe27889` |
| WHYPE · 18 decimais | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` | `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234` |
| USDC · 6 decimais | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| Oitava operação original | [configure](https://elysium.kinetiq.xyz/tx/0xd2f78eed67f4638f98fb74536937c997e63e3e4e5e6fdde1d5c5803623b6f848) | [configure](https://testnet.elysium.kinetiq.xyz/tx/0xf75f6ccf9bf3ca3f00f8f905799b5e037b19fdd7d77af65eedd17fb8c3f352f6) |
| Recibos conferidos em bloco finalizado | 8 de 8 · 30.586.273 | 8 de 8 · 38.018.790 |
| Total já gasto na implantação | 0,006249617065598207 HYPE | 0,00125299308 HYPE |
| Bloco das simulações independentes | 30.623.237 | 38.028.282 |
| Revisão · época · sequência | 5 · 1 · 1 | 5 · 1 · 1 |
| Reservas V5 e disponibilidades | 0 WHYPE e 0 USDC | 0 WHYPE e 0 USDC |
| Treasury · HYPE / WHYPE / USDC | 0,223750382934401793 / 0 / 0 | 0,01695640019404 / 0,001 / 15 |
| Alvo de estoque · tamanho máximo por swap | 0,04 · 0,005 WHYPE | 0,004 · 0,0005 WHYPE |
| Posição · margem livre · piso de margem | 0 HYPE · 0 USD · 10 USDC | 0 HYPE · 0 USD · 10 USDC |

As duas autorizações ERC-20 da Treasury para cada AMM estavam em zero. A V4 Testnet em `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8` mantinha 0,004 WHYPE e 5 USDC no bloco 38.025.811, com saldos físicos iguais à contabilidade. Nenhum capital foi migrado.

Os arquivos [Mainnet](automation/v5/mainnet-history234.json) e [Testnet](automation/v5/testnet-history233.json) mantêm o histórico. As verificações conferiram os planos, transações assinadas, recibos canônicos, eventos e finalização. Os hashes de runtime por ambiente estão em `checks.<rede>.contractReads.expectedRuntime`. As exceções de gas permanecem registradas, inclusive o teto assinado de 0,715 gwei na operação 8 Mainnet frente a 0,6 gwei no plano, com custo efetivo de 0,00003451595125 HYPE. A entrega não concede novos limites.

## Controle de acesso e prova de execução

O [painel privado de configuração do coordenador](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-automation-mainnet/production/settings) corresponde ao mesmo serviço de monitoramento. O caminho do Dashboard identifica o ambiente padrão do Worker dedicado. O aplicativo de produção não foi alterado.

| Worker Mainnet | Versão | Secret exclusivo | Endereço autorizado |
|---|---|---|---|
| [balanca-witness-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-witness-mainnet/production/settings) | 4 | `WITNESS_PRIVATE_KEY` | `0xB3aBA356DeB5a73f922D30acCe4935a7667A0cb4` |
| [balanca-reconciler-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reconciler-mainnet/production/settings) | 4 | `RECONCILER_PRIVATE_KEY` | `0x4527c601cf8972dD984021962596c7C181Cf4657` |
| [balanca-reporter-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reporter-mainnet/production/settings) | 4 | `REPORTER_PRIVATE_KEY` | `0x78B494BB088aEAF70CD1E6D29991E204C17f70a5` |
| [balanca-verifier-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-verifier-mainnet/production/settings) | 4 | `VERIFIER_PRIVATE_KEY` | `0x3d0b424aa6F0F0770Bc3549984E6900B5C3c625e` |
| [balanca-oracle-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-oracle-mainnet/production/settings) | 3 | Nenhuma chave de assinatura | Leitura de Reporter e Verifier |
| [balanca-automation-mainnet](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-automation-mainnet/production/settings) | 3 | Nenhuma chave de assinatura | Oracle, Witness, Reconciler, D1 e Durable Object |

Nos seis serviços privados, os subdomínios workers.dev e as URLs de prévia de versões estão desativados. O Preview liga os quatro métodos de leitura `V5Read` por Service Bindings. O código publicado não contém capacidade de assinar nem transmitir. A verificação em execução real encontrou os quatro papéis corretos, com as quatro identidades locais em `NOT_CONFIGURED`. Na Testnet, as quatro chaves corresponderam aos endereços, mas as consultas ao contrato pelos serviços originais sofreram indisponibilidade intermitente. Esses serviços foram preservados. Os estados privados não são uma garantia de independência administrativa entre Workers da mesma conta.

O D1 Mainnet `d3b43a7b-d7a9-4223-a679-7bfa7a91c716` continuou separado do D1 do Preview. O Cron `1-59/5 * * * *` e o alarme do Durable Object `CYCLES` mantêm a coleta sem navegador. Consulte `cloudflare.cycles` para a série de blocos e controles. A leitura permaneceu habilitada com `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false`, `MAX_DAILY_WRITES=0`, `stopped=1` e `emergency_stop=0`. Os limites são os do escopo autorizado nesta entrega. O ambiente de assinatura exige outra publicação autorizada com escopo, validade, nonce e limites por operação.

### Evidências de mercado

- O ArbSys nativo em `0x0000000000000000000000000000000000000064` confirmou identificador, altura, versão 116 e hash do bloco anterior nas duas redes. A validação ancora as leituras. Não se comprovou uma implementação nativa específica de EL1Read ou ElysiumCoreWriter nesta entrega.
- Hyperliquid Info e HyperEVM L1Read usam canais distintos para o mesmo mercado HyperCore. Na Mainnet o índice HYPE 159 apresentou mark 69,302 e oracle 69,3295, diferença aproximada de 0,0397%. Na Testnet, índice 135, ambos os caminhos mostraram 68,33 e 105,67, diferença de 35,34%. O spread Testnet também foi elevado. Não se atribui uma causa interna ao provedor sem dados adicionais. CoinGecko é apenas referência auxiliar opcional, indisponível na amostra do Preview.
- A posição executada, a margem livre e o número de ordens abertas estavam zerados. A exposição real estava zerada. O desvio do inventário frente à meta é negativo e não constitui um short. A proposta de hedge permanece sem execução. Nenhuma ordem pendente foi contabilizada como posição.
- As cotações armazenadas de ambos os sentidos retornaram `Error("stale")`. O fluxo V5 pode renovar dados e liquidar na mesma operação com provas válidas. As quatro chamadas públicas de cotação atômica de 0,000001 WHYPE retornaram HTTP 409 `NO_AUTHORIZED_QUORUM`. Sem as assinaturas e com o mercado pausado, não existe uma cotação executável. O limite de margem bloqueia aumento de risco. O contrato avalia separadamente uma redução estrita de risco.

## Monitoramento e disponibilidade

O D1 registrou duas falhas `RPC_THROTTLED` às 09h55 e 10h00 de Brasília. Entre 10h05 e 10h50 registrou dez leituras consecutivas do contrato em blocos distintos, em 4,258 a 4,837 segundos por ciclo. O primeiro desses ciclos verificou um dos quatro papéis. Os nove seguintes verificaram todos os papéis. Em todos eles, `maySign=false` e `writes=0`. A coleta ocorre no servidor com a página fechada. As autorizações on-chain e a presença de chaves no serviço são controles distintos.

O RPC da Testnet continua sujeito a limites compartilhados. Em uma amostra da versão 35, uma das quatro consultas retornou HTTP 200. Após o agrupamento da versão 36, a primeira consulta retornou 503 e as quatro seguintes responderam 200, com blocos distintos, em 11,7 a 15,7 segundos de ponta a ponta. Essas janelas curtas não demonstram disponibilidade contínua. O painel de Testnet respondeu HTTP 200 mesmo quando faltava o bloco. A validação direta no navegador e o inventário de papéis privados têm caminhos separados. Há recuperação por atualização automática da página, sem autorização baseada no último dado antigo.

| Restrição observada | Classe | Efeito e recuperação |
|---|---|---|
| Pausa da V5 | Contratual | `deposit`, `withdraw`, `swapAtomic`, `reconcileAtomic` e uma segunda pausa reverteram com `EnforcedPause`. Apenas a Treasury pode retomar. |
| Saldo insuficiente de WHYPE na Treasury Mainnet | Patrimônio | Unwrap de 0,000001 WHYPE reverteu por saldo. O Wrap foi simulado com sucesso. |
| Falta de provas, Operator revogado, automação desligada | Permissões | Manter limites de escrita em zero. Para a operação real, autorizar escopo e duração e validar serviço e domínio antes de assinar. |
| Falha de RPC, candles atrasados, cotação antiga | Dados externos | Exibir a lacuna, renovar a leitura da mesma rede e exigir nova simulação para operações dependentes. |
| Exigência de diário local de implantação, V5 ausente na Mainnet e dependência geral da cotação para acessar reservas | Aplicação | Corrigidas com registro por rede, validação pública, caminhos separados e revisão por operação. |

## Procedimento do proprietário

1. Em **Liquidity** confira a rede, a versão V5, o AMM e a revisão. A consulta pública é livre. Para revisão administrativa na Mainnet conecte somente a Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822`. Na Testnet use `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`. A carteira dedicada da Mainnet é `0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF`, separada do patrimônio da Treasury.
2. Para validar credenciais, abra **somente** o link do Worker correspondente na tabela. Em **Settings → Variables and Secrets → Add**, use o tipo **Secret** e o nome exato. Verifique o serviço e a conta antes de salvar. Nunca compartilhe os valores pelo chat, Git, armazenamento do navegador ou variáveis públicas. Não substitua entradas existentes. Não configure Treasury, Guardian, Recovery Admin, conta dedicada ou Operator nesses Workers. Valide no diagnóstico Mainnet `identity=MATCH`, `authorizedOnChain=true`, contrato e cadeia corretos, `maySign=false` e `writes=0`. Uma falha de fonte não requer troca de chave. Não é preciso financiar as quatro carteiras só para observações off-chain.
3. Para revisar a **abertura**, selecione **Market management → Resume Market**. Confirme `resume()`, seletor `0x046f7da2`, AMM da rede, valor 0 HYPE, sem aprovações ou chamadas adicionais. A revisão do Preview 36 no bloco 30.626.170 da Mainnet passou por `eth_call` com revisão 5, nonce 8, estimativa 51.768 gas, solicitação 59.534, preço máximo 0,56271875 gwei, custo estimado 0,0000258943536 HYPE e máximo 0,0000335008980625 HYPE. O teste parou em **Confirm in wallet** usando um adaptador de leitura, sem extensão pessoal nem envio. Na Testnet, a simulação separada estimou 51.788 gas e 0,00000517931788 HYPE. Recalcule no momento da decisão. Rejeite divergências de destino, valor, nonce, calldata ou tetos da carteira. A abertura permite depósitos, saques e reservas comprometidas. Não habilita o Operator, o hedge ou o desligamento do Emergency Stop. Somente confirme mediante decisão financeira própria.
4. Aguarde recibo canônico e finalidade antes de depender de qualquer mudança. Em resposta perdida, consulte **Activity**, o explorer da rede, a operação pendente e o nonce. Recupere o hash existente. Não envie uma segunda transação para corrigir um estado incerto.
5. Para **liquidez inicial**, defina separadamente os valores que deseja comprometer. A Treasury Mainnet precisa de WHYPE ou USDC do contrato correto. O teste de Wrap de 0,000001 HYPE no WHYPE Mainnet estimou 0,0000292421922 HYPE de gas, além do valor embrulhado. É uma sonda técnica, sem recomendação de montante. Preserve saldo nativo para as operações seguintes. A Treasury deve deter o USDC correto para adicionar USDC. Use **Add Liquidity**, selecione o ativo e revise quantidade, saldo e exposição. Se necessário, aprove exatamente a quantidade para o AMM V5. Os testes de aprovação de 0,000001 WHYPE e 0,001 USDC estimaram respectivamente 0,0000271103398 e 0,0000285849294 HYPE. São chamadas independentes. Após a aprovação, confira o depósito e a estimativa renovada. Não há estimativa de depósito executável durante a pausa. Dual Asset continua exigindo operações separadas. Após a finalidade confira o evento de capital, o saldo e a reserva disponível. Em **Remove Liquidity**, só retire o valor livre respeitando o piso contratual.
6. Para **negociação**, será necessária uma autorização financeira específica para ligar o conjunto de signatários e o agregador. As credenciais sozinhas não ativam assinaturas. Será preciso publicar os módulos operacionais auditados com o binding de quórum, validar as assinaturas por rede e verificar o escopo e os limites antes de uma prova real. O endpoint público recusa a operação sem quórum. A reconciliação usa Witness e Reconciler. O swap exige também Reporter e Verifier. Validar dados de preço em 30 s e posição em 300 s sem renovar timestamps. A margem livre de 0 é inferior ao piso de 10 USDC. Respeite o bloqueio de aumento de risco. A concessão ao Operator e o envio de ordens são decisões financeiras independentes.
7. Em **Trading** ou **Overview**, escolha o sentido e a quantidade. Só trate como executável um pacote novo com limite de entrada, saída mínima, book, prazo e assinaturas verificados. Antes de confirmar, revise allowance, exposição, saldo, gas e simulação da carteira. Após a finalidade, confira `AtomicTrade`, a sequência e a contabilidade. Uma cotação indicativa e um recibo de aprovação nunca comprovam um swap.

### Revisões adicionais no Preview 36

O navegador consultou a rede pública com um adaptador que recusa métodos de assinatura e envio. Com a Mainnet pausada, **Add Liquidity → WHYPE → Wrap HYPE or unwrap WHYPE → Review wrap** chegou à confirmação no bloco 30.629.177. O teste de 0,000001 HYPE estimou 58.459 gas, custo de 0,0000292587295 HYPE e teto de 0,00003785356575 HYPE. Na Testnet, com saldo de 15 USDC, a aprovação exata de 0,001 USDC no bloco 38.029.767 mostrou o AMM V5 como spender, 57.176 gas e teto de 0,0000073972125 HYPE. A interface distinguiu a aprovação permitida do depósito ainda impedido. As diferenças entre essas amostras e os valores anteriores resultam de novas estimativas em outros blocos. Nenhuma dessas janelas ainda é válida.

## Testes e reprodução

| Cobertura | Base | Entrega |
|---|---:|---:|
| Node do aplicativo | 254 | 254 |
| Node da automação | 612 | 646 |
| Total Node | 866 | 900 |
| Foundry | 50 | 50 |
| Execuções de fuzzing | 1.024 | 1.024 |
| Chamadas de invariantes | 2.048 | 2.048 |
| Suítes de navegador | 10 | 10 |
| Comparações visuais históricas | 128 | 128 |
| Diferenças nas capturas controladas | 0 | 0 |

A execução inicial de uma suíte pelo proxy excedeu o tempo e passou na repetição direta. O ensaio de navegador contra o Preview foi atualizado para exigir V5 pausada, valores reais zerados e os oito links corretos por rede, substituindo a expectativa antiga de Mainnet ainda sem implantação. A cobertura de mercado ausente permaneceu. Foram verificados 60 casos responsivos, 16 vistas públicas sem carteira, seis execuções locais da carteira em redes isoladas e os casos de preço EIP-1559 projetado. A captura de tela e o adaptador de carteira não certificam as versões pessoais de Rabby ou MetaMask.

Os testes de recuperação cobrem rejeição, respostas perdidas, revisão ou nonce alterado, divergência de taxa, indisponibilidade e rate limit, reorg, troca de rede, duplicidade, segregação, parada e retomada do monitor. O ensaio em Anvil depositou os dois ativos com aprovação exata, comprometeu metade, recusou saque total, liberou e devolveu os saldos, validou pausa pelo Guardian e retomada pela Treasury. As compras, vendas e reconciliações atômicas locais avançaram as sequências 3, 4 e 5 em cada rede de laboratório. Os tokens, fontes, papéis descartáveis e ArbSys desse ensaio eram locais. Os dados estão em `localOnly`. Em público os testes com provas vazias demonstram apenas a proteção de pausa.

Com as dependências fixadas e ferramentas instaladas conforme o [workflow](.github/workflows/v5-fee-evidence.yml), execute a partir da raiz. O teste do Preview acessa dados ao vivo e seus resultados dependem do estado contratual no momento da leitura.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test)
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-preview.mjs
node automation/activation21/build234.cjs /tmp/balanca-read
node automation/test/monitor234.runtime.cjs /tmp/balanca-read-test
node automation/test/fee-proof.runtime.cjs /tmp/balanca-preview.mjs
node automation/test/operations234.public.cjs mainnet
node automation/test/operations234.public.cjs testnet
node automation/test/tabs233.cjs /tmp/balanca-public
```

Para o laboratório, use um Anvil novo, isolado em loopback na porta 18682, chain ID 99901 ou 99801, com contas descartáveis. Confira `web3_clientVersion` e bloco inicial zero. Forneça em `V5_MULTICALL` o caminho de um JSON contendo o campo `code` de Multicall3 verificado por `automation/group.cjs`. Rode `node automation/v5/lab.cjs mainnet` ou `node automation/v5/lab.cjs testnet` conforme a rede isolada. O laboratório recusa RPCs públicos. Não aponte carteiras reais para o laboratório.

## Reversão e emergência

- Se houver risco, interrompa novas autorizações, preserve o diário e confira transações incertas, nonces e ordens abertas. Durante esta entrega a escrita já está bloqueada. Em mercado aberto, **Pause Market** exige revisão separada da Treasury ou do Guardian correto. A pausa também bloqueia retiradas normais. Não repita uma pausa confirmada.
- Em **Workers & Pages → balanca-automation-preview → Deployments**, selecione a versão anterior 35 `ad2b4615-1456-41cf-bfe1-2595e99d94d1` para desfazer apenas a compactação. Para regressar à base 32, use `50385978-19b2-4df5-b6ea-28890fc97b35` e confira compatibilidade dos bindings. As versões antigas não contêm todas as correções da entrega.
- Para reverter os seis serviços, primeiro retire a dependência do Preview, depois restaure coordenador, oráculo e papéis pelos respectivos UUIDs `cloudflare.services[].rollback`. Mantenha as chaves e os controles atuais. Verifique dependências, permissões e compatibilidade de Secrets antes de qualquer rollback. Não restaure código incompatível com uma chave adicionada posteriormente.
- Confira subdomínios, hashes, bindings, D1, alarme, Cron e flags após cada etapa. Nenhum banco ou Durable Object deve ser excluído ou rebobinado. A reversão da aplicação não cancela uma transação transmitida nem desfaz uma transação finalizada.
