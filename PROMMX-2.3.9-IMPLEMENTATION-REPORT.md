# PROMMX 2.3.9

PHASE 2.3.8 — TECHNICAL IMPLEMENTATION COMPLETED.

REAL SWAP EXECUTION — FAILED OWNER VALIDATION.

HACKATHON READINESS — NOT APPROVED.

Em 26/12/2026, o titular observou "Evidence expired · Evidence expired · refresh the review." Venda de 0,002 WHYPE com mínimo de 0,139328 USDC. Bloco 32010299, revisão 8 e nonce pendente 5. A evidência expirou às 19:28:32.947 UTC. A inclusão terminava às 19:28:37.000 UTC, 4,053 segundos depois. O eth_call passou. Gas estimado de 937844 e solicitado de 1078521, teto EIP-1559 de 0,0006066680625 HYPE. A simulação se refere ao bloco consultado. Não há recibo de liquidação nessa evidência. Os horários não permitem reconstruir a duração de cada RPC ou identificar o proprietário pelo nonce.

A autorização direta descreve uma transação com provas e prazo já fixados. Renovar o pacote altera os dados da transação. O objetivo é autorizar os limites antes da coleta independente.

## Implementação

Parti de [d648d78](https://github.com/julenosinger/BalancaProtocol/commit/d648d78ff3a504431b1688f2bcb237a6d84ee413), HEAD confirmado de feature/prommx-2.3.8-autonomous-swap-execution. O commit de aplicação anterior informado pelo titular foi 37b6217af3bcc623762cda80c9d7e8065783c7e8. A branch nova é [feature/prommx-2.3.9-structural-swap-settlement](https://github.com/julenosinger/BalancaProtocol/tree/feature/prommx-2.3.9-structural-swap-settlement). A main conferida permaneceu em c13b7aaad84aa97a4abfe9ce69c70b7058310cbc.

O ambiente de desenvolvimento indicado falhou na inicialização. O código foi versionado diretamente na branch isolada por commits incrementais. Os builds, os testes, os forks e o navegador rodaram em runners do GitHub Actions. Não houve assinatura do titular nem transmissão de transações públicas.

| Entrega | Commit verificável |
|---|---|
| Contrato e verificações iniciais | 66d3660ddeeef7aeb94d6635bdb3fb3a835509d6 |
| Fila durável e integração V5 | be4f420a1d3366605840d55486bdd1cee4ce6886 |
| Recuperação da carteira e cancelamento | 855d92a3a217525f4f00610081539b93b27f58fa |
| Limites por token, estimativa e teste de execução | 21ac9478be42609b2f55c21bf61b26e28dca1563 |
| Condições adversas | 1524d509d3608c7e38e3b678af648bae09dea2a2 |
| Versão do aplicativo no Preview | 1c6225fa8c25a775d7adc5e144eb864308e91f09 |
| Verificação por HTTPS | cfd22fa5937ad8822d352abf7925a79c895852ba |
| Teste com decisão humana e mínimo do titular | 6cc18d111d14d56e4c686575b2fdde2adb8e6467 |
| Capturas | 5b6dcca0c40e466ac7294d85ce351be034383924 |

O caminho de autorização por intenção tem um verificador, clones por titular, controle de nonces, aprovação exata, assinatura EIP-712, executor com persistência, solicitação posterior de quatro provas, acompanhamento da finalidade e recuperação pelo histórico. O aplicativo público oferece apenas consulta e revisão indicativa enquanto não existir implantação verificada. Os módulos do laboratório usam transportes e identidades de teste. Nenhum protótipo foi entregue como autorização financeira.

## Preview

O [aplicativo em inglês](https://prommx-239-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) foi separado do [Preview 2.3.8](https://prommx-237-preview.julenosinger.workers.dev/) para preservar as observações de 24 e 72 horas. O build original continuou com SHA-256 826cb5dcc3ad0037adeb27def9ccc4b6015432659bb45585bb008d2d4c89b231. A versão observada do Worker anterior permaneceu 7e9b4e8e-1484-4de9-b394-86c6a1ac13a0.

- Worker novo prommx-239-preview, versão e971e7e4-b521-4d02-bf98-71ea100f958d, implantação 741a9633-87b2-4fc6-83d1-45152bcc159c.
- SHA-256 de candidate.mjs a89e1d7d94144f9d4bac697c2a98db976cc24f1a601fe3c0b5ccc3e886474927.
- SHA-256 de preview.mjs c1642fa0b157c9c2aa22d6ccafaef37fd035b5e790d83cd93f10382c370151eb.
- SHA-256 do JavaScript da interface dc6eb0e088c8a777c0f0b52fc9d996ce808059c10e8480f5400c1ae5bbff6630.

O encaminhamento HTTP inicial entre subdomínios retornou 503. A correção usa um único vínculo PUBLIC_READ para a interface pública anterior. O Worker monta uma nova requisição de consulta para um caminho permitido, sem cabeçalhos do usuário. Nenhum Secret, D1, Durable Object, Cron ou serviço privado foi ligado ao candidato. O Worker não aceita POST. A aplicação e o componente de revisão foram comparados byte a byte por HTTPS. Os dois módulos remotos foram conferidos pelo SHA-256. A validação do modal passou a exigir valores de saída e de taxa. A presença da tela, isoladamente, foi insuficiente para detectar a falha anterior.

## Arquivos de código, integração e testes

- .github/workflows/prommx239-artifacts.yml
- .github/workflows/prommx239-browser.yml
- .github/workflows/prommx239-build.yml
- .github/workflows/prommx239-contracts.yml
- .github/workflows/prommx239-fork.yml
- .github/workflows/prommx239-identity.yml
- .github/workflows/prommx239-preview.yml
- .github/workflows/prommx239-read.yml
- .github/workflows/prommx239-refusal.yml
- .github/workflows/prommx239-system.yml
- .github/workflows/prommx239-tape.yml
- .github/workflows/v5-fee-evidence.yml
- automation/settlement239/deployment.cjs
- automation/settlement239/fork.cjs
- automation/settlement239/fork.sol
- automation/settlement239/relay.cjs
- automation/settlement239/service.cjs
- automation/test/adversarial239.cjs
- automation/test/identity239.cjs
- automation/test/intent239.browser.cjs
- automation/test/lab239.cjs
- automation/test/lanes239.cjs
- automation/test/preview239.browser.cjs
- automation/test/settlement239.test.cjs
- automation/test/tape239.cjs
- automation/v5/src/IntentSettlement239.sol
- automation/v5/test/Arb239.sol
- automation/v5/test/Settlement239.t.sol
- automation/v5/test/Stateful239.t.sol
- vault/bundle-settlement239.cjs
- vault/intent-route239.cjs
- vault/intent239-ui.cjs
- vault/intent239.cjs
- worker/build.cjs
- worker/preview239.mjs

O build isolado injeta somente os pontos verificados de revisão e histórico. Os arquivos de origem da versão observada vault/liquidity-ui.cjs e vault/bundle-reader.cjs voltaram ao conteúdo original. O inventário dos relatórios, dos arquivos de evidência, dos testes e do código acompanha o pacote. As versões dos serviços privados observadas no início e no fim coincidiram. As limitações de execução, disponibilidade e segurança constam nos relatórios complementares.
