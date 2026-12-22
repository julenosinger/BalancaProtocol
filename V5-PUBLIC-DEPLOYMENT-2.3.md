# Balança Protocol · V5 experimental · Fase 2.3

22 de dezembro de 2026 · **Parcialmente aprovada. A implantação pública aguarda as confirmações individuais da Treasury.**

[Assistente Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) · [Manifesto](automation/v5/manifest23.json) · [Diagnóstico dos quatro serviços](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot) · [Evidências](automation/evidence/phase23.json) · [Mudanças de código](https://github.com/julenosinger/BalancaProtocol/compare/704a60afd11e56a2e7943b03a71f685223225d50...e30f9b2352cc4e8e762ce81f3337415fe55a3a99)

## Resultado por ambiente

| Etapa | Evidência | Classificação |
|---|---|---|
| Código, protocolo de provas e testes | [Revisão de segurança](CONTRACT-EVOLUTION-AUDIT.md#fase-23) e builds reproduzidos | Validação local automatizada |
| Assistente, quatro serviços, quatro bindings de diagnóstico | Versões a 100%, respostas e cinco SHA-256 conferidos após publicação | Publicado e verificado no Cloudflare |
| Primeira criação | Bloco 37.651.550, retorno de `eth_call` igual ao runtime esperado. Nova estimativa no bloco 37.653.597 | Simulação pública |
| V5 Testnet | Bloco canônico 37.654.733 às 09h37 de Brasília, tag finalized em 37.654.518. Treasury com nonce 17 em latest e pending. Nenhum dos três endereços continha código | Aguardando carteira. Sem hash, recibo, bloco de inclusão ou custo realizado |
| Prova pausada | Quatro leituras reais. Preços divergentes, candles insuficientes ou antigos, dois Secrets ausentes e contratos pendentes | Recusa pública. Quatro assinaturas e recibo somente em Anvil |
| Swap, reconciliação, hedge e Mainnet | Nenhuma transação autorizada nesta etapa | Sem execução pública |

### Separação da V4

O aplicativo normal continua ligado à V4. A leitura de 37.653.797 confirmou o AMM `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8`, o mandato `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC`, revisão 10, mercado aberto, 0,004 WHYPE e 5 USDC. Saldos ERC-20 conferem com o ledger. Compromissos, reservas de hedge e taxas estavam em zero. A referência contratual seguia sem timestamp. Nenhuma transação desta fase foi dirigida à V4. As telas, estilos e navegação da aplicação foram preservados.

## Procedimento autorizado na Testnet

A autorização cobre somente a sequência abaixo, uma confirmação humana por vez, em 99801. A carteira é `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`. Saldo observado de **0,00820939327404 HYPE**. Não é necessário depositar, envolver HYPE, aprovar tokens nem abastecer o AMM.

**Identificador do plano** `0xff725b474c1e85e2bd03904fbe4472491ca01a9c1e6ab34597bb1e24735b4c88`

| Contrato | Endereço previsto por CREATE | Keccak-256 do runtime esperado |
|---|---|---|
| AtomicAMM | `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC` | `0x93c82bd1d09a5e9a358bb8e5d93291fc424131b84fc7c223c3d581fb1af2870c` |
| AtomicProofs, criado pelo AMM | `0x24CDa32933878143D7D9cE55C4084E724fe27889` | `0x42a8f34e8265f1ff4ea374a5da79072b89073e842f793417ef2fb572e7da68d8` |
| AtomicMandate | `0x495345867327EDC68116497b1e2fF46C788364B0` | `0xdad7778875208555d26776a6f01df167b6b8982e8c18117c23283497a3cab498` |

1. Abra [V5 Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) e confira o plano no [JSON publicado](https://balanca-automation-preview.julenosinger.workers.dev/v5/manifest.json). Em **Connect Treasury**, use apenas a carteira acima na Elysium Testnet. Não envie outra operação pela Treasury durante a sequência.
2. Clique em **Check & simulate**. Confira rede, endereço ou criação, nonce, argumentos e hash dos dados no assistente. Os valores completos estão em [testnet23.json](automation/v5/testnet23.json). Confira as duas criações com os argumentos do manifesto. AtomicProofs nasce na primeira transação.
3. Clique em **Confirm in wallet** e revise a janela da carteira. Recuse se o destinatário, nonce, valor, dados ou teto divergirem. Valor nativo sempre zero. Pague somente gas. Nunca aceite aprovação ERC-20, troca de rede inesperada ou aumento dos limites. A revisão expira após 60 segundos e as leituras críticas são renovadas antes da solicitação.
4. Confira o hash em **Confirmations**. Aguarde a finalidade. Execute **Check & simulate** antes do passo seguinte. O assistente confere eventos, dados originais, emissor, nonce, inclusão canônica e tag finalized pelo provedor da carteira e pelo RPC público. Dois caminhos podem compartilhar o mesmo provedor subjacente. Se faltar uma tag ou houver conflito, pare. O tempo até finalidade pode ser de vários minutos.
5. Se o navegador fechar, volte à mesma origem e perfil. Se faltar uma resposta, confira a atividade da carteira e o [explorador](https://testnet.elysium.kinetiq.xyz/). Use **Verify & recover** com o próximo hash finalizado. Em outro navegador importe os hashes em ordem. Uma resposta incerta impede nova solicitação local. Se faltar o hash ou houver uma reversão, interrompa para conferir histórico e nonce. Não limpe o armazenamento para contornar o bloqueio.
6. Depois do nonce 24, use **Check & simulate** pela última vez. Exija a mensagem de oito transações finalizadas, compare os três runtimes e o estado com o manifesto. Guarde os oito hashes. Uma recompilação e o envio do Standard JSON ao verificador do explorador são etapas distintas. A verificação pública do código continua pendente.
7. Pare com o mercado pausado, sem depósitos e sem Operator. A prova pausada requer autorização própria. Nenhuma etapa concede permissão para abertura, swap, reconciliação, transmissão por Worker, migração de patrimônio ou Mainnet.

| Nonce | Operação | Gas no ensaio com proxies | Teto autorizado |
|---:|---|---:|---:|
| 17 | Criar AtomicAMM e AtomicProofs | 8.085.986 | 10.200.000 |
| 18 | Criar AtomicMandate | 3.808.226 | 5.000.000 |
| 19 | setGuardians | 106.852 | 200.000 |
| 20 | setLimits | 51.525 | 200.000 |
| 21 | setRisk | 83.309 | 200.000 |
| 22 | bindMandate, vínculo definitivo | 63.174 | 200.000 |
| 23 | rotateObserver do **novo mandato V5** | 118.195 | 200.000 |
| 24 | configure com endereço, prazo e teto zero | 69.002 | 200.000 |
| Total | | 12.386.269 | 16.400.000 |

A criação simulada pela rede estimou 8.155.638 e depois 8.155.828 gas. Somando a segunda estimativa às sete etapas locais, a projeção híbrida é 12.456.111 gas, aproximadamente 0,001246 HYPE ao preço amostrado de 0,10001 gwei. As sete chamadas dependem da existência dos contratos. O teto autorizado por unidade é **0,12 gwei**, total **0,001968 HYPE**. A carteira pode permitir editar taxas ou nonce manualmente. Não os altere. Essas projeções não são custos realizados.

### Identidades e limites

| Função | Testnet | Uso |
|---|---|---|
| Treasury | `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` | Assinatura manual e gas |
| Guardian | `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12` | Emergência, fora dos Workers |
| Recovery Admin | `0x698717129dDD6Ea853802a8927E4a590710655D6` | Recuperação manual |
| Reporter | `0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8` | [Worker](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reporter-testnet/production/settings) · REPORTER_PRIVATE_KEY ausente |
| Verifier | `0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33` | [Worker](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-verifier-testnet/production/settings) · VERIFIER_PRIVATE_KEY ausente |
| Witness | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` | [Worker](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-witness-testnet/production/settings) · WITNESS_PRIVATE_KEY corresponde |
| Reconciler | `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` | [Worker](https://dash.cloudflare.com/5a3e754830b7d61389db6d0206566d56/workers/services/view/balanca-reconciler-testnet/production/settings) · RECONCILER_PRIVATE_KEY corresponde |
| Conta dedicada | `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` | Observação da conta, sem custódia |
| Operator de referência | `0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f` | Sem autorização. O endereço efetivo deve ser zero |

A verificação das nove contas sem código e a validação de formato e separação não comprovam posse de todas as chaves. Apenas Witness e Reconciler retornaram MATCH. A configuração dos outros dois Secrets não é necessária para a implantação. Não insira chaves no assistente. Os quatro serviços continuam com AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false e MAX_DAILY_WRITES=0.

Parâmetros aprovados para o experimento vazio da Testnet, em HYPE ou WHYPE conforme a grandeza. Meta 0,004, reserva entre 0 e 0,01, bruto 0,02, desvio 0,006, máximo por swap 0,0005, volume diário 0,002, posição 0,01, residual 0,005, hedge diário 0,002 e margem mínima 10 USDC. A meta não deposita capital. O manifesto exige revisão 5, sequência 1 e epoch 1 após a oitava etapa.

## Prova pausada e limites operacionais

O código publicado no preview acessa apenas o ponto privado `V5Read.sample()` de cada serviço. A resposta de [diagnóstico](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot) é informativa, com cache de 90 segundos. Ela nunca é insumo de autorização. Cada Worker consulta a Hyperliquid e a HyperEVM e verifica o contrato pela sua própria conexão. A medição das 09h29 de Brasília levou de 3.445 a 3.706 ms por Worker. O mark foi 66,5712 USD via Info e 66,5711 via L1Read. O oracle foi 110 USD em ambas as leituras. O diagnóstico registrou 3.949 bps para um teto de 100 bps e falha de atualidade dos candles. HYPE está no índice 135 da Testnet e 159 da Mainnet. A margem livre, a posição e as ordens abertas estavam zeradas. O par de interfaces compartilha o HyperCore como fonte econômica.

A coleta pública foi concorrente para diagnóstico. O pacote de assinatura exige ordenação temporal. O Witness coleta primeiro. O Reconciler exige um bloco externo posterior. Reporter fornece o livro e a volatilidade, Verifier confere o preço de referência no bloco externo e cada serviço exige amostra própria recente. Mantêm-se os 30 segundos de preço e 300 segundos de reconciliação. A prova pausada usa um limite adicional de 15 segundos. Se uma fonte atrasar ou divergir, a coleta é descartada.

O serviço de assinatura `authorized23.mjs` permanece fora do build instalado. Para um ensaio posterior, será necessário validar os oito recibos e o estado final, rever o código de assinatura, aprovar uma única prova com orçamento e validade próprios e confirmar os dois signatários ainda ausentes. Somente após essa autorização caberá aplicar a tabela de reservas [pilot-store23.sql](automation/v5/pilot-store23.sql) nos recursos de teste, conferir o binding D1 privado de cada função e instalar o ponto privado autorizado em separado. A concessão exige o hash do plano, cadeia, papel, geração, intervalo máximo de cinco minutos, checkpoint finalizado e trava por nonce. Ela começa bloqueada. A operação exige o controle local de cada serviço e o Emergency Stop. O preview nunca recebe um binding para essa capacidade. O serviço de assinatura continua sem transporte de transação.

Para o próximo ensaio, [quorum23.cjs](automation/v5/quorum23.cjs) agrega e recupera os quatro endereços. [receipt23.cjs](automation/v5/receipt23.cjs) prepara somente `recordPilot`, compara o digest do eth_call e verifica o evento, finalidade e campos do estado após inclusão. Uma prova paga gas pelo transmissor Treasury. As quatro assinaturas off-chain não gastam gas individual. Uma confirmação manual pode demorar mais que a janela. Não há evidência pública do desempenho de assinatura e inclusão. Os parâmetros de validade curta proíbem reutilizar uma sessão vencida. O piloto só grava um digest e um evento. A sequência da posição e o crédito de margem permanecem inalterados.

## Testes e reprodução

| Cobertura | Antes | Depois |
|---|---:|---:|
| Node do app | 254 | 254 |
| Node da automação | 372 | 415 |
| Foundry | 35 | 47 |
| Fuzz | 768 | 768 |
| Invariantes | 2.048 | 2.048 |
| Suítes de navegador da aplicação | 10 | 10 |
| Comparações de pixels e geometria | 128 capturas | 128 idênticas |

Nos testes finais não houve falhas ou testes Node ignorados. A ferramenta Forge avisou sobre consultas opcionais de descoberta de seletores. O alvo `Actor.step` executou 2.048 chamadas sem reverter. O teste inicial de relógio de Anvil após rollback foi corrigido no gerador dos dados de teste. A primeira reprodução de tokens simplificados foi recusada. O segundo ensaio carregou os binários dos proxies e implementações, posições de delegação e slots de decimais observados em 0x23e85cc. O administrador simulado é descartável. O teste local de navegador executou oito transações distintas, perdeu a primeira resposta, recarregou a página e recuperou o hash. A suíte de integração V5 também exerceu reorganização nos dois chain IDs. Em paralelo, foram reexecutados os fluxos V4 de liquidez, wrap, troca, revisões, reconciliação manual e com Workers, D1, Durable Objects e alarmes.

No preview, o teste adicional verificou integridade do manifesto, ausência de rolagem horizontal e recusa da carteira errada em 390, 768, 1.440 e 1.920 px. O assistente Mainnet passou por 12 verificações de layout. A interface do swap manteve a recusa da V4 por ausência de preço recente. A comparação das 128 imagens usa o replay histórico fixo da fase anterior. Seus hashes e os das imagens aparecem no JSON.

| Anvil com tokens e mercados de teste | Perfil 99801 | Perfil 99901 |
|---|---:|---:|
| Prova assinada e incluída, gas | 272.501 | 272.571 |
| Tempo da agregação | 1.604 ms | 1.604 ms |
| Ensaio local com verificações | 1.757 ms | 1.869 ms |
| V4 USDC → WHYPE, cinco transações | 873.273 | 873.297 |
| V5 USDC → WHYPE, uma transação | 763.287 | 763.345 |
| V4 WHYPE → USDC, cinco transações | 649.670 | 649.694 |
| V5 WHYPE → USDC, uma transação | 491.755 | 491.772 |

A comparação mede um ciclo completo de atualização no V4 por troca. Reuso de dados válidos, taxas L1 e custeio real do relayer podem mudar a economia. Não se atribui finalidade pública aos recibos Anvil.

Ferramentas utilizadas incluem Node 24.24.0, solc 0.8.30, Forge/Anvil 1.7.1, esbuild do lockfile, Miniflare 4.20260730.0, Chromium e Playwright. Reutilize os arquivos e variáveis de teste descritos em [2.2](ATOMIC-EXECUTION-2.2.md). Os artefatos compilados de Foundry são regenerados localmente. O manifesto publicado independe de reconstrução no navegador.

```bash
npm ci --prefix vault
node automation/v5/derive.cjs
(cd automation/v5 && forge test --use 0.8.30)
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
node automation/v5/release23.cjs standard > /tmp/standard23.json
solc --standard-json < /tmp/standard23.json > /tmp/verified23.json
node worker/build.cjs > /tmp/balanca23.mjs
node automation/v5/build23.cjs /tmp/balanca23-roles
node automation/test/private23.cjs /tmp/balanca23-roles /tmp/balanca23.mjs
node automation/test/atomic-runtime22.cjs /tmp/balanca23.mjs
python automation/test/deploy23.py
```

O comando a seguir inicia apenas o ensaio local. Use outro terminal para o segundo comando e uma instância Anvil nova para cada ensaio. O modo wallet acessa o RPC público exclusivamente para ler os binários e os decimais dos dois tokens. O modo browser exige Playwright no caminho de módulos Node e CHROME configurado.

```bash
anvil --host 127.0.0.1 --port 18689 --chain-id 99801 --gas-price 100000000 --base-fee 100000000 --no-priority-fee --mnemonic-random 12 --silent
node automation/v5/rehearse23.cjs --wallet --browser
```

Para repetir a geração do manifesto use uma instância nova no mesmo endereço e rode `node automation/v5/rehearse23.cjs > /tmp/fixture23.json` sem os modos wallet e browser. Em seguida execute `node automation/v5/release23.cjs /tmp/fixture23.json`. O hash dos dados de criação deve corresponder ao pacote aprovado. Para os testes de swaps use uma instância Anvil vazia na porta 18682 com o respectivo chain ID e execute `node automation/v5/lab.cjs testnet` ou `node automation/v5/lab.cjs mainnet`. A reprodução pública da primeira simulação, apenas enquanto o nonce 17 estiver livre, usa `node automation/v5/first23.cjs`. Esse diagnóstico usa um único transporte e não habilita assinatura.

A verificação externa dos contratos deve usar o Standard JSON com o compilador 0.8.30+commit.73712a01, Paris, via IR, otimização 200, metadata.bytecodeHash none, alvo src/Nome.sol:Nome. Para os dois CREATE use os argumentos ABI na ordem do manifesto. Para AtomicProofs deixe os argumentos vazios. Não adicione o prefixo de criação ao campo de argumentos do explorador. A compilação independente do Standard JSON reproduziu os três bytecodes de criação. Confira ainda os imutáveis e hashes completos do runtime.

## Integração nativa e Mainnet

ArbSys no endereço 0x64 retornou chain ID, altura, hash do pai e ArbOS 116 nas duas redes. A V5 confere o bloco ancestral com ArbSys na validação das assinaturas. L1Read é uma leitura externa na HyperEVM. A [documentação de dados](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) menciona EL1Read. A [documentação de negociação](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descreve ElysiumCoreWriter em atualização de rede. Nesta consulta os atalhos HTML levaram à introdução e os atalhos Markdown específicos retornaram 404. A [lista de endereços](https://elysium.kinetiq.xyz/docs/contract-addresses.md) não forneceu ABI e endereços operacionais verificáveis para esse par. Nenhuma chamada financeira foi improvisada. [Referência HyperEVM](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore).

Decisão de Mainnet **aguardar comprovação Testnet e auditoria profissional**. O perfil 99901 usa WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65`, com 18 e 6 decimais. Uma amostra de preços apresentou 5 bps de divergência. O preço de gas de 0,5 gwei no bloco 29.371.379 aplicado às 12.360.040 unidades locais projeta **0,00618002 HYPE**, sem garantia de taxas de publicação ou inclusão. A defasagem entre os cabeçalhos da amostra histórica autenticada foi de 1.433 segundos. A defasagem não mede latência de confirmação de uma transação.

Após a prova pública, preencher as nove identidades independentes no [assistente Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup). Use a exportação como entrada de identidades e limites de `automation/v5/plan.cjs mainnet`. Gerar outro pacote de criação, imutáveis, estimativas RPC, hashes e orçamento a partir do nonce Mainnet e de uma simulação limpa. O pacote Testnet não é portável. Reutilizar os serviços, D1 e objetos isolados da Mainnet com domínio exclusivo. A proposta de ativação inicial é capital zero, mercado pausado, Operator zero, margem mínima ao menos 10 USDC e tetos financeiros sujeitos à revisão de solvência antes de aportar. Uma abertura futura requer preços válidos e recentes, reconciliação, margem comprovada e aprovações de capital e risco específicas.

## Emergência e rollback

1. Interromper confirmações e rejeitar solicitações pendentes ainda não transmitidas. Conferir na cadeia qualquer envio incerto. Parar o serviço não cancela transações propagadas.
2. Não enviar etapas fora da sequência para tentar corrigir nonce ou saldo. Se um contrato já existir, preservar o endereço e o histórico. O plano começa e termina pausado. Em eventual abertura futura, Guardian ou Treasury poderá pausar o AMM V5 em operação manual distinta.
3. No Cloudflare, abrir **Workers & Pages → serviço → Deployments → Rollback**. Restaurar primeiro o preview para `aa6e8cbe-a15c-41fc-881d-7eda96dd9646`. Para os signatários, se necessário, selecionar os identificadores `pre23Version` do JSON, mantendo Secrets e serviços privados. Conferir hashes, bindings e subdomínios. Nenhuma tabela, conta ou chave deve ser apagada. O rollback do código não desfaz estado on-chain.
4. Não aplicar a tabela de concessões na reversão. Nesta fase os bancos, agendas, Durable Objects e os demais Workers foram preservados. A versão publicada do preview é `dce9e3f8-cf5d-4ca5-b69e-5ae3516beb80`. O SHA-256 do módulo é `0cbe8bc432c100f0caf6caa5949207d55a82aa2fb913d491d3b8a513ae0fe131`.
