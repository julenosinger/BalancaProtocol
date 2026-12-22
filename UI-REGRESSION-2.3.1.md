# Relatório de regressão 2.3.1

## Resultado

As evidências de execução local, as leituras públicas e os dados de simulação estão separados em [phase231.json](automation/evidence/phase231.json). Os números de laboratório não constituem recibos da Elysium.

| Cobertura | Base cd93b8c | Entrega d916548 |
|---|---:|---:|
| Node do aplicativo | 254 | 254 |
| Node de automação e integração | 415 | 437 |
| Total Node | 669 | 691 |
| Foundry | 47 | 47 |
| Casos de fuzzing | 768 | 768 |
| Chamadas de invariantes | 2.048 | 2.048 |
| Suítes de navegador na raiz | 10 | 10 |
| Renderizações históricas | 128 | 128 |
| Pares adicionais de componentes, incluindo System | — | 60 |

Nenhum teste Node ou Foundry ignorado. Os três testes de fuzzing tiveram 256 execuções cada. O invariante de contabilidade executou 64 sequências e 2.048 chamadas a `Actor.step`, sem reverter. Forge emitiu avisos nos seletores opcionais de descoberta de alvos. O resultado do invariante foi conferido pelo número de chamadas e descartes.

## Comparação visual

Os dois builds foram reproduzidos com as mesmas entradas de teste, Chromium, relógio e animações controlados. O comparador percorre a imagem inteira em RGB e os registros de geometria. Nenhuma máscara ou tolerância de pixels. As dimensões foram 390 × 844, 768 × 1024, 1440 × 900 e 1920 × 1080.

- **120 de 128** renderizações históricas permaneceram idênticas, inclusive navegação, carteira, estados de erro, carregamento, páginas protegidas e modais dos cenários existentes.
- **8 diferenças** correspondem à página Risk nas quatro dimensões e nos temas Dark e Light. A comparação específica verifica o cabeçalho em pixels e a geometria da navegação também nessas telas. Exige os controles de risco, exposição e reconciliação, ausência da duplicação do Swap, da decisão e do gráfico, além do limite de largura.
- O comparador histórico `compare20.py` terminava com erro ao encontrar essas oito imagens, pois sua lista de exceções aceita apenas Trading. O script continua intacto. O novo [comparador](automation/test/compare231.py) proíbe toda alteração nos outros 120 casos, inclusive Trading. A aba nova foi inspecionada separadamente. Isso não equivale a 128 imagens idênticas.
- A [suíte complementar](automation/test/ux231.cjs) abre Add, Remove, Risk, Swap e o assistente nas quatro larguras com Dark, Light e System. São 60 casos por versão. System usa preferência clara do sistema nesta bateria. As imagens do arquivo comparativo têm dados de mercado congelados, carteira de teste e erro RPC controlado. O saldo da extensão nessa bateria é simulado. A página pública foi verificada em execução separada.
- O comparativo adicional é visual e funcional. Ele não exige igualdade pixel a pixel dentro dos componentes redesenhados. A galeria oferece 60 pares, os hashes das imagens e o relatório das 128 comparações.

## Escopo das alterações e fluxo operacional

| Arquivos | Motivo |
|---|---|
| `worker/deploy23.html`, `worker/deploy23.cjs`, `worker/treasury-wallet.cjs` | Provedores, estado da Treasury, reconexão, saldo, 180 segundos de revisão, Web Lock e recuperação |
| `index.html`, `vault/liquidity.css` | Formulários e painel de risco, componentes e estilos específicos integrados aos temas atuais |
| `monitor.js`, `vault/forge-ui.cjs`, `vault/risk231.cjs` | Roteamento existente e ciclo de vida próprio de Risk, qualidade, alertas e simulações |
| `vault/projection231.cjs`, `vault/liquidity-ui.cjs` | Conversões inteiras, projeções de reservas, métodos de depósito, integração e atualização de cotações |
| `vault/dashboard.cjs`, `vault/swap20.cjs` | Integração do tamanho e direção, cancelamento, temporizador e nova consulta |
| `vault/manifest.cjs`, `vault/operations.cjs`, `vault/operation-log.cjs` | Prazo de uma ordem, validações financeiras, wrapper e conferência de recibo. O manifesto V5 permaneceu inalterado |
| `vault/forge-reader.js` | Bundle gerado de novo com `node vault/bundle-reader.cjs` |
| `automation/v5/swap231.cjs`, `automation/v5/lab.cjs` | Verificação de quatro provas vinculadas à ordem e integração local com a ABI real. Sem nova rota de assinatura |
| `vault/local.cjs` e arquivos em `automation/test` | Relógio determinístico no teste local, cenários de navegador, contrato, expiração e comparação |

## Regressões investigadas

