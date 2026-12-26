# PROMMX 2.3.9 · Revisão interna do contrato

**Não substitui auditoria independente.** O escopo inclui o protótipo IntentRouter238, a nova implementação em automation/v5/src/IntentSettlement239.sol, as fronteiras de AtomicAMM, AtomicMandate e AtomicProofs e as verificações do executor. O protótipo não foi publicado. O código financeiro V4/V5 preexistente permanece inalterado.

| Propriedade | Controle e verificação |
|---|---|
| 1. Débito máximo | validate limita o tamanho, fill exige saldo e autorização, transfere o teto, devolve troco e compara o saldo líquido. testFuzzAuthorization varia sentido, tempo e titular |
| 2. Mínimo de saída | O limite da ordem e a diferença de saldos efetivamente transferida devem satisfazer minOut. testMinOut e testAdverseMovement cobrem recusas |
| 3. Destinatário | receiver precisa ser owner. Endereço, ativos, mercado e adaptador fazem parte do digest. Mutação de cada campo foi testada |
| 4. Repetição e cancelamento | O nonce do titular avança em cancel ou execute. O AMM confere seu próprio nonce. testCancelFirst e testExecuteFirst exercitam as duas ordens de inclusão |
| 5. Ativos remanescentes | O clone restaura os saldos iniciais e zera a autorização para a pool. testDustPreservedAndNoSecondApproval mostra que depósitos alheios pré-existentes não são apropriados pelo próximo usuário |
| 6. Taxas | A diferença das taxas acumuladas no ledger USDC é limitada. O executor recebe o valor exato assinado. testFeeLimitRevertsPoolAndMandate força falha após o cálculo |
| 7. Atomicidade | nonReentrant, nonce antes de chamadas e reversão integral. testTransferRevert e falha por taxa preservam nonce, recursos, mandato e uso do livro |
| 8. Provas | A ordem passa por swapAtomic. Vínculos de mercado, época, âncora, prazo, revisão, conta, margem, preços, exposição e quórum continuam aplicáveis. testBadQuorum e testProofTimeoutAndRecovery |
| 9. Isolamento | Sal CREATE2 por titular, domínio com rede e contrato, acesso do clone restrito à fábrica e nenhum destino arbitrário. testWrongContractAndNetwork, testDifferentOwner e testCannotCallCloneDirectly |
| 10. Solvência | Stateful239 alterna usuários, direções, cancelamento e falhas, verifica patrimônio, taxas, nonces e sequência. Além disso a integração compara saldos efetivos e escriturados nos dois tokens |

[Execução contratual](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198292). A nova propriedade stateful teve 64 sequências e 2.048 chamadas sem reversão do manipulador. As recusas esperadas são conferidas dentro de cada cenário. As propriedades anteriores permanecem ativas. Não se trata de uma prova formal exaustiva.

## Riscos residuais

- A primeira inclusão válida prevalece. Um terceiro que veja os dados pode executar exatamente a mesma intenção e capturar a taxa, sem redirecionar a saída ou exceder os tetos. O executor original pode perder gas. Uma assinatura válida pode circular até a expiração ou o cancelamento final. Uma recusa do serviço não revoga a assinatura.
- A variação de preço dentro dos limites pode produzir o pior resultado autorizado. Não há garantia de melhor execução ou proteção absoluta contra ordenação de transações. Uma posição, preço ou livro diferente pode levar à reversão. Gas gasto em reversões não é devolvido pelo protocolo.
- O contrato depende das implementações de WHYPE e USDC verificadas. Não oferece compatibilidade geral com tokens que cobram taxa de transferência, rebase ou semântica de allowance não convencional. Uma transferência direta não solicitada ao clone pode ficar presa. Não há varredura administrativa.
- Uma aprovação já maior não é aumentada nem é revogada implicitamente. O aplicativo não gera aprovação ilimitada. O titular pode escolher revogar sobras. A autorização de outro contrato não é transferível.
- O signer de gas, a fonte de conversão, o processo de atualização de endereços, a retenção de assinaturas e a disponibilidade operacional precisam de revisão independente e testes de falhas em infraestrutura dedicada. Nenhuma ativação pública até resolver esses pontos.
