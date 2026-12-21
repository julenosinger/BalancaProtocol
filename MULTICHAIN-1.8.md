# Balança Protocol · Fase 1.8

21 de dezembro de 2026 · branch `feature/autonomous-protocol-engine` · horários das evidências em UTC

## Resultado

| Escopo | Classificação | Evidência |
| --- | --- | --- |
| Integração de leitura | Aprovada no preview, com intermitência documentada | Chromium recebeu valores nas seis áreas, alternou as redes, consultou uma conta pública e voltou à Testnet |
| Histórico | Ativo na Testnet | 30 blocos com observações, 14 eventos em 10 transações, dois cursores no bloco 37.527.760 |
| Reconciliação pública | Bloqueada | Autorização expirada, 16 de 16 divergências na Testnet, defasagem de finalidade variável |
| Operação financeira | Desativada | Mercado pausado, zero novas transações públicas, nenhuma ordem, transferência ou assinatura |
| Mainnet | Leitura validada, V4 próprio sem implantação verificada | Preços, livro, saldos por endereço e ArbSys disponíveis. Reservas próprias indisponíveis |
| EL1Read e ElysiumCoreWriter | Dependência externa | Falta uma interface operacional verificável para cada rede |

Parti de [e1470aa](https://github.com/julenosinger/BalancaProtocol/commit/e1470aa48cf0c0af3f393fb81b723119cd5f440a) após ler [a Fase 1.7](MULTICHAIN-1.7.md) e suas evidências. O código que produz os artefatos publicados está em [8da9231](https://github.com/julenosinger/BalancaProtocol/commit/8da9231bffebe5c17d156b68770df6dd4299df33). As mudanças seguintes cobrem testes, análise temporal e documentação. A referência visual é `c93fac8f428b2539e6a7e2fc7c410a5156b3c2be`. A `main` permaneceu em `c13b7aaad84aa97a4abfe9ce69c70b7058310cbc`.

- [Evidências consolidadas](automation/evidence/phase18.json) incluem o estado V4, blocos, hashes, preços, custos, provas de publicação e controles.
- [16 amostras de monitoramento](automation/evidence/phase18-window.ndjson) preservam leituras e falhas de transporte nas duas redes. Cada linha representa a mesma rodada de observação.
- [Amostra de reprodução](automation/evidence/live18.json) contém respostas públicas com o histórico limitado a seis pontos, três eventos e dois ciclos. Os testes locais usam a hora da captura. O aplicativo publicado consulta os serviços ao vivo.

## Como conferir

1. Abra o [Overview](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/overview). A raiz do preview integrado abre a Elysium Testnet sem exigir carteira, importação do manifesto ou assinatura. O seletor e o simulador continuam disponíveis. Durante a primeira requisição o aplicativo informa que está lendo o mercado.
2. No Swap, digite `0.01` WHYPE. Confira o preço de referência, valor bruto, taxa, reservas livres e impacto. Mude a direção para conferir o outro lado do livro. O valor muda com a profundidade externa e fica indisponível se a evidência vencer.
3. Em [Unified Balance](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/balance), conecte sua carteira ou use **Public address** apenas para consulta. Para incluir Arc, use **Include in refresh** e **Refresh balances**, ou **Read Arc**. **Protocol balance · Separate custody** contém os saldos separados do protocolo.
4. Em [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/liquidity), compare a reserva com o valor livre, os compromissos, a utilização e os limites. Em [Trading](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/trading), confira preços, profundidade, spread, funding e a origem de cada observação.
5. Em [Risk](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/risk), confira a diferença entre o delta do inventário e a posição real, a margem, a proteção contratual e os controles. Em [Activity](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/activity), abra os detalhes e o link do [recibo da rotação](https://testnet.elysium.kinetiq.xyz/tx/0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356).
6. Selecione [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/#mainnet/overview). Preços e profundidade continuam disponíveis. O saldo pessoal exige seleção da carteira ou endereço nessa rede. O histórico e o inventário da Testnet são descartados.

## Contratos e contabilidade

A consulta da Testnet usou o bloco 37.529.079, hash `0x5bf4b3d207ae6cfa7ccf5464bdb6b71d4c92b62da9ed90aba55323e3e156c4b7`. O bloco finalizado no mesmo instante foi o 37.527.760. Alchemy e o RPC público concordaram com os hashes, alturas e timestamps dos dois blocos. A evidência anterior também contém a conferência independente da [rotação já executada](automation/evidence/phase17.json). Nenhuma rotação foi repetida.

| Campo | Valor verificado |
| --- | --- |
| BalancaAMM V4 | `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8` |
| HedgeMandate V4 | `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC` |
| Conta dedicada | `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73` |
| Mercado | `0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067` |
| Witness / Reconciler | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` / `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` |
| Guardian | `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12` |
| Operator / sequência / revisão / epoch | Revogado / 2 / 7 / 1 |
| Reservas, compromissos e saldo livre da pool | 0 WHYPE e 0 USDC |
| Inventário / alvo / diferença | 0 / 1 / −1 WHYPE |
| Posição perpétua / exposição líquida / bruta | 0 / 0 / 0 HYPE |
| Ratio de hedge sobre o inventário | Indefinido porque o denominador é zero |
| Margem livre / mínima | 0 / 10 USDC |
| Risco | Mercado pausado, proteção invalidada, sem observação pendente, aumento de risco bloqueado |
| Teto por swap / taxa | 0,1 WHYPE / 10 pontos-base |

A diferença de −1 WHYPE mede a distância até o alvo. Não existe posição short na conta observada. A margem dedicada não é somada ao caixa do usuário ou às reservas. O valor da pool usa as unidades do ledger, USDC com seis casas e WHYPE com dezoito. Uma reserva base zerada dispensa multiplicar por um preço ausente. Com base positiva e sem preço válido, a avaliação fica indisponível.

O indicador de P&L está identificado como **Hedge fills**. Soma apenas resultados realizados brutos de fechamentos HYPE retornados em uma janela completa. O retorno da consulta de 24 horas estava vazio, portanto o valor é US$ 0,00 nesse recorte. O indicador não representa rentabilidade total, fees, funding, depósitos, retiradas ou valorização não realizada. Uma resposta incompleta ou vencida não produz zero. Os gráficos 1h, 6h e 24h filtram pontos reais por timestamp. Não há preenchimento de lacunas com operações inventadas.

O Swap indicativo usa preço médio ponderado pela profundidade das ofertas de compra ou venda da Hyperliquid. Na amostra de reprodução, vender 0,01 WHYPE ao bid de US$ 57,957 indicou 0,579570 USDC brutos, taxa de 0,000580 e 0,578990 USDC líquidos. Trata-se de uma referência externa. O V4 exige seu próprio preço, referência, reservas e verificações de risco. Sem pool na Mainnet o valor exibido é bruto, sem inferir uma taxa. Gas só é estimado após preparação contratual válida. O estado confirmado depende do recibo e do fluxo manual existente.

[Pré-verificação de capital](vault/reserve-preview.cjs) valida manifesto, cadeia, Treasury, pausa, ativo, limites de quantidade, solvência e disponibilidade. Simula a chamada, estima gas e reconfirma o bloco antes de produzir uma solicitação sem assinatura. O saque só contempla reservas desbloqueadas. Não foram acrescentados botões ou fluxos de transferência. A interface anterior não tinha um formulário V4 para a Treasury. A biblioteca está testada e a execução de capital continua manual.

## Serviços, histórico e recuperação

O [preview](https://balanca-automation-preview.julenosinger.workers.dev/) consulta [a API Testnet](https://balanca-automation-preview.julenosinger.workers.dev/api/live?network=testnet) ou [a API Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/api/live?network=mainnet). O binding `LIVE` alcança o coordenador. O Durable Object existente `MarketCycle` separa as seleções por ambiente. A coleta autenticada de Alchemy ocorre no agendamento e reutiliza o orçamento do observador. Abrir mais navegadores não dispara novas leituras pagas.

O cliente solicita uma atualização após oito segundos, cancela a anterior ao mudar de rede e rejeita respostas antigas. O serviço agrupa leituras concorrentes e conserva uma cópia por ambiente por 6,5 segundos. A indisponibilidade gera espera progressiva. Livro e observações operacionais vencem em 15 segundos. A posição, margem, estimativa e validade de execução não são renovadas pelo cache. Os preços históricos permanecem identificados. O contrato é mostrado com bloco e hora, com rótulo de snapshot após 30 segundos. A rotina autenticada é mais lenta que a atualização do livro. A verificação de uma ação manual faz nova leitura.

O [monitor](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) comprovou os seis Chain IDs. A última coleta Elysium Testnet registrada incluiu 20 de 20 respostas HTTP e custo estimado de 852 CU, dentro da reserva de 950. O medidor agregado registrou 160.752 CU de 900.000 reservadas por dia. É o orçamento monitorado desta aplicação. O saldo global da conta Alchemy não foi medido.

A consulta de conta tem origem e escopo fixos. Usa POST em `/api/wallet`, valida rede, fonte e endereço e não aceita métodos RPC externos, destinos de transferência ou dados arbitrários. O Worker usa provedores públicos e não grava as consultas de carteira em D1. O navegador pode usar os adaptadores públicos diretamente se o serviço estiver indisponível. Consultar uma conta compartilha seu endereço público com o serviço e os provedores. A carteira expira em 30 segundos. Sair da consulta ou trocar usuário ou rede limpa o escopo anterior. Arc compara USDC nativo e ERC-20 em precisões distintas e conta uma vez. [Circle Gateway](https://developers.circle.com/gateway) mantém seus depósitos por domínio em um ledger separado. Um domínio ausente permanece desconhecido.

O D1 exclusivo do preview começou com cadastro, eventos e observações vazios. [A indexação](automation/audit/index18.cjs) verificou o manifesto real, bytecode, criação, recibos, logs e blocos canônicos. [O histórico](automation/audit/history18.cjs) recuperou 28 observações discretas de blocos reais. O cron acrescentou duas observações. A rotação está no bloco 37.511.787, com os eventos `PositionInvalidated` e `Mandate`. Simulações e falhas do monitor aparecem em um histórico separado. A projeção mostra até 100 eventos recentes e 320 pontos nas últimas 24 horas, com cursores visíveis. Os estados intermediários entre observações não são reconstruídos.

O RPC público retornou `-32017` durante a atualização de histórico. Agrupei os getters públicos em Multicall3 com validação de hash de código, Chain ID e hora do bloco. A rotina autenticada também fornece uma observação finalizada, independente do avanço dos cursores de logs. O Worker verifica a âncora e a identidade do mercado e evita duplicar altura. Não se altera o timestamp para preencher o gráfico. A indisponibilidade de uma origem pode atrasar a atualização.

## Diagnóstico de preços

A série de 21:10:13 a 21:27:42 UTC separa consultas à [Hyperliquid Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) e à [HyperEVM L1Read](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore). Os mecanismos oficiais de [oracle](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/oracle) e [mark](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/robust-price-indices) podem produzir preços distintos. A Info fornece o índice pelo universo do mercado. A leitura externa valida o nome HYPE e a precisão por meio dos metadados do perpétuo, além de conferir hash e hora. Os valores inteiros de mark e oracle têm quatro casas no instrumento observado, com `szDecimals=2`. A conversão para 18 casas multiplica o valor bruto por 10 elevado a 14. Nenhuma cotação da Mainnet é usada para ajustar a Testnet.

| Evidência observada | Testnet | Mainnet |
| --- | ---: | ---: |
| Elysium / HyperEVM / Arc | 99801 / 998 / 5042002 | 99901 / 999 / 5042 |
| Índice HYPE | 135 | 159 |
| Mark na Info em USD | 64,769 a 65,075 | 64,8102 a 65,1104 |
| Oracle na Info em USD | 109,996 a 109,997 | 64,8225 a 65,1175 |
| Amostras com as duas fontes | 16 de 16 | 14 de 16 |
| Diferença de mark e oracle em pontos-base inteiros | 4.083 a 4.111 | 1 a 3 |
| Divergências acima de 1% em ambas as vias | 16 | 0 |
| Resposta HTTP do monitor, mediana / p95 | 5.073,5 / 7.204 ms | 3.858,5 / 6.070 ms |

Em todas as 16 rodadas Testnet, os dois caminhos devolveram exatamente o mesmo oracle. O mark coincidiu integralmente em dez. Na amostra adicional de 21:40:56 UTC, Info e L1Read no bloco HyperEVM 72.878.290 devolveram mark 65,0231 e oracle 109,996, diferença de 40,89%. Na Mainnet, o mark foi 65,061 e o oracle 65,0785. Houve uma limitação de frequência da Info e uma rejeição de RPC externo na série da Mainnet, ambas seguidas de recuperação.

A divergência está nos dados servidos pela Testnet e foi reproduzida fora do cálculo do frontend. A evidência não aponta para troca de rede, ativo ou conversão decimal. A variação mínima do oracle não prova atraso de um validador específico. Os dois caminhos acessam a mesma economia HyperCore. O horário de recebimento da Info também não identifica o instante da última contribuição individual ao oracle. A política de apresentação mantém os valores observados. Os limites de execução continuam intactos.

## Finalidade e proposta de compatibilidade

A [documentação de blocos da Elysium](https://elysium.kinetiq.xyz/docs/blocks-fees-and-ordering.md) descreve publicação de lotes na HyperEVM em torno de 15 minutos. Inclusão identifica o recibo em um bloco. A releitura canônica verifica o hash nessa altura. Para considerar o recibo final, o executor exige que a altura finalizada tenha alcançado a inclusão e que o hash continue canônico. A distância temporal entre `latest` e `finalized` é uma medição do atraso observado no momento da consulta. Não prevê o tempo de confirmação da próxima transação.

- O atraso variou de 100 a 939 segundos, com mediana de 627 segundos. As tags `safe` e `finalized` devolveram o mesmo hash e a mesma altura nas 16 rodadas.
- Apenas duas rodadas atenderam à condição temporal inicial de atraso mais 90 segundos abaixo de 300. Nenhuma delas passou pela condição de preço.
- [O V4](vault/HedgeMandate.sol) limita a segunda inclusão a 300 segundos desde a primeira observação. Preserva a origem da validade ao reconciliar. O executor atual também aguarda finalidade do Witness antes do Reconciler. Essa exigência de ordem é política do executor. O contrato não lê a tag RPC de finalidade.
- O atraso observado pode esgotar a janela durante essa espera. Uma resposta perdida exige recuperação por hash, recibo, estado, sequência e identidade. Não foi emitida nova autorização ou tentativa de par. A expiração da autorização anterior continua valendo.

### Alternativa para avaliação futura

Uma versão compatível com o leitor poderia aceitar uma prova conjunta em uma inclusão, preservando o formato de leitura atual e mantendo as duas origens independentes. O Witness e o Reconciler atestariam separadamente cadeia, contrato, mercado, conta, sequência, epoch, hash do primeiro registro, bloco e horário originais. O contrato verificaria papéis, ordem temporal, igualdade de posição, menor margem, proteção contra repetição e expiração original. O estado manteria a separação entre auditoria e proteção de risco. Uma prova que chegue à finalidade após a expiração poderia demonstrar o fato passado, sem renovar a proteção.

[O modelo temporal](automation/audit/windows18.cjs) e os [testes](automation/test/live18.test.cjs) verificam inclusão tardia, epoch alterado, perda de canonicalidade, ordem de observação e saldo de tempo na finalidade. Essa proposta não garante proteção contínua durante atrasos longos. Exigiria análise de segurança, contrato separado e autorização de implantação. Nenhum contrato ou mecanismo atual de assinatura foi substituído.

## Mainnet e precompiles

ArbSys respondeu em Elysium com ArbOS 116, cadeia e altura compatíveis nas duas redes. O [guia de mercado](https://elysium.kinetiq.xyz/docs/hypercore-market-data.md) remete a um quickstart de EL1Read. Na conferência, a versão Markdown retornou 404 e o caminho HTML resolveu para a introdução. A [visão geral](https://elysium.kinetiq.xyz/docs/what-is-elysium.md) e o [guia de execução](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium.md) descrevem atualização posterior de ArbOS. Não encontrei na documentação, endereços publicados ou repositórios pesquisados uma combinação verificável de endereço, ABI, versão ativa e exemplo operacional de EL1Read ou ElysiumCoreWriter. Não houve tentativa especulativa de escrita. L1Read da HyperEVM está identificado como externo.

A consulta de mercado da Mainnet é independente dos contratos Balança. A observação Elysium foi no bloco 29.044.585, com âncora finalizada 29.031.106, ambos reconferidos pelo RPC público. Os [tokens oficiais](https://elysium.kinetiq.xyz/docs/contract-addresses.md) são WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65`. O ambiente de observação usa credencial separada para a Mainnet, com escopo de leitura próprio no coordenador. A Mainnet não utiliza o histórico D1 da Testnet.

O ensaio de oito operações em Anvil com Chain ID 99901 estimou 8.060.639 unidades de gas e consumiu 8.059.841. Ao preço observado de 500.150.000 wei por unidade, a estimativa equivale a 0,00403152859585 HYPE. É um cenário de custo. As identidades e os endereços implantados no laboratório são descartáveis. O [procedimento anterior](MULTICHAIN-1.7.md#roteiro-reproduzível-da-implantação-mainnet) e [o verificador](automation/readiness.cjs) permanecem aplicáveis. Antes de publicar contratos próprios, validar identidades administrativas exclusivas, parâmetros e nonce, estimar novamente, registrar o manifesto, conferir bytecode e papéis, isolar banco, Workers e signatários e obter autorização. Não há deployment público próprio confirmado nessa rede.

## Publicação e segurança

| Worker | Versão publicada | Situação |
| --- | --- | --- |
| balanca-automation-preview | `4f58caa5-6327-4df0-ba16-244ea2be887f` | Interface integrada, binding LIVE e D1 próprio |
| balanca-automation-testnet | `0c22dac9-6aec-4ce7-a6e3-93d37eb9e126` | Observador de leitura e alarmes existentes |
| balanca-witness-testnet | `7471cf28-910f-4b6b-968a-b29791915bf1` | Privado, versão e hash da Fase 1.7 preservados |
| balanca-reconciler-testnet | `2ac97412-3848-4563-a90a-602256484198` | Privado, versão e hash da Fase 1.7 preservados |
| balanca-wallet-review-preview | `f3ee2f09-de46-4238-8456-5212f89ce3d0` | [Original preservado](https://balanca-wallet-review-preview.julenosinger.workers.dev/) |

O D1 do aplicativo integrado é `38cdca82-1a76-4851-b4e3-6a9a2ad12b26`. O histórico operacional permanece no `balanca-automation-testnet-db`. O agendamento do preview é `2-59/5 * * * *`. O coordenador mantém `*/5 * * * *`, alarmes e bindings privados. A API pública não tem entrada para assinatura arbitrária. Os signatários permanecem sem workers.dev, URLs de preview ou cron. Não houve substituição de Secrets ou revisão ampla de tokens e permissões da conta.

O [estado operacional](https://balanca-automation-testnet.julenosinger.workers.dev/status) confirmou `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false`, `MAX_DAILY_WRITES=0`, assinatura desabilitada e D1 `stopped=1`. O controle de emergência separado estava em 0. O último erro de simulação registrado era `RPC_THROTTLED`, com circuit breaker posteriormente fechado. A atividade do observador não constitui operação financeira.

Comparei SHA-256 dos módulos recuperados da Cloudflare com os dois builds publicados. O preview corresponde a `e71bbe637fd407ccf0698d140674b4c51fcbd99fd7361320a08e75b9b88e5baf` e o coordenador a `57ec87044cac6ffa691d7f7ce36b1a0f8daa7d7b01bb6d4a67b6db64de9b4f79`. Baixei a raiz e os seis arquivos JS alterados ou gerados que o aplicativo serve, com igualdade de bytes. Os signatários mantêm os artefatos existentes de 1.7. Não foram publicados os builds locais dos signatários.

## Testes

| Verificação | Baseline | Resultado final |
| --- | ---: | ---: |
| Node do aplicativo | 254 | 254 |
| Node de automação | 217 | 239 |
| Total Node | 471 | 493 |
| Suítes anteriores de navegador | 10 | 10 |
| Capturas de referência | 128 | 128 idênticas |
| Capturas reais adicionais | — | 16 sem estouro horizontal |

As [comparações visuais](automation/test/visual.py) usam o mesmo cenário, relógio e provedor controlados, incluindo carteiras e modais. Verificam pixels e geometria em 1920×1080, 1440×900, 768×1024 e 390×844. Não mascaram áreas com valores. O [teste adicional](automation/test/live-preview.py) utiliza o preview publicado, sem congelar a hora e sem interceptar os dados. Neste ambiente o Chromium precisou aceitar o certificado do proxy. O download HTTPS separado dos arquivos e a inspeção da versão Cloudflare ancoram a integridade dos artefatos. Os dados variáveis não fazem parte da comparação de pixels.

No teste publicado, cinco respostas da API de mercado tiveram HTTP 200. A consulta de carteira testou um endereço público, sem assumir que pertença à mesma pessoa nas duas redes. Gateway, HyperCore, HyperEVM e Arc responderam pelo Worker. A leitura de Elysium teve HTTP 503 nas duas seleções nessa execução e foi recuperada diretamente pelo navegador. Os seis campos de saldo foram preenchidos nas duas redes. Essa rota secundária depende da disponibilidade do RPC público e do acesso pelo navegador. Não houve erro de página. O serviço não oferece garantia de disponibilidade contínua.

Os testes de laboratório incluíram workerd, D1, concorrência, autorização por função, rotação local, recuperação de recibos, falhas antes e após envio, expiração, parada, seis pares em 1.500 segundos de relógio do Anvil e um ciclo de observação zerada nos ensaios de reconciliação. Os pares controlados foram exercitados em redes locais com IDs 99801 e 99901. Nenhuma chave privada real foi utilizada em testes automatizados.

### Reprodução

Usar o conjunto de ferramentas do repositório, Node 24, Chromium, Playwright e Anvil para os cenários locais. A referência visual usa o mesmo arquivo de captura de RPC e o mesmo manifesto em ambas as execuções. Os ensaios de implantação exigem Anvil local descartável. Não encaminhar essas rotinas a uma rede pública.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
for suite in *.browser.py; do python "$suite" || exit 1; done
python automation/test/visual.py ../visual-18 ../reference
python automation/test/live-preview.py ../public-18
node worker/local-check.cjs
node vault/verify.cjs
node vault/bundle-reader.cjs
node worker/build.cjs > ../preview-18.js
node automation/build.cjs ../observer-18 --post-rotation-readonly
node automation/test/runtime.cjs ../observer-18
sha256sum ../preview-18.js ../observer-18/coordinator.mjs
git diff --check e1470aa48cf0c0af3f393fb81b723119cd5f440a
```

O HTML, os estilos, os contratos, os ABIs e a implementação do modal de revisão não mudaram. A lógica de integração reside em `monitor.js`, `unified-balance.js`, `balances/`, `multi/view.js`, `vault/dashboard.cjs`, `vault/forge-ui.cjs` e os módulos `vault/live-*`. O bundle `vault/forge-reader.js` foi regenerado. A inspeção do diff verificou padrões de credenciais, escopo e hashes.

## Retorno seguro

1. Manter escrita desabilitada e verificar a ausência de operações abertas. Suspender o cron novo de indexação no preview integrado se houver falha.
2. Restaurar a versão anterior `38072f87-2c3d-41c9-b99e-c04ffc7ce3fc` somente em `balanca-automation-preview`. A versão inicial não tinha cron. Preservar o D1, o manifesto e o histórico.
3. Se necessário, restaurar `0dae58bd-b433-46b8-b99c-81d72babb5e9` em `balanca-automation-testnet` mantendo os Secrets, D1, namespace e alarmes. Não excluir instâncias, apagar nonces ou reverter a rotação.
4. Revalidar controles, hashes, bindings e cursores. O [procedimento de emergência](AUTOMATION-ROLLBACK.md) continua aplicável. Uma interrupção impede novas operações e não desfaz uma transação já incluída.

Não há pedido de assinatura nesta entrega. Uma janela favorável futura precisa de novas evidências, identidade e simulação dos dois papéis, margem compatível com o escopo, orçamento e prazo específicos, além de nova autorização do proprietário. A operação recorrente, a abertura do mercado e o hedge financeiro permanecem fora do escopo autorizado.
