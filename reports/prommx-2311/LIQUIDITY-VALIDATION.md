# Liquidez pública 2.3.11 · validação da carteira

Esta fase preserva as reservas da instância V5 original. Os controles da Treasury existentes operam somente essa instância. A área **Public liquidity** representa uma segunda pool com contabilidade própria. Um participante não recebe direitos sobre a primeira.

O arquivo de versão `vault/public-lp2311.json` começa inativo, sem endereços para o controlador ou a nova pool. Nessa condição o aplicativo só exibe a identificação de que a liquidez pública ainda não foi implantada. Não existe formulário público ativo nem destino para uma aprovação nesse painel. Não envie tokens diretamente a um contrato, à Treasury ou a uma conta de serviço.

## Antes de habilitar depósitos

1. Conferir a aprovação específica para qualquer implantação ou configuração. Conferir rede 99901, hashes do código final e do runtime, contratos independentes, signatários e conta de hedge separada. O endereço da antiga pool nunca pode ser o destino.
2. Confirmar os recibos das novas implantações e da ativação. Conferir controlador como Treasury exclusiva da nova instância, mandatos, papéis, limites, ausência de autorização de movimentação externa e código das implementações dos tokens.
3. Validar o domínio das quatro provas, a fonte de margem, a conciliação e o caminho de swaps para a nova pool. Verificar a posição de hedge, as reservas livres e a possibilidade de saída mesmo com a negociação suspensa. Confirmar a autorização para abrir o acesso após essa validação.
4. Em uma publicação isolada, fixar `controller`, `pool`, `mandate`, `proofs` com checksum e os quatro Keccak-256 de runtime correspondentes em `hashes`. Fixar `bootstrapPrice` em micro-USDC por WHYPE como string decimal positiva. Somente então ativar o perfil aprovado e recompilar a prévia. Nenhuma destas propriedades é lida de uma extensão, parâmetro de URL ou armazenamento local.
5. Conferir a publicação, os dois RPCs, o bloco canônico, os limites contratuais e as capturas antes de efetuar ações financeiras. Se algum vínculo divergir, manter a versão inativa. Esses passos não autorizam movimentação de ativos.

## Roteiro do proprietário após ativação

- Entrar na [liquidez da versão 2.3.11](https://prommx-2311-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity). Conectar uma carteira própria em Elysium Mainnet. Conferir a seção **Public liquidity** e a posição da conta. O formulário superior da V5 continua restrito à Treasury.
- Selecionar **Add liquidity** no painel público. Digitar WHYPE ou USDC. Ponto e vírgula decimal são aceitos. MAX considera os dois saldos e os limites livres. As quantidades finais aparecem no quadro de revisão. A conversão para USD usa o preço de referência disponível e pressupõe 1 USDC próximo de um dólar. Ela não determina a emissão de cotas.
- Conferir quantidades exatas, cotas mínimas, impacto na participação, controlador, destinatário e teto de gas de cada transação. Quando necessário, revisar uma aprovação exata por ativo. Uma allowance anterior positiva e insuficiente é zerada primeiro. A aprovação permanece até consumo ou revogação. É possível recusar a próxima etapa sem fazer o depósito. Conferir aprovações remanescentes na carteira.
- Confirmar a transação `join` separadamente. Os dois ativos e a emissão das cotas são atômicos. Uma mudança de revisão invalida o pedido. Após inclusão, conferir o evento `Joined`, os dois débitos, as reservas e a posição. A inclusão e a finalidade são estados diferentes.
- Cada adição reinicia o prazo de uma hora para **toda** a posição. As cotas são internas e intransferíveis. Um swap executado pela nova pool altera as reservas e pode produzir uma taxa em USDC. Não confundir essa receita com remuneração do executor, gas ou lucro líquido. A principal evidência é o evento de operação da nova pool e o aumento da receita on-chain.
- Em **Remove liquidity**, escolher 25%, 50%, 75% ou 100%. Conferir cotas consumidas e mínimos de principal por ativo. O contrato paga junto todo o crédito de taxas, inclusive em uma saída parcial. As quantidades de principal refletem a composição atual da pool. Uma posição sem autorização de saída ou com ativos comprometidos não pode ser resgatada de imediato.
- Conferir a transação `exit`, o evento `Exited`, quantidades entregues por ativo, taxas recebidas, nova posição e Activity. Para uma saída total, verificar saldo individual de cotas zero. As operações são voluntárias e cada aprovação ou movimentação consome gas.

## Gas para a carteira do participante

Em cada aprovação, depósito ou resgate, os dois RPCs estimam a transação individual usando o remetente e os dados exatos. A revisão diferencia o consumo estimado, o limite solicitado, o preço por unidade, o teto por unidade e o custo máximo em HYPE. Confira esses campos antes de consentir. A aplicação consulta a rede novamente antes de abrir a extensão. Aumento nos limites exige nova revisão. Na extensão, recuse alterações acima do que autorizou. O gas de aprovações é separado do gas do depósito.

A Activity separa custo estimado, teto revisado, teto solicitado, preço efetivo e custo comprovado após inclusão. A diferença corresponde ao valor pago menos a projeção do pedido. Alterações de gas introduzidas pela extensão podem exceder o pedido. Se a comprovação for insuficiente ou os provedores divergirem, o custo não será apresentado como definitivo. Confira a transação e o recibo no explorador. Uma reversão também pode consumir gas.

## Histórico e recuperação

O painel lê os totais individuais diretamente do controlador. A lista local de Activity acompanha transações iniciadas neste dispositivo. Os eventos do controlador no explorador permitem conferir o restante do histórico. Uma transação pendente conserva sua reserva de nonce ao recarregar o aplicativo. Se a extensão não devolver o hash, usar **Recover by hash** no painel público com o hash original. O aplicativo verifica rede, remetente, destino, nonce, valor, calldata, bloco e eventos por dois provedores. Não reenviar uma transação incerta. Evitar operações concorrentes da mesma conta em outras abas, endereços ou dispositivos. O navegador não consegue impor um bloqueio entre origens diferentes.

Se houver falha, interromper somente a publicação paralela, preservar o histórico e os dois contratos existentes e reconciliar as operações. Desativar o painel não cancela uma transação transmitida, não revoga uma aprovação ERC-20 e não impede o titular de usar uma saída já habilitada em contrato. Consultar o código e ABI publicados, conferir os limites e simular a operação antes de qualquer assinatura. Nenhuma chave privada deve ser compartilhada.
