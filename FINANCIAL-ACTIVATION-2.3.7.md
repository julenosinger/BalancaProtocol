# PROMMX · ativação financeira e segurança

## Estado da release

A [aplicação](https://prommx-237-preview.julenosinger.workers.dev/) usa apenas o Preview isolado. Não houve implantação de contrato, assinatura de depósito, transferência, alteração de parâmetros, concessão ao Operator ou modificação de serviços privados. As consultas de swap usaram o mecanismo público de provas já habilitado, sem aprovação de token ou transmissão.

| Rede | AMM / bloco V5 lido | Capital contabilizado | Revisão / sequência | Estado |
|---|---|---|---|---|
| Elysium 99901 | [0xC80648b76312C2F0D8867811e0a4488F6CA001F6](https://elysium.kinetiq.xyz/address/0xC80648b76312C2F0D8867811e0a4488F6CA001F6) / 31.492.486 | 0,01 WHYPE + 0,70 USDC | 8 / 1 | Aberto, Operator revogado |
| Elysium 99801 | [0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC](https://testnet.elysium.kinetiq.xyz/address/0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC) / 38.281.256 | 0 / 0 | 5 / 1 | Pausado, Operator revogado |

Os blocos de estado são observações e possuem checkpoints finalizados distintos no JSON. O ledger da V4 Testnet mantinha 0,004 WHYPE e 5 USDC livres no bloco finalizado 38.279.857. Não houve migração. [Abertura](https://elysium.kinetiq.xyz/tx/0xbdc0968504741141f6cdb2bd43630a68d2255a34eccd4fd3d5bba73b890324ab), [WHYPE](https://elysium.kinetiq.xyz/tx/0xb6a76c3d244ee3e7acaefa84123bc3f86b54440fa643677116b59818985e07d1) e [USDC](https://elysium.kinetiq.xyz/tx/0xb898d0b0a4dea8c70ab10894ec6d298d866a9f7d665311c1083431deac58d7d2) são transações anteriores do proprietário.

## Swaps públicos

Os dois quóruns informaram CONTINUOUS_PUBLIC, quatro correspondências de identidade por rede, automaticProofs habilitado, sem permit temporário. A transação continua a cargo da carteira do trader. Nenhuma dependência de ativação do Operator foi adicionada.

- Compra Mainnet de 0,001 WHYPE. As quatro assinaturas foram recuperadas contra os signatários esperados em 10,487 s no fluxo completo da consulta. Entrada máxima de 70.707 micro-USDC, mínimo de 0,001 WHYPE, sequência solicitada 2 e revisão 8. A simulação pública parou em ERC20 insufficient allowance. Nenhuma evidência de execução ou rentabilidade decorre dessa cotação expirada.
- Venda Mainnet de 0,001 WHYPE. O coordenador impediu o aumento do estoque em assembly com INSUFFICIENT_MARGIN. Não foi possível repetir após crédito real porque nenhum crédito foi autorizado ou comprovado.
- Testnet de 0,0005 WHYPE nos dois sentidos. Houve RPC_KINETIQ_BLOCK_UNAVAILABLE na primeira compra. Nova consulta identificou MARKET_PAUSED, também observado na venda. Não há reserva V5. O livro sem ofertas de venda e a divergência em cerca de 44,76% persistem. A marca indicativa é informativa e jamais gera calldata. Somente a Mainnet produziu quatro assinaturas nesta rodada.

## Fontes e precompiles

- ArbSys conferiu a rede e altura da Elysium. As consultas em 99901 e 99801 foram independentes. Os resultados brutos e âncoras estão no [registro de evidências](automation/evidence/phase237.json).
- Na Testnet, a [leitura nativa](https://prommx-237-preview.julenosinger.workers.dev/api/v5/native?network=testnet) confirmou mark 72,636, oracle 131,495, posição e margem zero. O livro é incompleto. A resposta nativa da [Mainnet](https://prommx-237-preview.julenosinger.workers.dev/api/v5/native?network=mainnet) não apresentou status decodificável. Dados ausentes permanecem indisponíveis.
- HYPE utiliza índices 159 e 135 e duas casas para quantidade. O painel identifica Hyperliquid Info e HyperEVM L1Read. Não se usa um preço de uma rede para desbloquear outra. O mark e o oracle são grandezas diferentes. O diagnóstico de livro incompleto é opcional e separado da validação estrita de execução.
- A consulta [EL1Write](https://elysium.kinetiq.xyz/docs/el1write) da Testnet identificou lanes 0x3333 e 0x3334 no registro 0x3335 e linkOf zero para AMM e mandato. Na Mainnet as leituras retornaram bytes vazios. Não há comando nativo confirmado. Encaminhar uma intenção não comprova fill. A escrita exigiria um vínculo legítimo, autoridade, orçamento, confirmação de execução e reconciliação.
- Referências oficiais de [leitura](https://elysium.kinetiq.xyz/docs/el1read-contract-specs), [ABI](https://elysium.kinetiq.xyz/docs/el1write-abi-reference), [negociação](https://elysium.kinetiq.xyz/docs/el1write-trading-on-hypercore) e [exchange Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint). O provedor externo não é uma implementação nativa Elysium.

## Autorizações iniciais consolidadas

| Etapa | Condição e escopo | Custo, efeito e reversibilidade |
|---|---|---|
| 1. Controle | Cada conta [dedicada](PROMMX-MARGIN-MANAGEMENT-2.3.7.md) deve estar sob controle demonstrado e registrada no HyperCore correto. | Verificação local sem transferência. Não financiar enquanto houver missing. |
| 2. Margem manual futura | Origem HyperEVM da mesma rede, conta dedicada ou Treasury autorizada, USDC próprio não comprometido. Déficit observado de 10 USDC. Usar o endereço de contrato da tabela de margem e somente DEX 0. | Simulação de aprovação exata de 10 USDC estimou 0,000005624 HYPE em cada rede. Saldo de USDC de origem zerado. Depósito sem simulação válida. Nova cotação obrigatória. Aprovação revogável e depósito final irreversível. |
| 3. Reposição automática opcional | Apenas saldo Spot dedicado, protegido por mandato separado, teto por uso e acumulado, referência única, vencimento e parada. Nenhuma reserva própria foi autorizada. | Nenhum valor liberado. Exige capacidade privada de débito e validação do crédito, fora do Preview. Parar antes de nova reserva de intenção. |
| 4. Operator | Não ativar com estes limites. Se houver escala, definir um agente API dedicado e revogável, Operator V5 próprio, escopo de redução, tamanho máximo, duração, gas, slippage e limite diário. Respeitar o menor limite. | Sem permissão concedida ou estimativa de uma ordem elegível. Revogar o agente na corretora e o mandato via governança. Verificar pendências antes de qualquer nova emissão. |
| 5. Testnet V5 | Treasury Testnet, apenas depois de preços e profundidade válidos. Revisar resume separadamente e cada aporte com tokens de teste. Não usar a V4. | Sem valor autorizado, sem plano de aporte enquanto as condições falharem. Pausa futura requer permissão e transação próprias. |
| 6. Participações | Os contratos experimentais permanecem isolados. Nenhum direito sobre capital anterior. | Implantação e risco patrimonial exigem revisão própria. Nenhuma implantação foi solicitada. |

## Executor e recuperação

Os módulos privados [V5Executor e V5Finality](automation/v5/operator-ports237.mjs) possuem builds por rede. Não foram publicados nem ligados ao Preview. A conexão exige configuração separada, leitura autenticada onde aplicável, D1 com o diário privado, controle ativo e API agent independente do Operator e dos papéis V5. O modo financeiro permanece desativado. A lógica confere o plano, identidade, domínio da exchange, agente aprovado, ordem IOC única, autorização do mandato, horário, lote e nocional. A reserva atômica só aceita uma intenção IOC_UNCERTAIN já registrada, limita a taxa diária e impede a reutilização da intenção. A proposta em Elysium pode consumir gas do Operator. O envio de ordem assinado à exchange é distinto de uma transação EVM. Os quatro serviços de provas não precisam receber HYPE para assinar EIP-712.

Se houver timeout, consultar primeiro o diário e cloid e depois os fills e posição em duas fontes. Uma resposta ok não equivale a preenchimento. Não reenviar automaticamente. O serviço de finalidade obtém duas perspectivas para o verificador existente. A imagem privada e o esquema SQL permanecem locais. Controle de custos, compatibilidade do agente real, crédito de margem, ordens e finalidade multiambiente ainda precisam de ensaio autorizado. Esta é uma revisão de engenharia e testes, sem auditoria profissional independente.

## Participações

Os ensaios de Participation e RevenueParticipation cobrem segregação de doações, resgates, perdas, receita e conservação de ativos. O cenário de arredondamento retém exatamente um micro-USDC no vault isolado. Publicar requer revisão da política de resíduos e autorização independente. Nenhum provedor adquiriu direito sobre V4 ou V5.
