# Balança Protocol · Automação V4

## Fase 0 · referência de 20 de dezembro de 2026

A branch nasce de `c93fac8f428b2539e6a7e2fc7c410a5156b3c2be`. O módulo recuperado do preview aprovado tem 2.544.345 bytes e SHA-256 `9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20`, idêntico ao build local. Não há dependência de sessão do proprietário para o monitor. O aplicativo e o motor têm Workers e D1 distintos. O build de `worker/build.cjs` continua intacto.

O aplicativo lê o manifesto com `vault/manifest.cjs` e `snapshot.cjs`. O fluxo manual usa `forge-ui.cjs`, `review.js`, `reconciliation.cjs`, `positions.cjs` e o provider escolhido no navegador. O histórico existente tem seu próprio esquema. A automação não herda a autorização do navegador ou o armazenamento local. A função scheduled do Worker antigo cuida da indexação, sem participação neste motor.

Foram recuperados os dois deployments pelos blocos 37134427 e 37135696, com entradas de construtor e artefatos V4 de `vault/forge-build.json`. O manifesto reconstruído mede 69.010 bytes, SHA-256 `7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d`. O replay e o manifesto permanecem fora do Git. A captura pública de mercado do baseline foi feita no bloco 37277422. As verificações de rede, endereços, hashes de runtime, papéis, ativos e conta usam valores explícitos em `automation/config.cjs`.

No bloco 37277590, hash `0xb557abb28c52162016a84b5fe3c376944a44165c1423d60b0d346b4c6e1b52b0`, o AMM estava pausado, sem proposta ativa. Posição, margem e pending eram zero. Sequência 1, first consumida, risco em violação, mínimo 10 USDC. A janela conta do primeiro observedAt, inclusive até 13:29:47 UTC. Não se renova a partir da segunda leitura.

## Fronteiras

- Elysium 99801 é a fonte contratual. A rede 998 fornece L1Read externo. A Info API testnet constitui a outra fonte. Na Elysium, nativeAligned retorna true por construção e não comprova uma consulta nativa. Um recibo exige validação do evento, identidade, bloco canônico e estado, com finalidade avaliada separadamente.
- O D1 exclusivo contém um controle com geração, histórico de ciclos e checkpoints de recibos. A ausência de linha de controle interrompe os ciclos. O estado e a validade de posições vêm da cadeia. O banco do preview manual recebe somente o esquema manual.
- Limites desta fase incluem zero escritas públicas diárias, dry-run obrigatório, teto conservador de 500.000 unidades por simulação, sem autorização para ordens ou transferência. A segurança de uma assinatura futura não se baseará em mensagens de um único coordenador.
- Ficam fora da entrega Reporter, Verifier, Operator ativos, negociação, gestão de capital, alterações de papéis e autorização de mercado. A capacidade de executar ordens reais via Elysium ou CoreWriter permanece sem validação.
