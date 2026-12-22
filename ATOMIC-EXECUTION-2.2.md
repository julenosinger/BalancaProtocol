# Balança Protocol · execução atômica 2.2

**22/12/2026 · Resultado parcial.** A V5 executou posição, preços e swap na mesma transação em Anvil, com as quatro assinaturas. Na Elysium pública foram feitas apenas leituras. Recomendo a V5 como candidata ao próximo piloto isolado e sem capital. Não recomendo implantar o V4 com espera de finalidade entre as etapas, nem liberar a V5 para operação financeira neste estado.

[Auditoria de engenharia](CONTRACT-EVOLUTION-AUDIT.md) · [Evidências](automation/evidence/phase22.json) · [Base 2.1](https://github.com/julenosinger/BalancaProtocol/commit/ee672cc7b03bd4227bdd4a13efd15598d5c0a305) · [Código validado](https://github.com/julenosinger/BalancaProtocol/commit/3816909496cbc48492c8a14ede2394bb55039ecc)

| Resultado | Comprovação |
|---|---|
| Contratos V4 Testnet | Preservados. Reserva contábil e saldo físico coincidem. Não houve atualização de papéis, retirada, depósito, aprovação ou migração |
| V5 em laboratório | Duas cadeias locais descartáveis com IDs 99801 e 99901. Oito passos verificados um por um, duas direções de negociação e reversão de cadeia local |
| Infraestrutura | Somente balanca-automation-preview foi atualizado. O aplicativo continua usando V4. Nenhum serviço privado foi alterado, nenhuma nova chave ou infraestrutura foi criada |
| Elysium pública | ArbSys, reservas, preços, cotações, recibos de terceiros, tags e tokens consultados. A leitura na borda sofreu limitação real de frequência |
| Execução pública V5 | Zero implantações, assinaturas, transações, swaps ou reconciliações. Gasto público desta fase igual a 0 HYPE. Sem autorização de implantação ou capital |

## O que mudou na execução

A nova rota `swapAtomic` verifica duas provas de posição e duas de preço, reconcilia, atualiza a referência e o mercado e liquida pelos controles de risco do V4 em uma única inclusão. A alternativa `reconcileAtomic` registra só a posição e a margem. As duas leituras de posição continuam ordenadas em blocos HyperEVM distintos. Falha na última transferência desfaz inclusive o consumo das provas. A aprovação ERC-20, quando necessária, continua sendo uma ação separada. Uma reconciliação não executa uma ordem de hedge.

A V5 elimina a espera entre **mutações intermediárias**. Ainda é preciso incluir o pacote enquanto todos os dados são válidos, aguardar a finalidade do resultado e bloquear qualquer ação dependente em caso de divergência. O piloto não demonstra que quatro signatários privados e uma carteira humana consigam concluir o caminho público antes do vencimento.

## Evidência pública

### Testnet V4

Leituras diretas nos blocos 37.640.188 e [37.642.240](https://testnet.elysium.kinetiq.xyz/block/37642240), com reconsulta do hash e do bloco pai. Uma conferência posterior repetiu as chamadas de `ledger` e `balanceOf` no bloco 37.642.240, com `finalized` em 37.642.967. O hash da inclusão verificada era `0xec69c5f1ce426a12b6951e6f3962c111de3f9f5d50166c7f87aeb9daa44fbe33`. Essa verificação corresponde à visão do RPC consultado.

| Ativo | Contrato | Reserva em unidades atômicas | Saldo do AMM | Comprometido / hedge / taxas |
|---|---|---:|---:|---:|
| WHYPE | `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234` | 4000000000000000 | 0,004 WHYPE | 0 / 0 / 0 |
| USDC | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` | 5000000 | 5 USDC | 0 / 0 / 0 |

- AMM `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8`, mandato `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC`, mercado aberto, revisão 10. Na amostra autenticada, sequência 2, Operator revogado, preço de referência, tempo, profundidade e dados de mercado no contrato zerados. A posição contratual estava sem atualidade.
- A cotação para 0,0005 WHYPE revertia com `Error("stale")`, seletor `0x08c379a0`, nos blocos 37.640.023 (venda) e 37.641.322 (compra). Calldata e respostas estão em `publicReads.market.testnet`. No preview as duas telas apontaram o mesmo impedimento nos blocos 37.642.780 e 37.642.801.
- HYPE Testnet na rede 998, índice 135 e duas casas de tamanho. Na primeira amostra Info e L1Read observaram mark 77,502 e oracle 110, com bid 46,967 e ask 95,676. Em outra leitura, ambos observaram 69,04 e 110, diferença de aproximadamente 37,24%. A divergência já existia antes da conversão para micro-USDC. O limite do contrato continua em 1%. O livro muito aberto é compatível com um mercado de teste pouco líquido. Não há evidência suficiente para atribuir a causa exata à atualização interna do oráculo.
- A conta dedicada apresentava posição e margem livre zero, sem ordens abertas ou fills nas 24 horas consultadas. O mínimo é 10 USDC. Com base na posição externa, o inventário expõe a pool a +0,004 HYPE. A distância para a meta de 1 é −0,996 WHYPE. O desvio da meta não representa um short. A venda de WHYPE à pool acrescentaria exposição, enquanto a compra reduziria. Nenhum dos sentidos tem hoje uma cotação utilizável na amostra.
- Mainnet em HyperEVM 999, índice 159. Info e L1Read retornaram mark 66,15 e oracle 66,1488 na primeira coleta. Outra consulta falhou por limitação de frequência do livro e contexto. Uma leitura seguinte obteve 66,0436 / 66,05 em Info e 66,0462 / 66,0525 em L1Read. A qualidade da amostra não confere autorização nem prova que exista uma pool Balança nessa rede. Nenhum valor cruzou ambientes.

### Inclusão e finalidade medidas separadamente

Acompanhamos duas transações comuns de terceiros, escolhidas no bloco mais recente pela rota pública. A descoberta registrou hash, bloco e hora local de resposta. Os ciclos seguintes conferiram status, vínculo do recibo, bloco canônico e presença do hash. Leituras complementares do motor 2.2 validaram também o índice da transação e os hashes das tags por número. Os relógios são de observação. Não vimos a transmissão original, portanto o intervalo transmissão → inclusão é desconhecido. A duração da chamada RPC não é o tempo de inclusão.

| Rede e transação alheia ao protocolo | Inclusão vista em UTC | Ciclos na série | Última leitura abaixo do bloco | Primeira leitura cobrindo o bloco |
|---|---|---:|---:|---:|
| [Testnet 37.639.948](https://testnet.elysium.kinetiq.xyz/tx/0xdb5bcc9670894828a60a00148f8c488ec4e636d7626949bbc5aa53890322d15e) | 10:38:43.828 | 42 | +665,172 s | +681,945 s |
| [Mainnet 29.337.699](https://elysium.kinetiq.xyz/tx/0x49a711bac2f3eba1ac592c2c2b7949bb322b2c3833a2c97fdd9be3758c7f8705) | 10:38:44.610 | 98 | +1.684,432 s | +1.702,524 s |

Na Mainnet a reconsulta direta paralela viu a primeira cobertura em +1.698,558 s, cerca de 28 min e 19 s. O RPC passou de 29.336.205 a 29.348.880 nas duas tags. Na Testnet a primeira cobertura ocorreu em 11 min e 22 s. Logo em seguida, safe e finalized recuaram de 37.641.203 para 37.639.372 e voltaram. O recibo permaneceu na mesma cadeia nas 41 verificações da Testnet e 97 da Mainnet. Não há prova de reorganização pública. Houve uma inconsistência observável entre respostas. Em cada rede três consultas posteriores consecutivas por número confirmaram o bloco coberto. Uma sessão nova não libera uma operação em quarentena.

A [documentação da Elysium](https://elysium.kinetiq.xyz/docs/blocks-fees-and-ordering.md) descreve remessas de lotes em torno de 15 minutos. Duas amostras não medem uma distribuição da rede. Bastam, contudo, para descartar a dependência de finalidade consistente em até 30 ou 300 s. A atomicidade não acelera o L2.

### Tratamento de falhas

[finality.cjs](automation/v5/finality.cjs) diferencia transmissão, inclusão, bloco canônico, duas confirmações contando a inclusão, safe e finalized. Só um recibo de sucesso canônico com finalidade aceita pode liquidar a etapa. O status de reversão pode ser finalizado sem representar sucesso. Recibo ausente depois da inclusão exige recuperação. Troca de hash ou retrocesso da tag exige investigação. Não há reenvio. Uma verificação de implantação exige duas leituras de provedores distintos com o mesmo hash canônico.

[pool.cjs](automation/v5/pool.cjs) limita métodos, compartilha consultas simultâneas por chave e controla falhas, espera exponencial, Retry-After e tempo máximo por provedor. Um poll troca a visão inteira, sem combinar partes de cadeias ou provedores. [O preview](worker/atomic.mjs) aceita somente GET, rede exata e dois exemplos fixos. O orçamento por instância e rede é de 16 métodos RPC diretos por minuto, com intervalo de 30 s e timeout de 19 s. Não é um limite global entre isolados. A leitura antiga fica identificada como histórica. Blocos com idade de 15 s ou mais ou adiantamento acima de 1,5 s não autorizam a execução.

A rota pública na borda recebeu `RPC_THROTTLED`. O binding autenticado entregou apenas cabeçalhos com `STALE_BLOCK`. A resposta HTTP 200 incluiu `historical=true`, `scope=HEADERS_ONLY` e recibo nulo. A [reconsulta direta](automation/v5/recheck.cjs) refez a leitura inteira por outra rota de rede. As chamadas vencedoras levaram 5.213 e 3.792 ms na Testnet, 6.554 e 3.314 ms na Mainnet. A primeira leitura Mainnet estava apenas confirmada e a segunda alcançou finalized. O provedor de origem é o mesmo, por isso `quorum=false`. O caminho direto funcionou nas quatro leituras. A disponibilidade de recibos diretamente na borda permanece degradada.

## Comparação controlada

Anvil 1.7.1 com contas descartáveis, tokens de teste, ArbSys local, preço de 65 USDC, margem de 10 USDC, posição inicial zero e tamanho de 0,0005 WHYPE. Cada versão começou da mesma imagem da cadeia. A compra ocorreu primeiro. Os tempos totais medem os caminhos locais do laboratório, incluindo assinatura e simulação no caminho V5, uma espera introduzida de 120 ms na mineração do swap e validações diferentes em cada fluxo. Não foram instrumentados intervalos individuais de cada assinatura. O V4 não esperou finalidade intermediária no ensaio. Nenhum desses tempos prevê o tempo de uma carteira pública.

| Ensaio 99901 local | V4 | V5 |
|---|---:|---:|
| Gas de criação e configuração, 8 ações | 8.059.817 | 10.446.012 |
| Custo modelado a 0,5 gwei, HYPE | 0,0040299085 | 0,005223006 |
| Transações por swap com novas provas, sem aprovação | 5 | 1 |
| Gas do fluxo de compra de WHYPE | 873.297 | 751.711 |
| Gas do fluxo de venda de WHYPE | 649.694 | 482.416 |
| Tempo total compra / venda, ms | 154 / 154 | 228 / 173 |
| Envio até recibo do swap local, ms | 129 / 130 | 134 / 131 |

A criação custou 29,6% mais gas. Os caminhos de compra e venda custaram 13,9% e 25,7% menos gas nas condições acima. O primeiro uso e o estado já inicializado alteram a comparação. O usuário que transmite a V5 assume o custo conjunto, diferente do custo dividido no V4. Ao preço de gas observado na inspeção de Mainnet, a V5 custaria 0,0003758555 e 0,000241208 HYPE por fluxo. O preço era 500.000.000 wei às 11:08:13 UTC. Nenhuma estimativa inclui aprovação, depósito, financiamento de margem ou prêmio de inclusão.

No Anvil 99801, compra e venda consumiram 751.701 e 482.389 gas na V5 e levaram 204 e 184 ms. O V4 consumiu 873.297 e 649.694, em 151 ms cada. A criação V5 a 0,1 gwei corresponderia a 0,0010446012 HYPE. Os hashes e os blocos locais constam exclusivamente na seção `localOnly` do JSON.

Nos dois ambientes, a compra debitou 0,032888 USDC e entregou 0,0005 WHYPE. A venda devolveu 0,032437 USDC. Cada taxa foi de 33 micro-USDC. Os eventos, as reservas e as sequências 1 → 2 → 3 coincidiram com o V4. O laboratório removeu intencionalmente o bloco da segunda negociação. O diário detectou `REORG`, a sequência voltou a 2, o nonce a 1 e o inventário a 0,0035 WHYPE, sem reenvio.

## Como reproduzir

Executar na raiz em um checkout limpo. Ferramentas usadas foram Node 24.24.0, Forge e Anvil 1.7.1, solc 0.8.30, Miniflare 4.20260730.0, Playwright, Pillow e Chromium. As dependências do cofre são as registradas no lockfile. O diretório gerado e os artefatos Forge ficam fora do Git. O solc Linux utilizado tem SHA-256 `f3e987dc6ecebd4bd350c48edcbc320b46cf9e3109bd3fc3d88f1acaf4c428f7`.

```sh
npm ci --prefix vault
node automation/v5/derive.cjs
(cd automation/v5 && forge test --use 0.8.30 && forge build --skip test --sizes --use 0.8.30)
node --test automation/test/*.test.cjs
node worker/build.cjs > ../balanca-preview.mjs
sha256sum ../balanca-preview.mjs
node automation/test/atomic-runtime22.cjs ../balanca-preview.mjs
```

Para reproduzir os recibos, iniciar um Anvil **novo**, sem fork e sem carteira real. A execução exige bloco inicial zero. Usar dois terminais, encerrando a instância após cada ambiente. A opção de contas aleatórias não deve ser substituída por chaves de produção.

```sh
anvil --silent --host 127.0.0.1 --port 18682 --chain-id 99801 --mnemonic-random 12
```

```sh
node automation/v5/lab.cjs testnet > ../lab22-testnet.json
```

Repetir com 99901 em vez de 99801 e `node automation/v5/lab.cjs mainnet > ../lab22-mainnet.json`. Os valores absolutos de gas podem variar com as contas descartáveis, timestamps e bytes das assinaturas. As duas funções de leitura do Anvil acessam a mesma instância para testar o fluxo, sem independência de provedor.

Para leituras públicas, sem chaves, substituir o ambiente por testnet ou mainnet. `watch.cjs` sem hash seleciona outra operação de rede. Com hash explícito, revalida o estado disponível hoje sem reconstruir o relógio histórico.

```sh
node automation/v5/probe.cjs testnet
node automation/v5/probe.cjs mainnet
node automation/v5/recheck.cjs mainnet
node automation/v5/watch.cjs testnet 0xdb5bcc9670894828a60a00148f8c488ec4e636d7626949bbc5aa53890322d15e 3
node automation/v5/watch.cjs mainnet 0x49a711bac2f3eba1ac592c2c2b7949bb322b2c3833a2c97fdd9be3758c7f8705 3
node automation/audit/launch19.cjs mainnet inspect
```

### Regressões

| Grupo | Antes | Depois |
|---|---:|---:|
| Aplicativo Node com replay | 254 | 254 |
| Automação Node | 327 | 372 |
| Total Node | 581 | 626 |
| Suítes de navegador | 10 | 10 |
| Capturas e comparação | 128 de referência | 128 idênticas |
| Foundry V5 | Não se aplica | 35, sem falhas ou testes ignorados |

O conjunto Foundry inclui três testes de fuzz com 256 entradas cada e uma campanha de invariantes com 64 sequências de 32 chamadas. Foram 2.048 chamadas, nenhuma reversão ou descarte no handler. Os avisos do Forge sobre métodos opcionais de seleção de alvos não impediram a campanha. O alvo foi `Actor.step`. Os atrasos de 5, 10, 15, 30, 45 e 60 minutos foram testados em relógio controlado. Os testes também verificam fraude de domínio, duplicidade, prova vencida, slippage, livro, exposição, margem, volume, pausa, falha da última transferência, recuperação e segregação de rede.

As dez suítes foram environments, execution, hardening, live, multi, position, reserve, review, unified e verify. A comparação usou 1920 × 1080, 1440 × 900, 768 × 1024 e 390 × 844 em dark e light. Nenhum pixel ou região foi mascarado. As oito telas de Trading também ficaram idênticas. A validação adicional do preview usou as leituras reais do aplicativo e um provedor de carteira de teste limitado a endereço público e rede, oito verificações de largura e 12 combinações no assistente com identidades fictícias. Não houve assinatura.

Como na [fase anterior](MAINNET-ACTIVATION-2.1.md), as variáveis `BALANCA_MANIFEST`, `RPC_CAPTURE` e `CHROME` devem apontar para o export, a captura de replay e o navegador. Os dois primeiros arquivos de teste são privados e ficam fora do Git. Use o mesmo ambiente nos dois checkouts. Para estabilizar a referência histórica, o replay usou o bloco 37.512.000, com o bloco mais antigo 37.511.800 como limite conservador da fixture de finalidade. Esse mapeamento não é uma medição de finalidade. O replay tem SHA-256 `eebfa466e4553522181fa28b64ce014b6b07bf73811467ff95c1769f7a770be2` e o export `6adaf49f2da63b7c947ef8a8f70923e13b3387de945bbb60671fb85c64c9af77`.

```sh
node --test *.test.cjs vault/replay.test.cjs
for f in *.browser.py
do
  python "$f" || exit 1
done
# Na árvore da referência ee672cc
python automation/test/visual.py /tmp/before22
# Na árvore da fase 2.2
python automation/test/visual.py /tmp/after22 /tmp/before22
python automation/test/compare20.py /tmp/before22 /tmp/after22 /tmp/comparisons22.json
node automation/test/activation-runtime21.cjs ../services22
node automation/test/oracle-runtime20.cjs ../oracle22
python automation/test/setup21.py
python automation/test/market-preview20.py ../public22
```

Também passaram as integrações V4 de depósito, saque, wrap, aprovação exata, pausa, retomada, swaps, reconciliação manual, seis pares sucessivos, reinício, recuperação por hash e alarmes duplicados. O ensaio workerd com D1, DO e dois serviços privados recuperou uma resposta perdida e chegou aos dois recibos locais em 143.445 ms. Os nove serviços privados da fase anterior foram ensaiados localmente com 429 e parada. Para repetir esses ensaios, seguir [o roteiro V4](MAINNET-ACTIVATION-2.1.md) em instâncias Anvil separadas.

As primeiras execuções exigiram acertar caminho físico do build, versão do Miniflare e resolução do Playwright. No teste de rotação local houve ainda uma reversão intermitente na configuração. Uma repetição com a mesma entrada em segundos consecutivos demonstrou 83.972 e 86.772 gas. Escrever o mesmo timestamp em `changedAt` durante a estimativa custava menos. A fixture agora avança um bloco e exige um segundo diferente antes da estimativa. O contrato, o limite e as asserções originais não foram afrouxados. Os ciclos afetados foram repetidos com sucesso.

## Procedimento da primeira implantação, sujeito a aprovação

**O proprietário não precisa assinar nem transferir fundos nesta etapa.** A primeira autorização recomendada é para um manifesto experimental separado, sem capital, preferencialmente na Testnet. Nova aprovação é obrigatória para qualquer implantação Mainnet. O assistente atual exporta identidades. A interface pública de negociação continua apontando para o V4.

1. Revisar a [auditoria](CONTRACT-EVOLUTION-AUDIT.md), os três fontes V5 e a versão exata do build. Testar as políticas de assinatura separadamente e confirmar a disponibilidade de dois provedores independentes. Não habilitar envio no coordenador ou no preview.
2. Na [configuração Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup), usar a Treasury EOA exclusiva de 99901. Conferir **Risk limits** e **Validate & export roles.json**. Treasury, Guardian, Recovery Admin, Dedicated Account e Operator permanecem sob custódia externa. Reporter, Verifier, Witness e Reconciler são quatro identidades distintas, uma por Worker privado existente. O Operator permanece revogado. Nenhum Secret deve ir para o arquivo. Para um laboratório público 99801, usar arquivo próprio dessa rede e endereços isolados, sem alterar o cadastro ou o manifesto V4.
3. Aprovar explicitamente os 11 limites, nonce inicial, rede, orçamento, duração e identidades. O arquivo usa inteiros decimais em unidades mínimas, com seis casas para margem e 18 para quantidades. Não copiar os parâmetros fictícios de laboratório. Em 99901, a inspeção no bloco finalizado 29.348.880 confirmou WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` com 18 casas e USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` com seis. A implementação WHYPE observada era `0xf098387f303B6bBfE9dA7CB16F70639b76430542`. Repetir a inspeção antes de qualquer etapa. Os hashes estão em `publicReads.mainnetTokens`.
4. Depois de compilar, executar `node automation/v5/plan.cjs mainnet roles.json > plan-v5.json`. Conferir esquema `balanca.atomic/5`, nove identidades, `planHash`, nonces e dataHash de cada etapa. CREATE da Treasury nos nonces n e n+1 define AMM e mandato. CREATE do AMM no nonce 1 define AtomicProofs. A ausência das identidades aprovadas impede prever endereços reais e saldo da Treasury. Não usar o calldata V4 de wallet20 para V5.
5. Antes da primeira assinatura, registrar em `review.json` os campos `reviewedPlan` com o hash conferido, `uncertain` igual a false só após eliminar submissões incertas, `hashes` como lista vazia e `maxStepWei` como string decimal positiva do orçamento aprovado para essa etapa. Executar `node automation/v5/review.cjs mainnet roles.json review.json`. A ferramenta reinspeciona os ativos, verifica destinos e saldo, simula a criação e estima o gas. O arquivo de revisão sozinho não constitui autorização. Uma resposta perdida requer recuperação, nunca repetição da etapa.
6. **Somente após autorização específica**, apresentar uma ação por vez para revisão manual na carteira da Treasury. Conferir chain ID, remetente, nonce, destino ou criação, valor nativo zero, bytes e hash, teto de gas e custo máximo na carteira. A ferramenta é exclusivamente de leitura e não assina nem envia. Não usar contratos ou chaves de teste em Mainnet.
7. Após cada envio manual, registrar o hash, aguardar recibo canônico, status 1 e finalized em dois provedores distintos. Para as etapas seguintes chamar `reviewStep(key, input, review, read, peer)` de [review.cjs](automation/v5/review.cjs) com os dois transportes de leitura aprovados e os hashes em ordem. O CLI básico para após o primeiro envio porque só dispõe de um transporte. O verificador rejeita o mesmo callback como segundo provedor. Independência de infraestrutura exige conferência operacional. Se faltar o segundo provedor, o procedimento para antes de avançar.
8. Após o oitavo recibo, exigir a resposta final sem ação adicional e confirmar vínculos, imutáveis, bytecode, limites, sequência inicial 1, pausa, Operator nulo, saldos e posições zerados. Guardar o manifesto por versão e rede. Reutilizar D1, DO e Service Bindings exclusivos da rede com chaves de estado separadas por versão, cadeia e AMM. Nenhuma migração desses recursos foi aplicada. Manter `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false` e `MAX_DAILY_WRITES=0`. Retomada, financiamento, coleta assinada e primeiro swap real exigem decisões separadas.

| Ordem | Operação | Gas usado no ensaio 99901 | Estado exigido |
|---|---|---:|---|
| 1 | AtomicAMM e AtomicProofs | 6.240.490 | Pausado, duas referências imutáveis corretas |
| 2 | AtomicMandate | 3.725.681 | Custódia dedicada e Reconciler corretos |
| 3 | setGuardians | 106.841 | Guardian e Recovery Admin distintos |
| 4 | setLimits | 48.763 | Limites da pool conferidos |
| 5 | setRisk | 83.287 | Limites do mandato conferidos |
| 6 | bindMandate | 63.066 | Vínculo único e recíproco |
| 7 | rotateObserver | 118.138 | Witness dedicado **só no novo mandato vazio**. Não repetir a rotação do V4 |
| 8 | configure | 59.746 | Endereço, vencimento e teto do Operator iguais a zero |

## Publicação e rollback

- [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/overview) · [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/#mainnet/overview) · [Amostra Testnet](https://balanca-automation-preview.julenosinger.workers.dev/api/atomic?network=testnet) · [Amostra Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/api/atomic?network=mainnet) · [Preview original preservado](https://balanca-wallet-review-preview.julenosinger.workers.dev/).
- Worker publicado a 100% na versão `aa6e8cbe-a15c-41fc-881d-7eda96dd9646`. SHA-256 do módulo compilado e relido no Cloudflare `1fcc7b57d7c040bc905365fedfa76a7daeae843713ecc0d4d931a845be79daee`. HTML local e remoto `355533dcb0f60a0f211161d16ae67da4ae4af1793aaff5a434ea052ad15fb143`. O último commit que afeta o bundle é [c2e96c4](https://github.com/julenosinger/BalancaProtocol/commit/c2e96c426e257c966ddf0059ecc866a4cf560244). As revisões posteriores do CLI, laboratório e documentos não mudam esse hash.
- Em Cloudflare, abrir **Workers & Pages → balanca-automation-preview → Deployments** e selecionar a versão 2.1 `05effedd-a2fb-4f59-8a05-732ee14a43f2` para rollback. Conferir o SHA-256 `d3d85e39f69151c4bbf305567a6790a82f8803bdc24ab160503884e906d02116` e os bindings DB, LIVE, MAINNET_STATUS e TESTNET_STATUS. Testar ambas as redes. Não excluir bancos, namespaces, Secrets ou histórico. O Git pode ser revertido em novos commits na mesma branch, em ordem inversa, preservando a main.
- Não há estado V5 público a desfazer. Se uma implantação futura falhar, manter pausa e segregar o manifesto incompleto. Apurar hashes e nonces antes de qualquer nova decisão. Um rollback de Worker não remove contratos já publicados e não recupera gas.
