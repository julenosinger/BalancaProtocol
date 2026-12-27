# Publicação do Swap na Mainnet

[Abrir o Swap WHYPE/USDC](https://prommx-swap.julenosinger.workers.dev/) · 27 de dezembro de 2026 · Chain ID 99901

O endereço principal abre a visão geral da Mainnet com o painel Swap. Acesso por consentimento econômico da carteira, sem whitelist de endereços ou aprovação administrativa da Treasury. A página utiliza EXECUTOR e PUBLIC_READ. Somente a interface pública recebe requisições externas de ordens. O executor LIVE opera por ligação interna. As carteiras de validação estão desvinculadas dele.

## Verificação da publicação

- [Compilação e teste do SHA-256](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990114/job/161223222669) em `00ebb2d9f6c84780f7685a16877644259011bbaf`. O arquivo live.mjs reproduz o SHA-256 `858e2976498f59653d00111f27923829bd4348ceba30a79f6036bdc651f809c1`.
- A camada de entrada, que também antecipa a consulta das taxas, foi verificada separadamente. SHA-256 `06a58632fe812cc39f8547ec685516ca9535579f990301dd09bff4a38af9cae4`. A versão publicada corresponde à leitura de volta da Cloudflare.
- Implantação `627b40f5-c6e9-41fd-89ea-ff2dac018f03` de 2026-12-27T16:37:12.748108Z. O controle de versões da Cloudflare distingue o identificador da publicação do identificador do Worker.
- [Chrome contra o endereço público](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990111) a 390 e 1.440 px. Swap visível, idioma inicial inglês, aba Activity separada. A API informou 99901, execução, aprovação e relayer ativos. A leitura das taxas confirmou o V5 e o Settlement previstos.
- A verificação do histórico usou o componente Activity compilado do mesmo repositório, em uma área de teste no navegador, com os dois endereços públicos e dados reais dos serviços e da rede. Cada hash apareceu uma vez, em Finalized, com link e valores corretos. As capturas da aba sem carteira e a reconstrução financeira do componente são verificações distintas. Não se conectou uma extensão real no navegador do CI.
- A validação financeira anterior à abertura usou a fila privada e as duas contas autorizadas. Não foi enviada ordem adicional na rota pública após sua abertura.

## Versões conferidas

| Worker | Versão ativa na verificação | Acesso direto público | Cron |
|---|---|---|---|
| prommx-swap | `63e57641-c2e4-4f9a-ac72-3d79c8dd7307` | Sim | — |
| prommx-239-verify-private | `0651af53-af10-4693-8e56-adb5d6a22dac` | Não | 0 |
| prommx-239-executor-mainnet | `23055651-0158-4566-9d05-128181d64d0f` | Não | 0 |
| prommx-239-validation-sell | `dd459d6b-9fae-451e-8ae8-2a065aa07ec7` | Não | 0 |
| prommx-239-validation-buy | `b8fe7c8a-fdc5-406c-84df-014b72221b5d` | Não | 0 |
| balanca-witness-mainnet | `6fb887d1-07c6-4a0c-80fe-aa801efe5cb5` | Não | 0 |
| balanca-reconciler-mainnet | `fd6179ab-0ffe-4200-a31c-ec487fb68762` | Não | 0 |
| balanca-reporter-mainnet | `5449a88c-b817-4cc9-9149-123dc5ca0665` | Não | 0 |
| balanca-verifier-mainnet | `60f4400b-b546-4be2-a73b-15f21eee2ca9` | Não | 0 |
| balanca-automation-mainnet | `c128bbe3-f514-4c1d-9943-2829d85cdb21` | Não | 1 |

O coordenador manteve o agendamento preexistente. A validação usou disparo privado sob demanda. As versões de teste não concedem ao executor público a capacidade de assinar pelas carteiras de validação.

## Integridade e continuidade

Os hashes dos cinco módulos de coleta, observações, blocos, eventos, métricas e saídas do navegador estão em [mainnet.json](mainnet.json). A seção observations registra uma amostra preliminar antes da finalidade do intent anterior. A elegibilidade foi reavaliada antes da assinatura. A seção postSettlement registra as duas liquidações finais. A restauração deve seguir [as instruções de segurança](PROMMX-2.3.9-SECURITY-AND-ROLLBACK.md). O pacote público contém o código público e os comprovantes sanitizados. Os arquivos de custódia e execução ficam na área privada do titular.
