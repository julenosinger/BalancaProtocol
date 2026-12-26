# PROMMX 2.3.8 · Implementação

**Resultado em 26/12/2026** — alterações de cliente e Preview publicadas. Validação operacional e financeira pendente. Não existe recibo novo de swap. O protótipo para uma espera humana longa na extensão permanece isolado.

[Mainnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) · [Testnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview) · [Branch de desenvolvimento](https://github.com/julenosinger/BalancaProtocol/tree/feature/prommx-2.3.8-autonomous-swap-execution) · [Diferença até o aplicativo publicado](https://github.com/julenosinger/BalancaProtocol/compare/c6800039b81050b5b460da0651568b42c7994917...37b6217af3bcc623762cda80c9d7e8065783c7e8)

## Origem e implantação

A base da branch feature/prommx-2.3.7b-hackathon-readiness era [c6800039b810](https://github.com/julenosinger/BalancaProtocol/commit/c6800039b81050b5b460da0651568b42c7994917). A publicação utilizou o commit [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8) da branch feature/prommx-2.3.8-autonomous-swap-execution. O trabalho foi feito por objetos Git e atualizações fast-forward, com comparação da referência antes de cada gravação. O executor local indisponível impediu um git status local. Os checkouts limpos e builds reproduzíveis rodaram no GitHub Actions. A branch main, com referência inicial c13b7aaad84aa97a4abfe9ce69c70b7058310cbc, ficou fora das gravações.

| Artefato | Commit | SHA-256 |
| --- | --- | --- |
| Worker 19 | [c6800039b810](https://github.com/julenosinger/BalancaProtocol/commit/c6800039b81050b5b460da0651568b42c7994917) | e2692c4ffcff342789e521587e0ea4e82061bdd62e35960815b8eac6f12b7cd8 |
| Worker 20 | [6e5686e194aa](https://github.com/julenosinger/BalancaProtocol/commit/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86) | 074c93352cfd475c46ec5c8f82232292f5f1e1b6cc88591d427bfb3ebe663866 |
| Worker 21 | [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8) | 826cb5dcc3ad0037adeb27def9ccc4b6015432659bb45585bb008d2d4c89b231 |
| Leitor 21 | [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8) | 9231993f56fabeb8c0607a02d298e2b6be481403be20b509a8a40e22dc701f30 |

Cloudflare registrou a ativação de 7e9b4e8e-1484-4de9-b394-86c6a1ac13a0 no deployment c472246a-d837-4696-addb-1ace24a2ead4 às 17:32:33 UTC, 14h32 de Brasília, com 100% do tráfego do serviço isolado. Conferi separadamente a versão em tráfego, o conteúdo da API, os 14 vínculos e as versões dos 11 serviços dependentes. [Actions 51983564497](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983564497) reproduziu o build e comparou o JavaScript recebido por HTTPS com o arquivo versionado. A comparação do código enviado à API, sozinha, não confirma a versão em tráfego.

## Problemas e tratamento

| Sinal | Diagnóstico | Implementação e alcance |
| --- | --- | --- |
| STALE_CANDLES | A montagem pode atravessar a virada UTC após a coleta. A dependência anterior convertia qualquer erro da fonte em ausência. | Leitor de seis barras, validação temporal, repetição limitada, guarda na borda, sincronização do cliente e observação sem sessão aberta. Falhas reais continuam bloqueando. |
| 5 s de inclusão e 0 s de evidência | O relógio mais curto vence antes da ordem. O eth_call anterior não mantém o pacote válido. | Sobreposição da leitura com a coleta, verificação do prazo por etapa, espera da reserva anterior, renovação limitada e confirmação somente dentro dos termos revisados. |
| Saldo desaparecia | A tela descartava a última leitura ao expirar ou falhar. A fila de validação completa concorria com o painel. | Fila separada, failover validado, cancelamento por escopo, valor antigo sinalizado e sem poder de autorizar gasto. |
| Falha de nonce na compra | Uma execução do medidor tratou uma resposta sem resultado como um número. A execução diagnóstica capturou HTTP 429 com código -32017. | O cliente valida quantidades antes da conversão, permite uma segunda leitura específica após 900 ms e preserva a comparação com RPC e o bloqueio de repetição. A resposta bruta da primeira ocorrência não foi gravada. |
| Mensagem parcial em inglês | Uma frase de desvio de preço terminava em ponto e a variante de profundidade insuficiente não estava traduzida. | Ajuste de catálogo PT, sem edição de CSS, cards, input, ícones ou gráficos. |
| Confirmação lenta na extensão | A transação de EOA inclui os dados V5 assinados. O prazo da ordem não pode se renovar dentro da carteira. | O caminho atual preserva as guardas. O protótipo em Solidity demonstra uma autorização separada da ordem para outra arquitetura. Não há autorização pública para implantá-lo. |

O diagnóstico anterior está em [Actions 51976472504](https://github.com/julenosinger/BalancaProtocol/actions/runs/51976472504). A execução com relógio controlado reproduziu exatamente o erro temporal. O histórico de produção de provas e o teste contra a API mostraram a falha de candles. O log original do navegador do titular é desconhecido. Não é possível atribuir cada milissegundo, cada falha de conexão ou a ausência do envio original a um único provedor.

## Código e histórico

- [market/candles238.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/market/candles238.cjs)
- [automation/live.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/live.cjs)
- [automation/v5/service232.mjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/v5/service232.mjs)
- [automation/v5/state23.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/v5/state23.cjs)
- [multi/registry.js](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/multi/registry.js)
- [multi/reads.js](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/multi/reads.js)
- [vault/swap-wallet.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/swap-wallet.cjs)
- [vault/ticket237a.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/ticket237a.cjs)
- [vault/review235.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/review235.cjs)
- [worker/observe238.mjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/worker/observe238.mjs)
- [vault/liquidity-ui.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/liquidity-ui.cjs)
- [vault/pt237b1.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/pt237b1.cjs)
- [worker/v5quote232.mjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/worker/v5quote232.mjs)
- [worker/build.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/worker/build.cjs)
- [vault/forge-reader.js](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/forge-reader.js)
- [vault/wallet-nonce.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/wallet-nonce.cjs)
- [vault/operation-log.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/vault/operation-log.cjs)

Os módulos privados versionados em automation não foram publicados nos serviços financeiros. O monitor usa as entradas de leitura já existentes. A nova rota de autorização só existe em [automation/v5/test/IntentRouter238.sol](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/v5/test/IntentRouter238.sol) com [automation/v5/test/IntentRouter238.t.sol](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/v5/test/IntentRouter238.t.sol) e [automation/lab/intent238.cjs](https://github.com/julenosinger/BalancaProtocol/blob/37b6217af3bcc623762cda80c9d7e8065783c7e8/automation/lab/intent238.cjs). O AMM, o mandato e o contrato de provas implantados continuam os mesmos.

| Etapa | Revisão |
| --- | --- |
| Reprodução anterior | [5d1146881255](https://github.com/julenosinger/BalancaProtocol/commit/5d1146881255c4298433426fda6118671e96988f) |
| Protótipo em Foundry | [d1dd65b83d15](https://github.com/julenosinger/BalancaProtocol/commit/d1dd65b83d1528cb7917b6724b3aea36a3dbe200) |
| Coleta, saldos e preparação | [bf40163a8aea](https://github.com/julenosinger/BalancaProtocol/commit/bf40163a8aea5f38920e1eaff1f2c4f3a997cbc6) |
| Validação e montagem | [164d25c6f682](https://github.com/julenosinger/BalancaProtocol/commit/164d25c6f6828f28d83af1b9d9f8283af801f20e) |
| Aplicativo da versão 20 | [6e5686e194aa](https://github.com/julenosinger/BalancaProtocol/commit/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86) |
| Interoperabilidade EIP-712 | [f0cf883a504a](https://github.com/julenosinger/BalancaProtocol/commit/f0cf883a504a9b28867c46ccc81015defb6455aa) |
| Reprodução bilíngue | [ae267328aa31](https://github.com/julenosinger/BalancaProtocol/commit/ae267328aa31a232da5ca620900bb05d701dadb9) |
| Diagnóstico de integração | [b14853e1a801](https://github.com/julenosinger/BalancaProtocol/commit/b14853e1a801527e68911bba394d213442f36a69) |
| Validação com workerd | [475448655a0e](https://github.com/julenosinger/BalancaProtocol/commit/475448655a0eb3907f9ac889b15dbf25c4d0238a) |
| Telemetria do adaptador | [ea4945fae0c8](https://github.com/julenosinger/BalancaProtocol/commit/ea4945fae0c861842613e5f5ab8c5c7b5c728b1c) |
| Medição nas redes | [a92de2fa980c](https://github.com/julenosinger/BalancaProtocol/commit/a92de2fa980ca1dfbc28eb90dc0196f2e4c2f094) |
| Reprodução por idioma e leitura L1 | [6ff4877f0f64](https://github.com/julenosinger/BalancaProtocol/commit/6ff4877f0f6487cf1748d78dedf8f17350dc037d) |
| Build da candidata | [de625dc0530a](https://github.com/julenosinger/BalancaProtocol/commit/de625dc0530a0d4335d1e75a34bc5602bf9bdac2) |
| Aplicativo da versão 21 | [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8) |
| Verificação pública e documentação | [79a1f1799c19](https://github.com/julenosinger/BalancaProtocol/commit/79a1f1799c1947d3ac983787ba1619bd512f26f0) |
| Integridade e lint | [1aefb35a1d56](https://github.com/julenosinger/BalancaProtocol/commit/1aefb35a1d566ced6cb64542154d8fe684cd9915) |
| Medição da versão 21 | [38448f5668e7](https://github.com/julenosinger/BalancaProtocol/commit/38448f5668e7b130a3b984e876d549da2f16b81a) |
| Diagnóstico de preços históricos | [78964e4d3bbf](https://github.com/julenosinger/BalancaProtocol/commit/78964e4d3bbfb9750223302404b95a802e97ce6d) |
| Interceptação do seletor nativo antes da navegação | [c481bf7191af](https://github.com/julenosinger/BalancaProtocol/commit/c481bf7191afb8799f1782ebe29e71f131dab29c) |
| Verificação independente de cada recibo de implantação | [4ba518ca4f59](https://github.com/julenosinger/BalancaProtocol/commit/4ba518ca4f5948ab10e2d540922a0a52c57b1a06) |

As revisões adicionais de teste e documentação são rastreáveis no histórico da branch. A relação de arquivos e os hashes públicos estão no pacote de evidências.

## Documentos

- [PROMMX-2.3.8-SWAP-EXECUTION-REPORT.md](./PROMMX-2.3.8-SWAP-EXECUTION-REPORT.md)
- [PROMMX-2.3.8-PROOF-LIFECYCLE.md](./PROMMX-2.3.8-PROOF-LIFECYCLE.md)
- [PROMMX-2.3.8-MARKET-DATA-RELIABILITY.md](./PROMMX-2.3.8-MARKET-DATA-RELIABILITY.md)
- [PROMMX-2.3.8-PERFORMANCE-REPORT.md](./PROMMX-2.3.8-PERFORMANCE-REPORT.md)
- [PROMMX-2.3.8-WALLET-BALANCE-REPORT.md](./PROMMX-2.3.8-WALLET-BALANCE-REPORT.md)
- [PROMMX-2.3.8-SECURITY-AUDIT.md](./PROMMX-2.3.8-SECURITY-AUDIT.md)
- [PROMMX-2.3.8-REGRESSION-REPORT.md](./PROMMX-2.3.8-REGRESSION-REPORT.md)
- [PROMMX-2.3.8-HACKATHON-READINESS.md](./PROMMX-2.3.8-HACKATHON-READINESS.md)

O relatório de segurança contém o procedimento de reversão. O relatório de execução separa simulação, solicitação interceptada e liquidação. O checklist de avaliação identifica os requisitos que ainda impedem a aprovação.
