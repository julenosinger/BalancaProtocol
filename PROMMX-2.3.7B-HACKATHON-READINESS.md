# Prontidão para avaliação · PROMMX 2.3.7B

**Decisão pendente.** A interação com uma extensão do titular e a liquidação nas duas direções ainda exigem evidência. O Preview utiliza ativos reais quando a rede selecionada é Mainnet.

[Abrir Mainnet em português](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/overview) · [Mainnet in English](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) · [Activity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/activity) · [Testnet](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=pt#testnet/overview)

## Roteiro verificável da banca

1. Use uma janela nova e confira o domínio do Preview. Em Overview, acompanhe Strategy Performance, Hedge Decision, preço, risco e reservas. A abertura e a navegação são públicas.
2. Explore Unified Balance, Liquidity e Hedge Margin Management, Trading, Risk e Activity. Os controles administrativos existentes são separados da permissão para negociar.
3. Para uma operação real, conecte a própria Rabby ou MetaMask. Confirme Elysium Mainnet 99901, HYPE nativo para gas e o endereço do ativo de entrada. Confira os decimais abaixo. A rede HyperEVM 999 é uma fonte das leituras de hedge e não é a rede da transação de swap.
4. Escolha uma das direções e informe o valor. A indicação rápida usa dados observados. A confirmação depende de quatro assinaturas, validação do contrato, saldo de entrada, margem, limites e simulação atual. Verifique que o destino do swap é a AMM. Não autorize um valor diferente do revisado.
5. Se houver aprovação, conferir token e spender. Esperar seu recibo e conferir a revisão independente de swap. A assinatura de aprovação não comprova negociação. Se o pedido na extensão estiver expirado, recusar. Se houver hash ou dúvida sobre envio, verificar Activity antes de qualquer nova tentativa.
6. Conferir no explorador destino, remetente, status, hash canônico do bloco, eventos de swap e taxa real. Acompanhar a finalidade. Comparar as mudanças das reservas, saldo, allowance e histórico. O diário local da carteira pode não estar presente em outro dispositivo.

## Redes e contratos

| Item | Mainnet 99901 | Testnet 99801 |
|---|---|---|
| AMM V5 | `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` | `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC` |
| WHYPE, 18 decimais | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` | `0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234` |
| USDC, 6 decimais | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| Explorador | [Elysium](https://elysium.kinetiq.xyz/) | [Elysium Testnet](https://testnet.elysium.kinetiq.xyz/) |
| Bloco de controle | 31.860.710 | 38.388.417 |
| Reservas | 0,01 WHYPE e 0,70 USDC | Ambas zeradas |
| Mercado e margem | Aberto, 11,8 USDC livres, mínimo 10 | Pausado, conta não registrada e margem 0, mínimo 10 |

Dados pontuais de [Actions 51952918371](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918371). Testnet requer registro e verificação do endereço dedicado nessa rede, cobertura de margem com ativos de teste, fontes consistentes, quorum testnet e avaliação dos limites. O administrador precisaria revisar a abertura autorizada e a capitalização das duas reservas na ordem permitida pelo contrato. O aplicativo também detectou em Testnet divergência mark/oracle superior a 1% na tentativa de venda. Aguardar convergência das fontes sem aumentar a tolerância e validar novamente uma cotação em cada sentido. Nenhuma ação de ativação, financiamento ou mudança de limite foi executada.

## Integrações e limites

- O cliente verifica identidade e altura via ArbSys. O contrato AtomicProofs verifica a cadeia e o hash da âncora ArbSys. A observação externa de referência combina Hyperliquid Info e HyperEVM L1Read. As verificações cruzadas e o evento de reconciliação permitem demonstrar a ligação entre dados de hedge e proteção das reservas.
- A política pública contínua permite trader fora dos papéis da Treasury. A carteira do proprietário não precisa permanecer conectada para atender o público. A assinatura de evidência é off-chain. Cada usuário paga seu gas. A indisponibilidade de uma fonte pode interromper a cotação legitimamente.
- O lote de hedge externo é distinto do tamanho de swap. A [calibração da 2.3.7](DYNAMIC-RISK-CALIBRATION-2.3.7.md) registrou exemplo de 0,15 HYPE para alcançar o nocional externo. Esse exemplo é histórico. Não representa preço atual nem tamanho recomendado. O Operator segue revogado. A operação autônoma de hedge não foi ativada.
- O [histórico de trabalho preexistente e regulamento](HACKATHON-READINESS-2.3.6.md) está preservado. Não há certificação de elegibilidade, premiação ou conclusão da observação de 72 horas nesta entrega.

## Pendências financeiras

- [ ] Venda confirmada no provedor real, recibo finalizado e estado posterior verificado.
- [ ] Compra confirmada no provedor real, recibo finalizado e estado posterior verificado.
- [ ] Evidência da experiência de assinatura e de inclusão na janela curta em condições humanas reais.
- [ ] Confirmação de ponta a ponta com carteira comum financiada sem vínculo com a Treasury.
- [ ] Confirmação dos tempos de preparação sob carga, inclusive disponibilidade das seis velas por signatário.

As verificações técnicas, métricas e limitações estão nos relatórios de [execução](PROMMX-2.3.7B-SWAP-EXECUTION.md), [desempenho](PROMMX-2.3.7B-PERFORMANCE.md) e [regressão](PROMMX-2.3.7B-REGRESSION-REPORT.md).
