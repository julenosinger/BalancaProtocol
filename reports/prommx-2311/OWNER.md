# Validação da interface e recuperação pelo proprietário

## Swap da Mainnet

Use o endereço da 2.3.11 apenas se a publicação constar como confirmada em FINAL.md. As versões [2.3.9](https://prommx-swap.julenosinger.workers.dev/) e [2.3.10](https://prommx-2310-preview.julenosinger.workers.dev/) continuam separadas.

1. Confira o domínio, a conta conectada e a Elysium Mainnet 99901. Use uma conta que controle. Nunca informe a chave em um formulário ou em uma conversa.
2. Confira saldos, token de entrada e saída, limite da pool e validade da cotação. Para a compra, compare o valor no V5 com o livro externo. Para a venda, confira o piso externo e o mínimo do V5. Acompanhe a proporção que a tarifa representa no débito total.
3. Uma aprovação, quando necessária, deve ser exata e direcionada ao adaptador pessoal calculado pelo contrato. A carteira paga o gas dessa aprovação. Revise estimativa, limite, taxa máxima e prioridade na extensão. Cancele se houver divergência.
4. Antes de assinar uma intenção confira rede, contrato, valor máximo, taxa da pool, taxa do executor já incluída, recebimento mínimo, slippage e validade. Recusar a assinatura interrompe o fluxo. Uma aprovação anterior pode continuar ativa. O histórico de pedidos assinados não deve ser apagado.
5. Se optar por uma operação financeira, espere a inclusão. Confira separadamente a finalidade e compare o evento Settled, Swap, transferências, recibo, saldos e Activity. Não envie de novo se a resposta se perder. Cancele uma ordem assinada somente entendendo que a inclusão da liquidação pode ocorrer antes do cancelamento.
6. Repita na direção oposta somente como nova decisão financeira do proprietário. A versão 2.3.11 não usou as autorizações consumidas pelas fases anteriores.

## Liquidez pública

O indicador de implantação e o manifesto permanecem inativos até que o contrato paralelo e o serviço de provas correspondente sejam efetivamente verificados. Não transfira tokens para um endereço de simulação. A seção da Treasury gerencia o V5 existente. Um usuário externo não pode abrir uma participação nele.

Após a implantação e a verificação do novo domínio, siga [LIQUIDITY-VALIDATION.md](LIQUIDITY-VALIDATION.md) para comparar valores de entrada, somatório de shares, eventos, taxas, carência e saída. A operação só fica completa com integração do novo mercado ao fluxo de provas e swap, comprovação dos direitos de resgate e validação das transações autorizadas.

## Dados de ativação pendentes

São necessários endereços públicos distintos de implantação e de uma conta externa de risco própria da nova pool, com ao menos 10 USDC de margem disponível, posição zerada e sem ordens. Não fazer novos aportes. Confirmar os papéis, preço inicial de WHYPE em unidades mínimas de USDC e limites para o checkpoint. Calcular o nonce e os endereços derivados em dois RPCs. Gerar os dados de criação com os endereços reais e apresentar uma única autorização específica de implantação e configuração. A autorização para publicar o Worker não cobre esses atos.

Se os dados mudarem, descartar o orçamento. Depois de cada inclusão verificar o endereço e o código, reconciliar a finalidade por dois provedores e reestimar o próximo passo dependente. Em conflito, parar sem reenviar. Manter a configuração da 2.3.11 desativada até a validação do perfil de risco, dos quatro participantes e do checkpoint. Não alterar os serviços anteriores para atender o novo domínio.
