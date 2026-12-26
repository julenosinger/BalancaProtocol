# PROMMX 2.3.8 · Revisão de segurança e reversão

Revisão interna, limitada às alterações e aos testes deste ciclo. O adaptador experimental precisa de auditoria independente antes de qualquer implantação financeira.

## Escopo verificado

- Somente a branch feature/prommx-2.3.8-autonomous-swap-execution recebeu commits. A implantação foi direcionada ao Worker prommx-237-preview. A versão 20 preservou os 14 bindings, incluindo o escopo PUBLIC_PROOFS_ONLY. A consulta de implantação confirmou as versões anteriores dos 11 serviços ligados. Nenhum acesso a material de assinatura foi necessário.
- O Preview passou a executar observações somente de leitura a cada minuto e a persistir logs de aplicação com registros de invocação desativados. Não há novo banco ou binding. Permanecem os serviços privados, cron anteriores, limites de risco, revogação do Operator e monitoramento anterior.
- O CSP recebeu somente a origem RPC pública https://elysium-rpc.publicnode.com para recuperação de saldos da Mainnet. Trata-se de leitura opcional de endereço e dados públicos. A origem adicional também pode observar endereço e IP no failover. Não há permissão de transmissão financeira por essa fila.
- A fila de swap respeita cinco operações por envelope RPC e o limite anterior de 64 getters agrupados. O nonce do trader fica separado no mesmo bloco. O navegador verifica código, slots de implementação, ArbSys, âncoras, rede, quatro assinaturas, nonce, sequência, saldo, allowance, gas, reserva, margem e simulação.
- Não se alteraram contratos publicados, liquidez, depósito de margem, configuração da Treasury ou permissões. Testes financeiros públicos utilizaram leitura ou adaptador com rejeição. Não foram produzidos recibos de swap.

## Adaptador em laboratório

[automation/v5/test/IntentRouter238.sol](https://github.com/julenosinger/BalancaProtocol/blob/f0cf883a504a9b28867c46ccc81015defb6455aa/automation/v5/test/IntentRouter238.sol) usa domínio tipado com rede e contrato verificador. Um adaptador se vincula a um único titular e AMM. Só aceita o titular como destinatário. A ordem deve respeitar par, direção, quantidade, gasto máximo, recebimento mínimo e prazo. O contrato cobra o delta de taxas contábeis do AMM como referência para limitar a taxa. O relayer não recebe taxa e paga seu próprio gas.

O contrato exige allowance ao adaptador exatamente igual ao máximo do consentimento. Usa SafeERC20, ReentrancyGuard e autorização temporária ao AMM, zerada na mesma transação. Confere os deltas de titular e adaptador. Falha em qualquer passo reverte as alterações inclusive consumo de nonce. cancel invalida o próximo nonce somente pelo titular. Para retirar também a autorização ERC-20 residual após cancelamento ou expiração, seria necessário revogá-la na carteira. Isso não foi solicitado nem executado.

[Actions 51979776319](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979776319) validou 24 cenários, incluindo domínio errado, troca de adaptador, destinatário, tokens, limites adversos, cancelamento, expiração, assinatura inválida, taxa excessiva, proteção contra repetição e duas contas distintas. O codificador de [automation/lab/intent238.cjs](https://github.com/julenosinger/BalancaProtocol/blob/f0cf883a504a9b28867c46ccc81015defb6455aa/automation/lab/intent238.cjs) conferiu ambos os digests contra o Solidity e 16 alterações adversas em vetores locais. Esses vetores não são utilizáveis nos mercados reais.

## Riscos e passos antes de um piloto

1. Uma cópia em mempool não pode trocar o destinatário nem ampliar os limites. Pode antecipar o preenchimento dentro dos termos autorizados. Cancelamento on-chain pode perder a corrida até ser incluído. Uma assinatura não constitui garantia de inclusão.
2. O modelo precisa de provisionamento verificável do adaptador por titular, confirmação dos endereços e código na carteira, política de prazo curto, relayer economicamente sustentável e mecanismo de divulgação ou cancelamento do consentimento. O protótipo não redistribui gas ou capital da Treasury.
3. Validar separadamente o ciclo de integração com a carteira real, o mapeamento de eventos do adaptador para o titular na Activity, a neutralidade de execução, proteção contra alterações de tokens e recusa do executor. Não há rota pública de envio de intents.
4. Submeter o código e o plano de gas a auditoria, ensaiar em rede isolada, verificar as quatro provas para o endereço do adaptador e obter autorização específica para qualquer criação pública ou nova permissão. Não há migração de reserva V5 prevista. Nunca reaproveitar allowance do AMM como allowance do adaptador.

## Revisão adicional da versão 21

O teste de compra encontrou retorno ausente na leitura pendente do adaptador de medição. Uma repetição diagnóstica encontrou HTTP 429 e código -32017. A primeira amostra não registrou o HTTP original. O cliente agora valida explicitamente as duas respostas de nonce de transação. Só a leitura ausente da carteira ou erro de limitação reconhecido sem instrução de espera pode repetir uma vez após 900 ms. Uma mudança de conta ou rede ou perda de validade impede prosseguir. Não há segunda chamada de envio. Os erros de identidade das provas continuam fatais. [Actions 51982684911](https://github.com/julenosinger/BalancaProtocol/actions/runs/51982684911) verificou a compilação, 942 testes de automação e a comparação visual da candidata.

## Rollback restrito ao Preview

1. Verificar se a versão ativa ainda é 7e9b4e8e-1484-4de9-b394-86c6a1ac13a0 e o deployment c472246a-d837-4696-addb-1ace24a2ead4. Caso terceiros tenham publicado outra, reconciliar o histórico antes de reverter.
2. Para reverter somente a última correção, direcionar o Preview à versão 20, 080295d7-dd87-4914-8f75-08797003d789 com SHA-256 074c93352cfd475c46ec5c8f82232292f5f1e1b6cc88591d427bfb3ebe663866, mantendo a agenda de observação desta fase. Para a reversão integral, seguir os próximos passos. No Worker prommx-237-preview, remover apenas o novo agendamento de um minuto e restabelecer a configuração anterior de observabilidade, ausente na versão 19. Preservar qualquer agendamento posterior de terceiros.
3. Direcionar 100% exclusivamente à versão 19, c15b00c7-9930-4401-991f-baa6883d8a1a, anteriormente ativa no deployment 1d7bf9fc-4ebc-4bc7-8b76-601ba0df9ac2. Não editar outros Workers ou seus vínculos.
4. Validar o SHA-256 do pacote anterior e2692c4ffcff342789e521587e0ea4e82061bdd62e35960815b8eac6f12b7cd8 e do leitor 32561b3aaab8d8a42cd568ebd89f841f5164709ace5281c2e2a3992f5b71f863. Conferir os dois seletores de rede, as seis abas, serviços e diferenças no Git. Se necessário, reverter os commits da branch isolada com novos commits, sem reset ou força.
5. A reversão do aplicativo não altera transações já assinadas nem cancela o que permanece aberto na extensão. Verificar Activity e recibos antes de repetir qualquer operação.
