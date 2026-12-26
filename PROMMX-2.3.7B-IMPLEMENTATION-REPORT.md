# PROMMX 2.3.7B · Implementação

A prioridade foi levar o pedido validado até o provedor da carteira sem estender uma prova ou pedir uma segunda autorização para os mesmos termos. Só o titular pode confirmar o envio. O estado dos testes financeiros consta em [Execução do Swap](PROMMX-2.3.7B-SWAP-EXECUTION.md).

## Rastreabilidade

- Fonte 2.3.7A em `391c05ae30060230f0f89c6af8b1530030cc4fc0`. A base da branch B em `37cdc2a6acb925fa34087f56c48c99f391b3f8c8` alterava quatro workflows. A baseline foi recuperada de [Actions 51946403922](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403922), [Actions 51946403908](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403908), [Actions 51946403880](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403880) e [Actions 51946403891](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403891).
- Correção inicial de navegação e proporções em `83460a61eaeb6267f7b4c08fe7df2d59033ec8b3`. Reprodução do problema na versão 14 em [Actions 51949162138](https://github.com/julenosinger/BalancaProtocol/actions/runs/51949162138).
- Candidato `51295ff8a9ef0dbba68391b649a01b1d7aca7aaa` compilado em [Actions 51950864006](https://github.com/julenosinger/BalancaProtocol/actions/runs/51950864006). Testes antes da publicação em [Actions 51950863981](https://github.com/julenosinger/BalancaProtocol/actions/runs/51950863981). Código com leitor regenerado em [6262473a6743](https://github.com/julenosinger/BalancaProtocol/commit/6262473a6743242042e53387761629d0606ca8b3). A árvore de entrega contém os fontes, os testes, o artefato e a verificação de integridade. Os commits seguintes de evidência não alteram esses preços ou limites.
- O executor disponibilizado para a sessão não iniciou. Usei a API Git do GitHub, os runners do Actions e a API de versões do Cloudflare. Conferi o SHA remoto esperado a cada avanço sem force push. Não existe uma árvore local desta sessão a certificar.

## Diagnóstico e mudanças

1. O fluxo tratava a revisão visual e o tempo de uma ordem já assinada como se tivessem a mesma finalidade. A etapa final podia interromper a chamada após uma renovação curta. Um resultado de `eth_call` descreve a execução naquele estado e não reserva a inclusão de uma transação. Os relógios e limites são discriminados no relatório de execução.
2. Em `vault/ticket237a.cjs`, `vault/liquidity-ui.cjs`, `vault/review235.cjs` e `review.js`, a interface verifica quanto resta antes de habilitar a confirmação direta. A alternativa é renovar dentro dos limites exibidos. O caminho inclui consentimento explícito, tempo finito, cancelamento por mudança de sessão, simulação e controle de concorrência. O diagnóstico local `window.prommxSwapDiagnostics()` mantém até 80 eventos de etapas e durações, sem calldata.
3. `multi/reads.js`, `vault/operations.cjs` e `vault/verified-v5.cjs` preservam a fila compartilhada e a verificação canônica. Uma interface por artefato imutável fica em WeakMap. Saldo e allowance acompanham a identidade, o token e o hash do bloco. O nonce fica fora do agregado de 64 leituras. Na confirmação, o aplicativo consulta novamente a rede e a carteira.
4. Em `monitor.js` e `vault/dashboard.cjs`, a aba ativa passou a controlar explicitamente a visibilidade. Antes, Activity herdava a estratégia e o resumo. Os eventos de navegação respeitam o link, avançar, voltar e troca de rede. `vault/activity237b.cjs` e `vault/live-view.cjs` separam os eventos públicos do diário desta carteira no dispositivo. Histórico antigo sem campos conhecidos não recebe um valor estimado.
5. `dashboard.css` limita os estilos ao painel V5 e `vault/swap-wallet.cjs` coloca os atalhos no card com o campo visível. A inicialização anterior podia usar o valor inicial do seletor oculto de Trading. As medidas e as imagens estão na [auditoria de interface](PROMMX-2.3.7B-UI-AUDIT.md).
6. `automation/test/swap237b.test.cjs`, `automation/v5/test/HumanWindow.t.sol`, `automation/test/ui-b.browser.cjs`, `live.browser.py` e `automation/test/swap-latency.browser.cjs` cobrem as novas condições. O experimento de conta com intenção assinada permanece exclusivamente nos testes. Os contratos implantados, os limites de risco, a observação de 72 horas e as referências visuais V4 foram preservados.

## Evidência e reprodutibilidade

O [pacote de evidências](PROMMX-2.3.7B-Evidencias.zip) contém as sete notas técnicas, capturas e registros de teste. Verifique primeiro [o hash do arquivo](PROMMX-2.3.7B-Evidencias.zip.sha256) com `sha256sum -c PROMMX-2.3.7B-Evidencias.zip.sha256`. Dentro da pasta extraída use `sha256sum -c SHA256SUMS`. O workflow de integridade confere o pacote, o leitor e a ausência de alterações do código da aplicação desde a publicação.

Os testes adicionais em [996d19b5](https://github.com/julenosinger/BalancaProtocol/commit/996d19b5f3c88a4abc3a81ace6d093db11bd43af) e [738c43da](https://github.com/julenosinger/BalancaProtocol/commit/738c43da1afba05d7749825e8462cfbde86f256b) tratam da espera na carteira e da recusa por fonte de candles. O primeiro teste usa dados locais. O segundo reproduz separadamente erros observados e consulta a fonte pública. Nenhum dos dois envia fundos.

## Continuidade

A restrição crítica é a confirmação na extensão antes da expiração. Ver [prontidão](PROMMX-2.3.7B-HACKATHON-READINESS.md), [desempenho](PROMMX-2.3.7B-PERFORMANCE.md), [regressões](PROMMX-2.3.7B-REGRESSION-REPORT.md) e [segurança](PROMMX-2.3.7B-SECURITY-AND-ROLLBACK.md). Uma aprovação de token, uma simulação e uma solicitação ao provedor são evidências diferentes da liquidação.
