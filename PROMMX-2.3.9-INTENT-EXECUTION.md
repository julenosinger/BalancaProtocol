# PROMMX 2.3.9 · Ciclo do intent e controle do titular

## Fluxo disponível no laboratório

1. Conectar uma carteira EOA, escolher a rede e informar o valor. A cotação indicativa usa profundidade e custo atual. Uma avaliação baseada somente em marcação não pode autorizar uma ordem.
2. Conferir o saldo, a rede, a fábrica, o endereço previsto e a autorização do clone no bloco de referência. A aprovação existente para o AMM não autoriza outro endereço. Havendo margem suficiente na autorização do próprio clone, o aplicativo segue diretamente para a revisão.
3. Se necessário, revisar o gasto máximo e o custo da aprovação. Uma autorização parcial anterior pode exigir zerar e confirmar antes de conceder o teto exato. Cada transação é separada e depende do titular. Depois do recibo e de nova leitura da allowance, a interface conserva os parâmetros e abre a revisão da intenção.
4. Conferir entrada máxima, tamanho, saída mínima, slippage, teto de taxa da pool, recompensa incluída, destinatário, AMM, verificador, adaptador, nonce e expiração. A extensão recebe eth_signTypedData_v4. O serviço só recebe o pacote quando o endereço e a rede continuam válidos após a resposta da extensão.
5. O executor admite a intenção assinada, consulta as quatro fontes, compara identidade e limites, simula execute em dois clientes e limita gas. Nenhum usuário precisa assinar uma transação que já carregue provas prestes a expirar. O executor envia usando sua própria conta. Se o preço sair do limite a intenção não é ampliada.
6. O diário registra o hash antes de aguardar a resposta do RPC. O executor confere transação, bloco, dois recibos finalizados, evento Settled, Swap, AtomicTrade e débitos líquidos de Transfer. O cliente confirma o contrato e os limites nos eventos, atualiza o histórico da rede e solicita a atualização de saldos e reservas. Um hash sem essas verificações não comprova a troca.

## Cancelamento e falhas

A opção de cancelamento está integrada à Activity da versão configurada. Uma transação explícita do titular chama cancel(nonce). Se uma execução vencer a corrida, a outra tentativa reverte. A taxa do gas pode ser cobrada pela rede. A aprovação do token é independente. Não repetir uma transação com resultado incerto. A recuperação consulta o servidor e pesquisas de logs finalizados em páginas de até mil blocos. Uma intenção recusada pelo serviço ou com tentativa revertida pode continuar válida até ser cancelada ou vencer. O bloqueio entre abas usa Web Locks. O diário local separa chainId, verificador e titular.

O laboratório perdeu deliberadamente a resposta de envio de uma compra após aceitação no Anvil, abriu a fila SQLite novamente, reconciliou o hash e verificou um único envio em cada perfil. O cliente recuperou aprovações e liquidações com o serviço de status indisponível. O cancelamento foi incluído na VM e reconhecido pelos registros de evento. Os dois clientes RPC locais consultaram a mesma cadeia de laboratório. Esse teste não comprova independência de provedores públicos.

## Evidência da integração

- [20 compras e vendas no navegador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198288). Os perfis 99801 e 99901 executaram as duas direções com espera real de 5, 15, 30, 60 e 120 s dentro do adaptador. As dez aprovações exatas tiveram recibos locais. Os dez usuários com autorização suficiente pularam a etapa. Cada caso assinou uma vez. Nenhum pacote precisava de aprovação da Treasury.
- [Recuperação local](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198342) e [26 recusas verificadas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002397898). O laboratório força falhas específicas do transporte, insuficiência de saldo, falta de autorização, custo não coberto, cancelamento, rejeição, preço fora do limite e provas duplicadas ou expiradas. Os erros de margem, liquidez, candles e quórum nesse ensaio são injetados no transporte e não substituem verificações financeiras independentes.
- [Snapshot da Mainnet](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003583786). Venda local sobre V5 publicado, com provas verdadeiras e titular descartável. O identificador no evento não é hash de transação pública.

A matriz local chama o módulo perform da carteira e o modal de revisão do aplicativo com provedores EIP-1193 de teste. O transporte passa por HTTP de loopback até a fila, Workers privados isolados e V5 local. A sessão não usou as extensões instaladas do proprietário nem um executor financiado. A interface pública verificada é a variante sem poderes financeiros. Não há recibo público nem autorização de implantação.
