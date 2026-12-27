# PROMMX 2.3.9 · Swap público na Elysium Mainnet

27 de dezembro de 2026 · 99901 · [Aplicativo publicado](https://prommx-swap.julenosinger.workers.dev/) · [Verificação da publicação](https://github.com/julenosinger/BalancaProtocol/actions/runs/52138990111) · [Verificação dos recibos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52137373459)

A rota financeira está aberta na interface original com o executor dedicado em modo LIVE. Nenhum endereço precisa de liberação individual da Treasury. A autorização de cada usuário continua necessária. Foram liquidadas duas operações de 0,002 WHYPE, uma por carteira independente. Ambas foram transmitidas uma única vez pelo executor privado antes da liberação pública e atingiram finalidade em dois RPCs. O histórico retornou uma ocorrência por hash.

| Recibo | Débito total | Recebimento | Consentimento até inclusão | Inclusão até finalidade observada |
|---|---:|---:|---:|---:|
| [Venda · bloco 32.392.996](https://elysium.kinetiq.xyz/tx/0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25) | 0,002686034474 WHYPE | 0,138891 USDC | 10,605 s | 46 min 21,111 s |
| [Compra · bloco 32.393.401](https://elysium.kinetiq.xyz/tx/0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8) | 0,195396 USDC | 0,002 WHYPE | 9,974 s | 45 min 25,228 s |

O custo total do executor foi 0,000893996424 HYPE. O saldo após a validação foi 0,003106003576 HYPE. Não houve novos aportes, contratos, wrap, aprovações ou intervenções administrativas nas reservas. As permissões dos dois testes estão consumidas. Não repetir a execução.

## O que foi verificado e o que segue em aberto

O build público de `00ebb2d9f6c84780f7685a16877644259011bbaf` reproduziu o hash da interface em produção. A verificação principal passou com 1.266 testes Node, 147 Foundry e 60 cenários UX. Na suíte histórica do navegador, oito casos passaram. O teste margin237 segue esperando a mensagem de conta sem cadastro, enquanto a conta consultada está registrada e verificada, com modo desativado. Não há certificação de zero regressões.

As duas coletas das quatro provas ultrapassaram 5 s e duas das quatro primeiras cotações excederam 1 s. Os dois envios começaram em menos de 280 ms após as provas. Os testes reais usaram ECDSA em infraestrutura privada. A validação no Chrome separou leitura pública, telas sem extensão e histórico com endereços reais. Faltam medições da revisão e da extensão conectada e uma operação real por carteira de contrato. A reciclagem completa das receitas continua sem demonstração. Não há certificação profissional ou confirmação de elegibilidade no evento.

## Evidências e recuperação

- [PROMMX 2.3.9 · Implementação final](PROMMX-2.3.9-FINAL-IMPLEMENTATION.md)
- [Liquidações financeiras reais · 99901](PROMMX-2.3.9-MAINNET-FINANCIAL-VALIDATION.md)
- [Diagnóstico da coleta e regressões](PROMMX-2.3.9-SOURCE-IDENTITY-ROOT-CAUSE.md)
- [Executor e gas](PROMMX-2.3.9-EXECUTOR-AND-GAS.md)
- [Regressões · resultado qualificado](PROMMX-2.3.9-ZERO-REGRESSION-REPORT.md)
- [Segurança, interrupção e recuperação](PROMMX-2.3.9-SECURITY-AND-ROLLBACK.md)
- [Demonstração e elegibilidade](PROMMX-2.3.9-HACKATHON-READINESS.md)
- [Desempenho medido na Mainnet](PROMMX-2.3.9-PERFORMANCE-FINAL.md)
- [Publicação do Swap na Mainnet](PROMMX-2.3.9-PUBLIC-RELEASE.md)
- [Recibos, transferências, endereços, serviços, métricas e hashes](mainnet.json)
- [Trechos sanitizados das verificações](checks.txt)

A ação de empacotamento grava COMMIT.txt, TREE.txt, CHANGES.txt e SHA256SUMS junto com os fontes públicos, capturas da suíte e do ambiente publicado, recibos e relatórios. Conferir o conteúdo extraído com `sha256sum --check SHA256SUMS`. Os módulos privados estão preservados separadamente pelo titular. O procedimento de recuperação não exige repetir operações financeiras.
