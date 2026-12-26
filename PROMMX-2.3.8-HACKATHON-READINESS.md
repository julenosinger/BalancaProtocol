# PROMMX 2.3.8 · Roteiro de avaliação

**Classificação pendente.** O aplicativo da versão 21 está no Preview [37b6217af3bc](https://github.com/julenosinger/BalancaProtocol/commit/37b6217af3bcc623762cda80c9d7e8065783c7e8). O titular ainda precisa validar o uso da extensão. Não há comprovação de liquidação, estabilidade de 24 horas ou tempo confortável para conferir uma transação V5 já aberta na carteira.

## Visita sem autorização administrativa

1. Abra [Mainnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) em uma janela limpa. Inglês é o padrão. Em Settings, a escolha explícita de idioma persiste. O parâmetro de idioma no endereço vale para a visita.
2. Examine o mercado WHYPE/USDC e os gráficos. Verifique rede, carimbo e disponibilidade das fontes. Em [Mainnet · activity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/activity) confira o histórico separado da carteira. Não confunda saldo individual, saldo da pool e margem dedicada.
3. Conecte sua própria Rabby ou MetaMask na Elysium Mainnet, chain ID 99901. Tenha HYPE nativo para gas e saldo do ativo de entrada. Verifique endereços por meio do manifesto e da própria extensão. A Treasury não precisa estar conectada.
4. Uma cotação indicativa pode usar o livro antes da verificação assinada. A indicação de um preço sem profundidade ou com mercado pausado não autoriza a operação. Em caso de saldo antigo ou fonte indisponível, aguarde a recuperação. Não reconecte ou aprove tokens repetidamente.

## Validação financeira pelo titular

A experiência já publicada utiliza o caminho direto do contrato V5. Quem desejar apenas avaliar a interface deve cancelar a revisão. Qualquer transmissão exige decisão na própria extensão. Uma transação enviada tarde pode reverter e consumir gas.

| Item de conferência | Mainnet |
| --- | --- |
| WHYPE · 18 casas | 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 |
| USDC · 6 casas | 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65 |
| AMM V5 | 0xC80648b76312C2F0D8867811e0a4488F6CA001F6 |
| Mandato | 0xaD83788CcAE7A419D91CF4D3b76073641f0E571E |

1. Para a venda de teste, selecione WHYPE em You pay e insira 0,001. Confira saldo atual, allowance para o AMM, USDC mínimo, taxa da pool, gas e conta. Se a allowance ainda cobrir a entrada, espere a revisão de swap diretamente. Rejeite qualquer aprovação desnecessária. O seletor de swap observado foi 0xa6b3ad6a, com destino AMM e valor nativo zero.
2. A revisão econômica de três minutos permite ler antes de pedir a extensão. Após o vencimento da evidência, use a opção de renovar dentro dos limites. Se os termos piorarem, revise novamente o custo, a saída mínima e os limites antes de decidir. Se faltar tempo na extensão, rejeite. Não confirme sob pressão de um contador nem assine uma solicitação vencida.
3. Aguarde o hash do swap e a finalidade em [Elysium Explorer](https://elysium.kinetiq.xyz/) e na Activity antes de continuar. Diante de envio de resultado incerto, pesquise a conta e o nonce antes de qualquer repetição. A transação de aprovação, de seletor 0x095ea7b3, é uma operação distinta.
4. Para a compra, inverta os ativos e escolha orçamento em USDC. A verificação pública usou 0,074 como teto de exemplo. A saída depende da cotação do momento. Se a allowance de USDC seguir zerada e o titular decidir operar, confira a aprovação exata no token, o AMM como spender e o valor calculado. Após a inclusão verificada, confira a nova revisão de compra. Um aumento que ultrapasse o valor aprovado exige nova decisão. Não conceda aprovação ilimitada.
5. Uma terceira validação requer uma carteira comum controlada por seu próprio titular, com saldo e gas. Repita a direção escolhida sem conectar a Treasury. O endereço do usuário não deve alterar a política de quatro assinaturas.
6. Para verificação independente, compartilhe apenas os hashes públicos e a rede. Confira por dois RPCs o bloco canônico finalizado, remetente, destino, status 1, eventos Swap e AtomicTrade, débitos, créditos, gas efetivamente pago, allowance remanescente, atualização das reservas e Activity. Nunca forneça chave, frase de recuperação ou acesso remoto.

## Integração Elysium e operação contínua

O contrato executa swapAtomic com observação, atualização de margem e preços verificáveis. O cliente também confere identidade da rede e âncoras de bloco. A conferência de posição e margem usa Hyperliquid Info e leituras L1Read em HyperEVM. Os endereços e referências de cada plano permanecem segregados. Os quatro signatários autorizados produzem provas fora da cadeia sem abastecimento por trader. A existência de um quórum não assegura a disponibilidade de todas as fontes.

## Testnet

[Testnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview) · [Testnet · activity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/activity) · [Explorador de Testnet](https://testnet.elysium.kinetiq.xyz/)

Na Elysium Testnet 99801, o AMM 0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC e o mandato 0x495345867327EDC68116497b1e2fF46C788364B0 são separados. A leitura confirmou pausa e reservas zeradas. O cadastro HyperCore e a margem necessária não estavam disponíveis no checkpoint que verificou ambas as fontes. Respostas pontuais L1_UNAVAILABLE não equivalem a uma nova medição de saldo zero.

Antes de uma ativação, é preciso recuperar e confirmar seis candles fechados locais, convergência de marcação e oráculo, registro da conta de hedge e margem livre verificada. Revalidar identidades, permissões e riscos. Preparar sob revisão administrativa separada a retomada da negociação e o provisionamento das reservas de teste na sequência permitida pelo contrato. Verificar o estado entre etapas e só abrir a avaliação de negociação quando houver liquidez, quatro provas válidas e simulação. Nenhuma dessas operações foi solicitada à carteira. Não transferir capital da Mainnet.

## Condições de aprovação

- [x] Interface em inglês com português opcional. Campo de quantidade e geometria preservados.
- [x] Leituras públicas, múltiplos traders, verificações de margem e simulações nas duas direções da Mainnet.
- [x] Protótipo para consentimento demorado exercitado em laboratório, sem autorização persistente da Treasury.
- [ ] Janela de confirmação humana suficientemente longa na extensão real, sem troca de calldata.
- [ ] Venda, compra e operação independente com recibos, finalidade, reconciliação, custos e histórico.
- [ ] Metas de latência em amostra representativa e disponibilidade contínua das fontes.
- [ ] Janela de 24 h da versão final e conclusão separada da observação de 72 h.
- [ ] Prontidão financeira da Testnet.

A revisão das 24 h foi agendada para 27/12/2026 às 15h05 de Brasília. Ela deve registrar qualquer lacuna de tempo ou restrição de acesso. Uma nova permissão financeira ou implantação do protótipo exigiria decisão posterior e auditoria específica.
