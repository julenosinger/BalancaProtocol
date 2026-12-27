# PROMMX 2.3.10 · Publicação paralela na Elysium Mainnet

27 de dezembro de 2026 · Rede 99901 · [Swap](https://prommx-2310-preview.julenosinger.workers.dev/) · [Liquidity](https://prommx-2310-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [2.3.9 preservada](https://prommx-swap.julenosinger.workers.dev/)

## O que está disponível

A versão paralela usa a fila e o executor da 2.3.9 por Service Binding. O cliente tem acesso à rota financeira de intents. O Worker público não mantém chaves nem um segundo processo de assinatura. As consultas e a revisão desta fase usaram dados reais. Nenhum swap, depósito, aprovação, wrap, saque, financiamento ou reciclagem foi enviado pela equipe nesta fase. Os três recibos conciliados são da 2.3.9.

O Swap continua aceitando carteiras compatíveis sem lista de acesso por endereço. As verificações de conta, rede, saldo, allowance, preço V5, assinaturas, liquidez e limites permanecem. A revisão separa o débito negociado, a taxa da pool, a remuneração do executor, o gas que ele paga, a diferença para o livro e os limites econômicos. O histórico de swaps em Activity reconstrói o recibo com dois provedores e distingue gas do executor de gas de aprovação.

## Liquidez na prática

Abra **Liquidity → Add Liquidity**. Os campos aceitam ponto ou vírgula, em WHYPE com 18 casas e USDC com 6. Para reservas positivas, a sugestão do segundo ativo é o teto inteiro do valor digitado multiplicado pela reserva do outro ativo e dividido pela reserva do ativo editado, em unidades mínimas. A referência de USD usa o preço de mercado disponível e explicita a aproximação de 1 USDC por dólar. A sugestão de depósito usa as reservas contábeis excluindo taxas.

No bloco 32.420.758, o V5 registrou 0,00991652186779752 WHYPE e 0,707633 USDC em reservas. A entrada de 0,001 WHYPE correspondeu a **0,071359 USDC**. MAX considera os saldos dos dois ativos, capacidade e limites de estoque e exposição. Com as reservas zeradas de um dos lados, o aplicativo solicita entradas independentes e desativa o MAX proporcional. Não há wrap implícito.

**Somente a Treasury pode depositar e retirar pelo V5 atual.** A prévia mostra a conta limitante e as razões de bloqueio. A proporção é uma ajuda de preenchimento. O contrato não exige proporção específica, não emite cotas nem oferece uma função de depósito bilateral atômico. A primeira confirmação deposita WHYPE. A de USDC é separada, com aprovação quando insuficiente, nova leitura e simulação. A segunda etapa exige a verificação da primeira. Se o usuário parar ou a segunda etapa falhar, o primeiro depósito continua válido. Conferir Activity e o recibo correspondente antes de qualquer decisão. Não repetir o primeiro depósito. O caminho por ativo permanece disponível. A retirada continua por ativo, limitada pelo disponível e pelo estoque mínimo, sem uma promessa de resgate bilateral.

## Integridade da publicação

| Item | Referência |
|---|---|
| Base imutável | [291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f](https://github.com/julenosinger/BalancaProtocol/commit/291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f) |
| Código no ar | [83dd983bc100b6064ded06291a7297933f27a78f](https://github.com/julenosinger/BalancaProtocol/commit/83dd983bc100b6064ded06291a7297933f27a78f) |
| Worker 2.3.10 | 874341a0-9b8e-45fa-ac24-60e0f7644c93 |
| Deployment 2.3.10 | d18237aa-0145-4d90-8bcb-19327496c5cb |
| Publicado em UTC | 2026-12-27T17:40:12.432692Z |
| SHA-256 do cliente | 3cdfdfcdd1e687f618e323ffef815333ade567781f868b3b7fa60d864a17cfbe |
| SHA-256 da entrada | 9539614d167559f131085b68c6d0bfef475ce07fd8c21da24c991b217df81fd6 |
| Worker 2.3.9 | 63e57641-c2e4-4f9a-ac72-3d79c8dd7307 |
| Executor compartilhado | 23055651-0158-4566-9d05-128181d64d0f |

A leitura de volta comparou os dois módulos com a compilação. As versões, endereços públicos e vínculos sanitizados dos 11 serviços protegidos permaneceram iguais. A base e main continuaram em 291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f e c13b7aaad84aa97a4abfe9ce69c70b7058310cbc. Os dados estão em [baseline.json](baseline.json) e [evidence.json](evidence.json). O empacotamento não contém credenciais ou material privado de assinatura.

[Auditoria de leitura em dois RPCs](https://github.com/julenosinger/BalancaProtocol/actions/runs/52145354624) · [Compilação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52146462944) · [Recuperação](RECOVERY.md)

Kinetiq e dRPC concordaram no mesmo bloco e no mesmo hash. A rotina conferiu dez códigos, o ABI usado para decodificar a execução, tokens e implementações, decimais, mandatos, endereços de papéis, provedores de prova e o executor sem bytecode. O contrato de liquidação aponta para o Trader e para o AMM informados. O estado on-chain indicava 11,80 USDC de margem diante de um piso de 10 USDC, com leituras de margem e posição marcadas como antigas. Elas não autorizam uma execução presente. A validação financeira exige dados e quatro provas frescas. Não houve nova coleta assinada ou alteração dos cinco serviços de coordenação e prova.

## Economia verificada

[Compra de referência](https://elysium.kinetiq.xyz/tx/0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b) · bloco 32.412.105 · último bloco finalizado comum na checagem 32.419.545. A auditoria comparou bloco, recibo, remetente, contrato, digest, limites, quatro atestações, eventos Settled, Swap, AtomicTrade, transferências e variações de saldos.

| Componente | Quantidade |
|---|---:|
| Limite assinado | 0,059805 USDC |
| Devolução | 0,000030 USDC |
| Débito efetivo | 0,059775 USDC |
| Entrada no AMM, já com a taxa da pool | 0,005875 USDC |
| Taxa da pool incluída | 0,000006 USDC |
| Remuneração do executor | 0,053900 USDC, 90,17% |
| Crédito | 0,00008347813220248 WHYPE |
| Gas pago pelo executor | 751.007 unidades, 0,000376254507 HYPE |

**A remuneração da compra não caiu na amostra.** A compra pública consultada estimou 0,000498570111 HYPE de gas. Pelos limites autorizados de conversão, um lote de 0,32 USDC precisa render pelo menos 0,0038 WHYPE e gastar no máximo 0,00084 HYPE. Sob essas premissas sobram 0,00296 HYPE. Dividir o gas estimado por esse líquido e multiplicar por 0,32, arredondando para cima a seis casas, exige 0,053900 USDC. Apenas com o gas já conhecido da compra histórica a conta daria 0,040677 USDC. O equivalente de gas a preço da negociação seria 0,026452 USDC, sem custos de reciclagem. Nenhum dos dois valores retrospectivos constitui uma oferta executável.

O preço aceito vem do executor compartilhado, que também valida a cobertura antes de transmitir. A margem de gas para inclusão não é adicionada ao débito como segunda taxa. Uma tarifa menor exige nova previsão aceita pelo mesmo executor e cobertura comprovada, inclusive na reciclagem. A interface alerta quando a taxa passa de 20% do total. Com 0,053900 USDC, 20% correspondem a um débito total de 0,269500 USDC. Essa referência informativa não impõe mínimo de ordem nem assegura liquidez.

A [venda](https://elysium.kinetiq.xyz/tx/0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25), a [compra anterior](https://elysium.kinetiq.xyz/tx/0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8) e a compra de referência consumiram juntas 0,001270250931 HYPE. Do saldo inicial de 0,004 HYPE restavam 0,002729749069 HYPE, suficientes para três liquidações no teto de 0,00071994 HYPE sem outras saídas. Receitas observadas de 0,000686034474 WHYPE e 0,108360 USDC. Faltavam 0,211640 USDC em taxas para completar o lote. Não há prova de autossustentabilidade contínua. O limite por liquidação é de 1.420.000 unidades a 0,507 gwei. A verificação do pacote recalcula o saldo e os custos em inteiros.

## Tempos no endereço publicado

Chrome em runner Linux do GitHub Actions. Tempos em milissegundos, posição de percentil arredondada para cima somente entre as amostras com resposta. Falhas permanecem no denominador da coluna de tentativas. São séries curtas com pouca precisão para as caudas.

| Etapa | Tentativas | Falhas | p50 | p95 | p99 | Meta p95 |
|---|---:|---:|---:|---:|---:|---:|
| Dois saldos por dois RPCs | 6 | 0 | 472 | 477 | 477 | 1000 |
| Primeira entrada de cada aba | 6 | 1 | 1743 | 2045 | 2045 | 1000 |
| Todas as edições seguintes | 12 | 1 | 1 | 1 | 1 | — |
| Edição sem nova leitura de tarifa concluída | 11 | 0 | 1 | 1 | 1 | 100 |
| Abrir revisão com adaptador de leitura | 2 | 0 | 464 | 539 | 539 | 1000 |
| Cálculo bilateral em 1440 px | 100 | 0 | 0.1 | 0.3 | 0.5 | 200 |
| Cálculo bilateral em 768 px | 100 | 0 | 0.2 | 0.4 | 0.6 | 200 |
| Cálculo bilateral em 390 px | 100 | 0 | 0.2 | 0.3 | 0.6 | 200 |

Os tempos do cálculo são do evento até a atualização do outro campo, sem a espera da leitura inicial. As medições de saldos usam Kinetiq e PublicNode no navegador, sem o tempo humano de conexão nem uma medida da pintura do saldo. A primeira cotação parte da entrada de 0,002 WHYPE assim que o campo aparece em uma nova aba. O serviço remoto pode estar aquecido. O tempo de revisão vai até a exibição dos custos na janela de aprovação. Os perfis Rabby e MetaMask de leitura confirmaram o MAX de 0,000113965526 WHYPE e 0,008133 USDC, cancelamento, troca de conta e rede e reconexão. Nenhuma solicitação de assinatura ou envio foi feita ao adaptador.

**A meta da primeira cotação permanece aberta.** Quatro das cinco primeiras cotações que retornaram ultrapassaram um segundo. Na janela de 390 px duas entradas ficaram sem resposta válida por mais de oito segundos. A telemetria registrou o serviço de tarifas retornando 409 BUSY e UNAVAILABLE. A entrada seguinte recebeu preço válido. A categoria pública não identifica a causa privada específica da segunda recusa. Consultar as métricas internas da geração da oferta e do fornecedor de mercado durante a janela, sem substituir provas nem relaxar a validade. A aprovação do job de telemetria comprova a coleta, não o alcance das metas.

As três operações verificadas aparecem uma vez cada em Activity, com hash, bloco, horário, custo da rede e taxas. Não há nova amostra de consentimento, provas, assinatura real, transmissão, inclusão ou finalidade iniciada pela 2.3.10. A referência 2.3.9, com duas liquidações, registrou p95 de 6.627 ms para provas, 277 ms até iniciar o envio após as provas, 1.714 ms entre o início do envio e a inclusão, 10.605 ms do consentimento à inclusão e 2.781.111 ms da inclusão à finalidade. Não há evidência para atribuir melhoria dessas etapas à prévia.

## Regressões e recuperação

| Escopo | Referência | Compilação publicada |
|---|---:|---:|
| Node | 1.266 | 1.299, nenhuma falha ou omissão |
| Foundry | 147 | 135 de V5 e 12 de participação |
| Casos de fuzzing | 2.048 | 2.048 |
| Chamadas de invariantes | 4.096 | 4.096 |
| UX histórica | 60 imagens | 60 idênticas byte a byte |
| Testes históricos de navegador | 8 de 9 | 9 de 9 |

[Baseline reexecutada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52142940859) · [Suíte da revisão publicada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52146462867) · [Navegador público](https://github.com/julenosinger/BalancaProtocol/actions/runs/52146628360)

O job de verificação instalou dependências com npm ci, reconstruiu o bundle, executou ESLint em 18 arquivos e checkJs do TypeScript em dois módulos, reproduziu 82 leituras históricas de V4 e executou os testes de contratos, recuperação, autorização e concorrência. As imagens históricas cobrem cinco painéis, três temas e larguras de 390, 768, 1.440 e 1.920 pixels. Os novos formulários foram verificados separadamente em 390, 768 e 1.440 pixels, com capturas em três temas. O cliente mantém inglês por padrão e português opcional.

O teste margin237 pressupunha que a conta continuaria sem cadastro. A condição antiga agora usa uma resposta determinística, preservando a asserção. O teste independente margin-registered239 continua consultando a integração publicada. Os novos casos cobrem cadastro, ausência de cadastro, margem suficiente, margem insuficiente, divergência e indisponibilidade nas duas redes. O teste fee-proof do ambiente histórico encontrou respostas HTTP 409 na etapa 6 em rodadas intermediárias. A checagem recusou a evidência e não enviou uma transação. A execução final dos nove cenários passou com a verificação original de taxas. A dependência externa pode voltar a divergir.

O histórico de desenvolvimento inclui a correção do seletor original de valor em Add Liquidity, a separação da leitura de Activity do estado da cotação e o tratamento de indisponibilidade da fonte. Na [amostra de concorrência anterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52146071276), duas de 18 janelas ficaram sem preço e ocorreram respostas 409 e 429. A versão final eliminou a consulta duplicada na entrada HTML. Mantém uma leitura antecipada no navegador, reaproveita apenas dados válidos e agrupa consultas pendentes. Os saldos de liquidez em um mesmo bloco são compartilhados por conta e ativo. O Worker só repete uma leitura pública de taxa em condições transitórias conhecidas. O cliente respeita uma pausa por saturação, com uma única atualização adiada da indicação visível. Não há repetição automática do envio da ordem. A validade da oferta também é conferida antes de solicitar uma assinatura. Uma resposta 200 incompleta não basta para indicar disponibilidade.

Não houve avaliação profissional externa, teste financeiro novo, nem medição de uma extensão real ou da geração de quatro provas nesta revisão. Os testes de ECDSA e ERC-1271 incluíram contratos de teste, assinaturas válidas e inválidas, cancelamento e limites. As verificações de navegador usaram adaptadores de leitura com eventos EIP-1193. As revisões foram canceladas antes da assinatura. O resultado não certifica todas as versões de extensões ou smart wallets.

Se houver falha, interromper somente o endereço paralelo, manter o executor e a fila existentes e usar o [procedimento de recuperação](RECOVERY.md). Reconciliar o estado por hash, conta, nonce, recibo e bloco canônico antes de retomar. Uma segunda etapa de depósito pendente não anula a primeira. Em caso de divergência entre fontes, preservar o bloqueio. Não reenviar operações de resultado incerto.

### Reprodução

Em checkout do commit do aplicativo, usar Node 24 e os parâmetros de [build](../../.github/workflows/build2310.yml) e [verificação](../../.github/workflows/verify2310.yml). O arquivo de evidências traz também o código público modificado no diretório raiz do ZIP de fontes, o relatório de leitura da Mainnet, os resultados do navegador e os hashes SHA-256. Para conferir o arquivo já extraído, executar na raiz do pacote.

```sh
sha256sum -c SHA256SUMS
node reconcile.cjs .
```

As marcas de rede HyperEVM e de USDC foram extraídas de [Web3Icons](https://github.com/0xa3k5/web3icons), sob [licença MIT](WEB3ICONS-LICENCE.txt). A marca de rede identifica visualmente WHYPE. A identidade do ativo é confirmada por endereço, código e decimais.