1. A rotina local estimava gas de cancelamento no mesmo segundo de uma gravação anterior, mas a mineração podia alterar o custo de armazenamento no segundo seguinte. O teste avança o relógio do Anvil antes da estimativa. As asserções originais continuam ativas.
2. A primeira recuperação de Unwrap tentou interpretar o rótulo do aplicativo como o nome do método. O código agora decodifica `withdraw(uint256)` e requer o evento de queima. O fluxo completo passou em ambas as configurações locais.
3. Um manifesto V4 importado fornecia limites decimais. Foi corrigida a leitura de unidades antes da aritmética inteira. A suíte de posição, mudança de conta e recuperação voltou a passar.
4. O teste de rede com duas fontes simultaneamente atuais passou a conferir o preço do índice correto da Mainnet em vez de presumir ausência de dados. Os dois ambientes puderam ter preços distintos sem contrato Mainnet registrado.
5. Na validação pública intermediária, 65,158 e 65,1625 apareciam com diferença de 0% por truncamento. O teste exato agora exige 0,006905% e cobre diferenças menores que a menor unidade exibida. A amostra posterior de 65,176 e 65,182 exibiu 0,009204%. O critério financeiro de 1% permanece intacto.
6. As suítes públicas usam Playwright com um provedor simulado que recusa envios. No preview, o detector passivo EIP-6963 exibiu a Treasury e consultou o saldo real usando somente `eth_accounts`, `eth_chainId` e `eth_getBalance`. Foram exercitadas seleção errada, recusa de conta e largura de tela. Falta uma confirmação manual nas extensões nativas específicas do proprietário.

## Limitação de carregamento medida

Na versão final, a verificação externa adicional `automation/test/setup21.py` do assistente de identidades de Mainnet excedeu o prazo original de 15 segundos em cinco aberturas a frio. Esse teste adicional é distinto das dez suítes de navegador na raiz e do [assistente V5 de Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet), que passou nas quatro larguras. O teste de identidades havia passado também na versão intermediária do preview.

Sem modificar o script versionado, uma medição separada registrou HTTP 200 no HTML aos 30,77 s, JavaScript aos 30,83 s e `window.load` aos 30,84 s. Um segundo diagnóstico, reaproveitando a conexão HTTPS com a mesma origem e mantendo o prazo de 15 segundos, carregou em 0,097 s. Ambos completaram as 26 leituras simuladas, 12 verificações de layout, nove identidades e exportação. O HTML e script dessa rota são byte a byte os da fase anterior. Uma amostra curl neste executor usou 9,808 s até TLS e 9,869 s no total. Os dados apontam para latência no estabelecimento da conexão a partir deste ambiente. Não isolam sua causa entre proxy, rede e infraestrutura externa. A abertura a frio dentro de 15 segundos permanece sem aprovação na versão final. Nenhum prazo de teste, contrato ou operação financeira foi relaxado para contornar essa condição.

## Integração

Anvil com perfis 99801 e 99901 executou aprovações, depósito, retirada, wrap, unwrap, pausa, retomada, histórico e ambas as direções de swap V4. Os ensaios V5 conferiram a recuperação dos quatro endereços, a rejeição de provas trocadas, uma chamada por direção, expiração, replay e reorganização. A cerimônia V5 local de oito ações usou o pacote revisado, perda da primeira resposta, recarga e recuperação por hash. A simulação local de Worker com D1 e Durable Objects recuperou os recibos após perda de resposta. Também foram ensaiados seis pares consecutivos em relógio local acelerado, reinício, intervalo entre assinatura e envio e parada de emergência.

## Reprodução

Use as dependências fixadas no projeto e Chromium em `CHROME`. Mantenha os mesmos dados de teste e os mesmos binários para os dois checkouts. As suítes que dependem da captura RPC utilizam `RPC_CAPTURE` e `BALANCA_MANIFEST` da bateria anterior. Os testes de navegador no preview fazem leituras externas. Não use carteiras pessoais.

```bash
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test)
for suite in *.browser.py; do python "$suite" || exit 1; done
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca231.mjs
node automation/test/atomic-runtime22.cjs /tmp/balanca231.mjs
node automation/test/private23.cjs /tmp/services231 /tmp/balanca231.mjs
node automation/test/ux231.cjs /tmp/ux231
python automation/test/visual.py /tmp/after231
python automation/test/compare231.py /tmp/before231 /tmp/after231 /tmp/result231.json
python automation/test/deploy23.py
python automation/test/market-preview20.py /tmp/check231
python automation/test/setup21.py
```

Crie `/tmp/before231` executando `python automation/test/visual.py /tmp/before231` no checkout de `cd93b8c`. Para os pares adicionais, execute o roteiro `ux231.cjs` da entrega a partir da raiz da versão anterior, com outro diretório de saída e `--before`. Sem `UX_TAPE` o roteiro usa a amostra histórica do repositório. Outra amostra congelada pode produzir valores diferentes.

Para os ensaios locais, inicie sempre Anvil com chaves descartáveis, apenas em 127.0.0.1, sem fork público, bloco inicial zero e o chain ID correspondente. Encerre a instância entre cenários. Na porta 18689 com 99801 execute `node automation/v5/rehearse23.cjs --wallet --browser`. O modo wallet lê código público no bloco 0x23e85cc. Na porta 18682 execute `node automation/v5/lab.cjs testnet` e repita em instância nova com `mainnet` e 99901. Os testes locais de liquidez e swap na porta 18677 usam o roteiro `automation/test/readiness-local.cjs` e as fixtures do laboratório descritas na [fase anterior](V5-PUBLIC-DEPLOYMENT-2.3.md).
