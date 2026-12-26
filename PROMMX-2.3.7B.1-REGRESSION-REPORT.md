# PROMMX 2.3.7B.1 — Relatório de regressão

26 de dezembro de 2026 · [Código publicado](https://github.com/julenosinger/BalancaProtocol/commit/b647770bf63fc1e560a77e08a3e7e01eb58fd94f) · [Notas de implementação](PROMMX-2.3.7B.1-CORRECTION-REPORT.md)

## Resultado final

| Suíte | Referência mínima | Resultado | Evidência |
| --- | ---: | ---: | --- |
| Node | 1.159 | 1.165 aprovados | 911 testes em automation e 254 na aplicação e no histórico V4 |
| Foundry | 88 | 88 aprovados | 76 da V5 e 12 de participação |
| Fuzzing | 1.792 | 1.792 execuções | 7 funções com 256 execuções cada |
| Invariantes | 2.048 | 2.048 chamadas | 64 rodadas, zero reversões |
| Navegador | 10 | 10 suítes | 8 independentes e 2 históricas V4 |
| Comparação histórica | 128 | 128 verificadas | 112 idênticas, 16 diferenças já previstas, zero não autorizadas |
| Experiência de uso | 60 | 60 cenários | 4 larguras × 3 temas × 5 áreas |
| GitHub Actions principal | 10 | 10 jobs aprovados após repetição | [Actions 51961018690](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018690) |
| Interface B.1 publicada | adicional | 2 jobs aprovados | [Actions 51961018738](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018738) |

Os seis testes de idioma foram somados uma vez aos testes Node. O conjunto direcionado de 174 testes é um subconjunto. As execuções de fuzzing e invariantes fazem parte do Foundry. Os 72 cenários da B.1 complementam os 60 cenários de experiência. As repetições de CI não aumentam esses totais.

## Histórico de execução

- [Actions 51957561166](https://github.com/julenosinger/BalancaProtocol/actions/runs/51957561166) registrou o Preview 17 antes de alterações na aplicação. A origem confirmada era `021361d8a14b51a65dbb98e26f29b9374ab03b25`.
- [Actions 51959678753](https://github.com/julenosinger/BalancaProtocol/actions/runs/51959678753) e [Actions 51959678713](https://github.com/julenosinger/BalancaProtocol/actions/runs/51959678713) verificaram a aplicação antes da primeira publicação. [Actions 51960056218](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960056218) e [Actions 51960056149](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960056149) conferiram a versão 18 publicada e a navegação.
- [Actions 51960056142](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960056142) encontrou uma linha vazia extra no fim de `prommx-b1-candidate.yml`. O SHA-256 da compilação já coincidia com o Preview. O commit [ae4ff4791](https://github.com/julenosinger/BalancaProtocol/commit/ae4ff4791d24cf429a754423c0264823ccd5ad53) removeu a linha e adicionou a conferência explícita do hash no build. [Actions 51960299995](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960299995) passou nos 10 jobs.
- A captura de Settings em português revelou uma legenda nativa em inglês. [Actions 51960674997](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960674997) compilou a correção da versão 19, executou os 174 testes direcionados e as 128 comparações. [Actions 51960674979](https://github.com/julenosinger/BalancaProtocol/actions/runs/51960674979) verificou a legenda e a tecla Enter, entre outros estados.
- A [primeira tentativa no código final](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018690/attempts/1) teve nove jobs aprovados. O teste histórico `execution.browser.py`, linha 26, excedeu 8 s esperando `#readCustody:enabled` na Testnet. O botão é reabilitado após a consulta de custódia em `execution/center.js` e `execution/inventory.js`. O registro comprova o tempo esgotado, sem identificar qual chamada externa consumiu o intervalo. Os arquivos de custódia, o teste e o tempo limite permaneceram intactos.
- O [job de navegador repetido](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018690/job/160655510609) no mesmo SHA concluiu as verificações. A repetição usou os critérios originais. O incidente permanece documentado como risco de intermitência em testes com fontes externas. O ZIP guarda o trecho da falha e os registros finais.

## Cobertura da B.1

Os testes foram executados no GitHub Actions em runners Ubuntu com Node 24, Chrome e Playwright. O executor local da sessão ficou indisponível. Os jobs de integração testaram o endereço público da Cloudflare e o artefato compilado separadamente.

1. `automation/test/b1-before.cjs` coletou 12 medições e seis imagens de referência. `automation/test/locale237b1.test.cjs` cobre padrão, armazenamento inválido ou bloqueado, precedência temporária, glossário, preservação de dados e segunda passagem da tradução.
2. `automation/test/b1-validation.cjs` executou 2 redes × 2 idiomas × 2 estados de carteira × 3 larguras × 3 temas. As 72 medições incluem os estados vazio, foco pelo teclado, digitação, preenchimento, seleção, apagamento, inserção de texto inválido e inversão dos ativos. Decimal com vírgula em português e ponto em inglês. O teste alterna o tema do sistema e confere a ausência de rolagem horizontal.
3. Em 72 de 72, a borda do campo foi 0 px, o contorno e a sombra ficaram ausentes e o card externo manteve 1 px. A verificação incluiu fundo transparente, imagem de fundo, decoração, pseudoelementos, cursor visível e rótulo de pagamento em peso 700. `automation/test/ui-b.browser.cjs` passou a exigir ausência da sombra antes exigida, preservando as verificações de geometria e adicionando borda, sublinhado e imagem de fundo.
4. Em navegador pt-BR novo, o aplicativo sem `lang` abriu em inglês nas duas redes. Com `lang=pt` e navegador en-US, abriu em português. As quatro sequências conferiram a gravação somente por clique, recarregamento, link temporário contrário, retorno ao idioma salvo, nova escolha e mudança de rede. Os registros não indicam erros de página nem chamadas de provas nesses percursos.
5. Em Overview, Unified Balance, Liquidity, Trading, Risk e Activity foram verificados os títulos e a navegação. As rotas diretas, atualização, voltar, avançar, troca de rede, Settings, conta de margem e seletor de manifesto também foram exercitados. Os textos visíveis registrados por rota foram normalizados para retirar endereços longos e números variáveis.
6. O diálogo real de revisão recebeu dados controlados. Foram verificados título, ação, contagem de tempo, confirmação, texto de rejeição 4001, aviso de envio e integridade de JSON. Nenhuma operação foi assinada nesses testes. A integração de saldo usou um adaptador EIP-1193 somente de leitura com dados públicos. Os testes de carteira com envio local utilizaram rede Anvil isolada. Os adaptadores de taxas Rabby e MetaMask no Preview registraram zero envios reais.

## Comparação de alturas

Valores em pixels CSS, arredondados somente para a tabela. Cada célula de altura representa a medida comum antes e depois. A comparação considera os valores sem arredondar de `dados/alturas.json`. A Mainnet foi medida com adaptador conectado e a Testnet sem carteira para reproduzir os estados da referência. Os 72 casos posteriores incluem ambas as condições nas duas redes.

| Rede | Idioma | Tela | Tema | Paga | Recebe | Swap | Gráfico | Variação máxima |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Mainnet | en | 1440 | Escuro | 105 | 92,19 | 580,94 | 273,59 | 0 |
| Mainnet | en | 820 | Automático | 102 | 92,19 | 572,16 | 240 | 0 |
| Mainnet | en | 390 | Claro | 108 | 91,52 | 579,48 | 215 | 0 |
| Testnet | en | 1440 | Escuro | 76 | 73 | 527,72 | 273,59 | 0 |
| Testnet | en | 820 | Automático | 73 | 73 | 518,94 | 240 | 0 |
| Testnet | en | 390 | Claro | 73 | 73 | 522,44 | 215 | 0 |
| Mainnet | pt-BR | 1440 | Escuro | 105 | 92,19 | 580,94 | 273,59 | 0 |
| Mainnet | pt-BR | 820 | Automático | 102 | 92,19 | 572,16 | 240 | 0 |
| Mainnet | pt-BR | 390 | Claro | 108 | 91,52 | 595 | 215 | 0 |
| Testnet | pt-BR | 1440 | Escuro | 76 | 73 | 527,72 | 273,59 | 0 |
| Testnet | pt-BR | 820 | Automático | 73 | 73 | 518,94 | 240 | 0 |
| Testnet | pt-BR | 390 | Claro | 73 | 73 | 522,44 | 215 | 0 |

O comparador histórico manteve as referências de `41bc9c5f689b762ea7753ab20651925eba644c85` e o controle existente. As 16 diferenças se concentram em Activity e no diálogo de revisão, em quatro tamanhos e dois temas. A comparação direta entre as versões 17 e 19 usou as capturas e as alturas da B.1. O aumento de contraste do rótulo, a ausência da linha, o idioma e os controles localizados de Settings são as mudanças intencionais.

## Integridade e limites

Os fluxos `prommx-b1-baseline.yml`, `prommx-b1-candidate.yml`, `prommx-b1-ui-candidate.yml`, `prommx-b1-ui-live.yml` e `v5-fee-evidence.yml` estão em `.github/workflows/`. O fluxo `prommx-b1-archive-integrity.yml` verifica o pacote, o ancestral publicado e os arquivos de aplicação. O ZIP inclui o índice, as somas SHA-256, logs filtrados e um inventário dos jobs. As saídas completas permanecem associadas às execuções no GitHub.

O teste publicado comparou 13 recursos distintos e confirmou o hash do leitor. O escopo abrange o Chrome e os estados exercitados. Não houve ensaio em dispositivos físicos, em todas as extensões ou de cada erro que um provedor externo possa emitir. A confirmação financeira de uma venda e uma compra reais continua pendente. **A classificação HACKATHON READY não foi concedida.**
