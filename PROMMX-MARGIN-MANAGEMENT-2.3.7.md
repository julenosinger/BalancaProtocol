# PROMMX · gestão de margem de hedge

[Mainnet](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [Testnet](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801#testnet/liquidity) · [Evidências](automation/evidence/phase237.json)

## Como usar

Em Liquidity, Hedge Margin Management mostra margem livre, patrimônio, margem utilizada, manutenção, piso, déficit, posição, risco, conta, reconciliação, estado do Operator e última atualização. Refresh Margin consulta as fontes outra vez. View Hedge Account identifica a conta e o portal externo. View Funding History reúne o histórico público e as tentativas locais. Risk e o alerta de déficit na Overview levam à mesma seção.

Add Hedge Margin aparece à Treasury ou à própria conta dedicada reconhecida pela extensão. Uma carteira comum pode consultar todos os indicadores públicos e negociar dentro dos limites sem acesso administrativo. A permissão de visualizar o botão nunca substitui a prova de controle da conta de destino.

| Função | Mainnet | Testnet |
|---|---|---|
| Rede de leitura V5 | Elysium 99901 | Elysium 99801 |
| Origem do USDC | HyperEVM 999 | HyperEVM 998 |
| Treasury de origem elegível | 0x228DD6CfE98D736B2EF5e21e3E9e520528549822 | 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d |
| Conta dedicada HyperCore | 0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF | 0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73 |
| USDC, 6 casas | 0xb88339CB7199b77E23DB6E890353E22632Ba630f | 0x2B3370eE501B4a559b57D449569354196457D8Ab |
| CoreDepositWallet | 0x6B9E773128f453f5c2C60935Ee2DE2CBc5390A24 | 0x0B80659a4076E9E93C7DbE0f10675A16a3e5C206 |
| Destino | HyperCore Perps, DEX 0 | HyperCore Perps, DEX 0 |
| Margem livre / piso / déficit | 0 / 10 / 10 USDC | 0 / 10 / 10 USDC |

## Registro e controle

Na amostra, userRole retornou missing, o precompile HyperEVM userExists (0x0810) retornou falso, o modo foi default e não houve agentes listados em nenhuma das contas. As posições, Spot USDC, margem livre, manutenção e patrimônio eram zero. A associação no contrato V5 está verificada. Controle humano e registro ativo na corretora continuam sem comprovação.

**Primeira providência, sem transferência.** Verifique com a carteira dedicada correta se controla o endereço exibido. Use View Hedge Account e compare o mesmo endereço no [portal oficial Mainnet](https://app.hyperliquid.xyz/trade/HYPE) ou [Testnet](https://app.hyperliquid-testnet.xyz/trade/HYPE). Para o fluxo com a Treasury, a conta dedicada assina localmente uma mensagem de controle vinculada à origem, rede, plano, conta e Treasury. Nenhum direito financeiro é outorgado. A prova fica em memória por dez minutos e não interfere no trading público. Atualize o painel. Se o registro continuar ausente, mantenha o depósito bloqueado e valide a [ativação oficial](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/activation-gas-fee) em separado. Não há instrução para enviar dinheiro a uma conta sem controle demonstrado.

## Rota e autorização

A [interface da Circle](https://developers.circle.com/cctp/references/coredepositwallet-contract-interface) documenta depositFor(recipient, amount, 0). A integração toma como origem apenas USDC já disponível na HyperEVM correspondente. As verificações cobrem [endereços da Circle](https://developers.circle.com/cctp/references/hypercore-contract-addresses), [USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses), bytecode dos proxies e implementações, slots de implementação, token, casas decimais, pausa, DEX habilitada, encaminhamento, registro e bloco canônico. Os hashes e blocos estão no JSON da fase. A transferência ERC-20 simples para uma conta Elysium ou HyperEVM não comprova margem. CCTP de outra origem, depósito externo e transferência interna são operações separadas. O link externo não gera uma transação do PROMMX.

1. Depois do registro, a revisão só prossegue com dados recentes, conta em modo compatível, saldo e gas disponíveis. As Treasuries consultadas tinham zero USDC nessa origem. O piso de 10 USDC não inclui custos nem garante hedge.
2. Se faltar allowance, a aprovação é para a CoreDepositWallet e usa a quantia exata. Um saldo de aprovação parcial exige revisão antes da substituição. A simulação de leitura de approve para 10 USDC, sem envio, estimou 56.240 gas a 0,1 gwei nas duas redes, ou 0,000005624 HYPE cada. Isso não estima o depósito. O custo real e o teto serão recalculados na revisão. Uma aprovação ainda não utilizada pode ser revogada na carteira.
3. Só depois da aprovação finalizada é possível revisar depositFor. O usuário recebe pelo menos 180 segundos de revisão visual. Antes do pedido à carteira a aplicação confere novamente rede, V5, nonce, saldo, registro, destino, taxas, revisão, sequência, simulação e validade. Alterações materiais exigem outra revisão. Cada operação tem confirmação separada.
4. O registro local reserva a intenção antes da chamada à carteira. As abas compartilham um bloqueio por escopo. Em caso de resposta perdida, use o hash original em Check transfer. Não reenvie. A recuperação exige o envelope assinado, índice no bloco, receipt, eventos corretos e finalidade canônica.
5. O crédito requer o envio a Perps, lançamento correlacionável no extrato e aumento efetivo da margem. Se os identificadores de origem e do lançamento divergirem ou a margem não confirmar, a aplicação exige recuperação. A reconciliação exige uma leitura V5 nova de posição e margem compatíveis. Não se emite uma reconciliação financeira adicional pelo Preview.

Estados possíveis incluem Awaiting Review, Awaiting Wallet, Submitted, Pending Confirmation, Finality Pending, Credited, Reconciled, Failed e Recovery Required. Nenhum crédito real foi produzido para esta entrega.

## Gestão autônoma e histórico

O monitor existente observa o déficit sem depender do navegador. O modo autônomo de replenishment exige capital Spot dedicado, separado das reservas da AMM, autoridade com saldo e limites, transporte privado e crédito verificável. A rotina em margin236.cjs reserva a intenção antes do transporte e recupera operações incertas pela referência. O Preview não recebeu essa autoridade. Não há saldo ou mandato de capital ativo. Nenhuma alteração foi feita nos serviços agendados.

O painel cruza os snapshots V5 com extrato e fills das últimas 24 horas e eventos do mandato em até 1.000 blocos finalizados. O diário de envio é local à origem. Acompanhamento de uma nova operação manual depende de abrir ou reabrir o Preview para recuperar seu diário. A janela móvel de consulta não constitui um novo arquivo permanente desses lançamentos no D1. O histórico persistente anterior continua intacto. Aportes, conversões de margem e propostas de ordem não são P&L.
