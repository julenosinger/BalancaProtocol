# Balança Protocol · Continuidade da implantação V5 · 2.3.2A

22 de dezembro de 2026 em São Paulo. Os arquivos de evidência usam UTC ou milissegundos Unix.

[Assistente Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) · [Primeira criação](https://testnet.elysium.kinetiq.xyz/tx/0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640) · [Plano autorizado](automation/v5/manifest23.json) · [Relatório estruturado](automation/evidence/phase232a.json)

## Como retomar com a Treasury

1. Abra o assistente no mesmo perfil de navegador e recarregue a página. Conecte a Treasury `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` na Elysium Testnet, chain ID 99801. Confira o plano `0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9`.
2. Se já aparecer **Step 2 of 8**, mantenha o histórico. Se aparecer **Step 1** e faltar o primeiro recibo, cole `0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640` em **Next transaction hash** e clique em **Verify & recover**. Não apague o diário. A primeira criação já ocorreu no bloco 37752498.
3. Em **Create AtomicMandate**, clique em **Check & simulate**. Confira nonce 18, valor 0 HYPE e o endereço previsto `0x495345867327EDC68116497b1e2fF46C788364B0`. Os argumentos são AMM `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC`, conta dedicada `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` e Reconciler `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383`, nessa ordem. O hash dos dados deve ser `0x1b30097dbdea228b6a4afa4f1e1952a23fb2370c4fc7b3ba3f712ec180b0392a`.
4. Somente após **Simulation passed**, confira o custo atualizado. O teto dessa etapa é 5.000.000 gas a 0,12 gwei, até 0,0006 HYPE. A criação pode aparecer sem destinatário na carteira. **Confirm in wallet** realiza outra verificação antes de solicitar a confirmação manual. Se os parâmetros mudarem ou a revisão expirar, revise novamente. Nunca substitua uma transação incerta.
5. Guarde cada hash. Se perder a resposta, use o hash da etapa correspondente e espere a finalidade. Não tente criar o contrato de novo. Os próximos nonces do plano são 19 para `setGuardians`, 20 para `setLimits`, 21 para `setRisk`, 22 para `bindMandate`, 23 para `rotateObserver` **da V5** e 24 para `configure`. Cada operação exige sua própria confirmação. Ao fim, verifique oito recibos, mercado pausado, reservas contabilizadas zeradas e Operator revogado.

## O que falhou

O arquivo [phase232.json](automation/evidence/phase232.json) já distinguia a simulação isolada da revisão completa. A reprodução em Chromium acessou o Worker anterior, com a primeira transação registrada em um perfil descartável. Em 25.175 ms a revisão falhou com `RPC THROTTLED`. O provedor público foi `https://testnet-rpc.elysium.kinetiq.xyz`. O erro ocorreu na checagem das propriedades do AMM no meio da simulação. O RPC respondeu HTTP 200 nas duas requisições.

| Lote de oito leituras | Tempo da requisição | Falhas JSON-RPC |
|---|---:|---|
| Primeiro | 735 ms | `eth_call` de `base()` (`0x5001f3b5`) e `verifier()` (`0x2b7ac3f3`) com -32017 |
| Repetição integral | 752 ms | `eth_call` de `verifier()` com -32017 |

A repetição incluiu seis respostas já válidas enquanto a carteira também consultava o estado. A fila antiga da carteira agrupava até cinco chamadas paralelas e propagava falhas sem identificar a etapa. [Registro original](automation/evidence/phase232a/before.json) · [Tela anterior](automation/evidence/phase232a/step2-before.png).

A mensagem anterior de finalidade tinha outra condição. O código exigia duas inclusões canônicas finalizadas. A fase anterior registrou o cursor 37751197 ainda atrás da inclusão 37752498, seguido do avanço a 37753491. Na reprodução do bloqueio por limite, as duas leituras já indicavam 37760373. Não há registro da extensão do proprietário para atribuir cada mensagem dele a uma requisição individual.

Durante a correção, duas situações adicionais ficaram registradas.

- [Alturas diferentes](automation/evidence/phase232a/mismatched-heights.json). A checagem adicional falhou mesmo após a revisão passar. O RPC público já indicava 37765585 e o monitor Alchemy indicava 37763032. Agora o caminho adiantado relê também o bloco finalizado inferior e compara altura, hash e timestamp. Conflitos impedem a revisão.
- [Conexão fria](automation/evidence/phase232a/cold-receipt.json). A recuperação parou em `Wallet RPC · eth_getTransactionByHash` após 12.001 ms. Apenas os downloads históricos por hash da carteira podem aguardar até 25 segundos cada. Uma chamada ainda pendente na extensão não gera outra tentativa concorrente.

## Como a correção funciona

- [batch23.cjs](automation/v5/batch23.cjs) separa as filas e limita a carteira a três chamadas EIP-1193 simultâneas. A página usa lotes públicos de até seis, intervalo mínimo de 260 ms, recuo e até três tentativas por leitura transitória. Preserva respostas válidas por ID, rejeita lacunas e duplicidades, e aceita consultas individuais diante da recusa explícita do formato de lote. Pedidos de acesso, assinatura e envio ficam fora das filas.
- [treasury23.cjs](automation/v5/treasury23.cjs) verifica recibo, dados, emissor, destino, custo, logs e inclusão no índice do bloco. Guarda metadados por até 120 segundos em memória depois da validação dupla. A entrada só vale para o mesmo plano, rede, Treasury, provedores e prefixo de hashes. A releitura dos blocos e dos pontos finalizados continua obrigatória. A troca de conta, rede, provedor ou alteração externa do diário invalida a entrada.
- Quando a extensão não oferece um marcador de finalidade utilizável, o monitor autenticado da Alchemy pode fornecer um bloco histórico. O bloco precisa cobrir a inclusão e ser confirmado por número. Uma resposta explicitamente atrasada da carteira continua bloqueando. Nenhuma contagem de confirmações substitui finalidade.
- O estado vivo começa com um bloco recente comum. As duas leituras verificam novamente a identidade da rede, hash e timestamp do bloco, saldos, bytecodes, proxies, permissões, reservas, conflito de nonce e gas. Os getters sem parâmetros e independentes do emissor passam pelo Multicall de código verificado. O resultado inclui chain ID e timestamp da EVM. Em redes sem esse auxiliar, a leitura volta a ser individual. As consultas de reconciliação, a simulação da criação com o remetente real e a estimativa de gas continuam diretas.
- A validade do bloco permanece **inferior a 15 segundos**. Um bloco expirado admite uma nova coleta completa dos dados vivos, no máximo uma vez. O relógio de revisão começa depois da simulação e dura 180 segundos. A renovação a cada 45 segundos na aba visível não prolonga o relógio. O clique que abre a carteira revalida a transação e suas condições.
- [deploy23.cjs](worker/deploy23.cjs) e [diagnostics232a.cjs](automation/v5/diagnostics232a.cjs) exibem a etapa, a origem, o método, o marcador ou seletor, códigos e duração disponíveis. O aviso de descoberta inicial cede lugar ao estado verificado. A recuperação aguarda a conexão da Treasury. O bloqueio entre abas, as chaves do diário e a proteção após envio incerto foram preservados.

## Prova pública de revisão

As duas sessões utilizaram a página efetivamente publicada, o mesmo manifesto e dados de rede reais. Um perfil novo em Chromium recebeu o endereço público da Treasury via EIP-6963 e a implementação EIP-1193 `BaseProvider` do pacote `@metamask/providers`. As leituras da carteira foram requisições individuais e as leituras diretas do navegador usaram lotes. Ambos os caminhos de simulação consultaram o endpoint público Elysium. A confirmação histórica adicional veio do monitor Alchemy por binding privado já existente. Isto limita a independência dos dados vivos. A extensão pessoal do proprietário, a custódia e a aceitação de uma assinatura ficaram fora do teste. A execução foi encerrada com o botão habilitado. Nenhuma solicitação de assinatura ou transmissão foi feita.

| Perfil no preview | Bloco da simulação | Duração de Check & simulate | Estimativa de gas | Resultado |
|---|---:|---:|---:|---|
| [Recuperação seguida de recarga](automation/evidence/phase232a/verified.json) | 37766942 | 12,225 s | 3.842.867 | Confirm in wallet habilitado |
| [Carteira limitada a blocos por número](automation/evidence/phase232a/fallback.json) | 37766749 | 15,601 s | 3.842.867 | Confirm in wallet habilitado |

[Captura da revisão comum](automation/evidence/phase232a/step2-verified.png) · [Captura com confirmação Alchemy](automation/evidence/phase232a/step2-fallback.png)

No segundo perfil, o adaptador de teste recusou explicitamente as tags nomeadas da carteira para exercitar a compatibilidade. O monitor autenticado forneceu o bloco 37763032. O RPC público indicou 37765585. Ambos os caminhos conferiram o hash `0xf68c5984f447c11b51dd775a237a44741669c3efa004a4208f56cbacdaa7abd2` da altura comum. O tempo de revisão inclui a checagem histórica anterior à obtenção do bloco vivo. Os preços de gas observados foram 0,1002 e 0,1 gwei. A solicitação calculada tinha limite de 4.419.298 gas. Valores futuros dependem da rede.

Na revisão após recarregar, os dois caminhos executaram `eth_call` de criação diretamente da Treasury em 483 e 865 ms, incluindo o tempo da requisição em lote no segundo caso. Ambos retornaram o hash de runtime previsto `0xdad7778875208555d26776a6f01df167b6b8982e8c18117c23283497a3cab498`. As estimativas em 434 e 793 ms concordaram. A atualização automática confirmou novamente os blocos antigos, executou a criação em simulação no bloco 37767180 e manteve a confirmação habilitada com 1:59 restantes. Não baixou novamente recibos ou dados de criação durante essa atualização.

Às 23:51:23 de 22/12 em São Paulo, o bloco público 37767220 ainda mostrava nonce confirmado e pendente 18, `AtomicMandate` sem código e saldo de 0,01738894777404 HYPE na Treasury. O recibo da primeira criação, com 8.204.455 gas, permaneceu canônico e finalizado. O AMM `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC` e o AtomicProofs `0x24CDa32933878143D7D9cE55C4084E724fe27889` coincidiram com os runtimes do plano. A V5 estava pausada, com contabilidade zerada. O aplicativo mostrou 0,004 WHYPE e 5 USDC de reservas V4 no bloco 37765348.

## Regressões e reprodução

| Cobertura | Antes | Depois |
|---|---:|---:|
| Node do aplicativo | 254 | 254 |
| Node da automação | 475 | 495 |
| Foundry | 50 | 50 |
| Execuções de fuzz | 1.024 | 1.024 |
| Chamadas de invariantes | 2.048 | 2.048 |
| Suítes de navegador | 10 | 10 |
| Comparações visuais | 128 referências | 128 idênticas |

Os 20 casos em [reliability232a.test.cjs](automation/test/reliability232a.test.cjs) cobrem limites de RPC, erros internos, prazos, proteção do diário, finalidade, regressão do marcador, alterações de bloco e recuperação. [ceremony23.cjs](automation/test/ceremony23.cjs) exercita as oito etapas em Anvil com Chromium, perda de resposta após a primeira criação, recarga, recuperação do recibo, expiração da revisão, 429, 503, erro interno da carteira e uma leitura limitada por `-32017` em cada etapa de 2 a 8. Cada execução verifica oito hashes únicos e o estado final. Esses envios ocorreram somente em loopback. O teste UX incluiu 60 verificações em quatro larguras e três temas. A carteira incorreta foi recusada no preview em quatro larguras.

Use Node 24, dependências do projeto instaladas em `vault`, Foundry com solc 0.8.30, Playwright com Chromium e os insumos de replay V4 em `BALANCA_MANIFEST` e `RPC_CAPTURE`. A validação usou os dados públicos históricos da V4, sem gerar outro manifesto V5. Para a prova de leitura, disponibilize `@metamask/providers@22.1.1` e `playwright@1.62.1` no ambiente de testes e indique o executável em `CHROME`. O Chromium no ambiente automatizado aceitou o certificado do proxy de testes. Os hashes publicados foram também obtidos diretamente pela API autenticada da Cloudflare e comparados com o build local.

```bash
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test --use 0.8.30)
for suite in *.browser.py; do python "$suite" || exit 1; done
python automation/test/visual.py /tmp/after /tmp/before
node automation/test/ux231.cjs /tmp/ux
python automation/test/deploy23.py
node automation/v5/audit232.cjs testnet 0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640
node automation/test/public-step2-232a.cjs /tmp/review --reload --refresh
node automation/test/public-step2-232a.cjs /tmp/checkpoint --numbered-only
```

A referência visual é gerada no commit inicial com `python automation/test/visual.py /tmp/before`. A [prova de navegador](automation/test/public-step2-232a.cjs) só é aplicável no intervalo entre a primeira e a segunda criação. Se o nonce avançar, a revisão da etapa 2 deve parar. Para o ensaio local, inicie uma instância descartável de Anvil em `127.0.0.1:18689`, chain 99801 ou 99901, com preço e base fee 100000000 wei e `--no-priority-fee`. Execute `V5_STRESS=1 node automation/v5/rehearse23.cjs --wallet --browser` com `--mainnet-lab` apenas para 99901. Comece com uma instância vazia por execução. Para o caminho agrupado, indique em `V5_MULTICALL` o arquivo JSON com o campo `code` lido de `0xcA11bde05977b3631167028862bE2a173976CA11`. O teste verifica o hash antes de carregar esse auxiliar no nó local. A ausência do arquivo exercita getters individuais.

## Publicação e rollback

A branch é [feature/autonomous-protocol-engine](https://github.com/julenosinger/BalancaProtocol/tree/feature/autonomous-protocol-engine). O ponto de partida é [a265105b](https://github.com/julenosinger/BalancaProtocol/commit/a265105bbedea700ebb52159c7dedfcfae53961e). O código da versão publicada está em [0820481a](https://github.com/julenosinger/BalancaProtocol/commit/0820481aaf7bbd7e664f8f3348c712ab8b11943a). Os commits seguintes registram evidências e documentação. A comparação dos arquivos servidos mostrou mudança apenas em `/v5/deploy.js` entre as seis rotas verificadas.

O Worker `balanca-automation-preview` está na versão `4a84e285-9b55-4ee1-9c66-5db60da81b3f`. SHA-256 do módulo local e remoto `4b909a7aa52aefe4d8abdf36235246d574e02e1ce95b1f0d8047010f35d6147d`. SHA-256 do manifesto V5 `0d1bf0f3d3f972254f20c1dc06f658fa9ae1b5fbc655a2270d1ca8535c2cba3a`. Permaneceram idênticos os oito bindings do preview e a configuração verificada. Nenhum outro Worker recebeu publicação. Não houve mudança de contratos, permissões financeiras, Secrets, D1, produção ou main.

Para rollback, interrompa as revisões e guarde eventuais hashes. Em **Cloudflare → Workers & Pages → balanca-automation-preview → Deployments**, selecione a versão anterior `57fbf9cc-4a1a-45d4-bfa9-afec750db0bf` e faça **Rollback** somente nesse Worker. Confira o módulo anterior, os bindings e o hash do manifesto. Revalide o nonce e recupere hashes ausentes antes de prosseguir. Esse retorno restaura também a limitação anterior de RPC. Não remova dados do navegador nem reverta ou repita a criação on-chain.
