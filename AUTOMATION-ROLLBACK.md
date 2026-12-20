# Interrupção e rollback da automação

## Interrupção imediata do monitor

O motor já opera com escrita proibida. Para interromper também as leituras, um administrador autenticado deve confirmar o banco **balanca-automation-testnet-db** (UUID `fd685b1c-7eec-401b-a9c5-079cd9f17a4e`) no painel D1 da conta com subdomínio julenosinger. Usar o console desse banco exclusivo. A página pública não aceita mutações.

```sql
UPDATE controls SET emergency_stop=1, generation=generation+1
WHERE market='0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067'
AND stopped=1;
SELECT market, stopped, emergency_stop, generation FROM controls;
```

Conferir uma única linha, stopped=1, emergency_stop=1 e geração incrementada. Conferir `emergency=true` no endpoint de status. Uma solicitação de leitura já iniciada pode terminar. O resultado de uma geração anterior é descartado. Os disparos subsequentes registram a parada e recuam. Este controle não afeta transações transmitidas por carteiras humanas.

## Retirada da versão

1. Aplicar o stop antes de alterar os agendamentos. Confirmar o encerramento do ciclo e exportar histórico e checkpoints pelo acesso administrativo ao D1 dedicado.
2. No Worker `balanca-automation-testnet`, remover somente seu Cron Trigger e retirar seu endereço público. Um alarme do Durable Object pode sobreviver ao cron. Para desativação completa e reversível, manter o stop e substituir somente o coordenador por uma versão de manutenção com a mesma classe e namespace que execute `deleteAlarm()` sem reagendamento. Não excluir a classe, o namespace ou o D1. Conferir que nenhum novo ciclo de leitura apareceu depois do horário previsto.
3. Desativar os bindings privados do coordenador apenas quando ele estiver inativo. Os Workers Witness e Reconciler não têm rotas próprias. Preservar o histórico de versões. Não instalar segredos nem copiar os de outros ambientes.
4. Para retirar o preview do app, desativar apenas a rota de `balanca-automation-preview`. O [preview anterior](https://balanca-wallet-review-preview.julenosinger.workers.dev/) permanece independente. O armazenamento de navegador é separado por origem. Conferir solicitações pendentes e recibos na origem original antes de qualquer nova ação manual.
5. Em Git, a referência de retorno é `c93fac8f428b2539e6a7e2fc7c410a5156b3c2be`. Verificar o diff no branch isolado e, se necessário, criar um revert nessa branch. Nenhuma modificação da main, do preview aprovado ou de Solidity é necessária. Não usar force-push.
6. Para restaurar somente as leituras após revisão, reimplantar os mesmos artefatos e bindings isolados, confirmar os hashes, as flags e stopped=1, registrar nova geração com emergency_stop=0 apenas no banco dedicado e verificar o ciclo. O esquema impede habilitar escritas. Não retomar o mercado, transferir fundos ou repetir transações como parte de rollback.

O procedimento de parada foi testado em D1 e workerd locais. A retirada e o rollback remotos não foram executados no ambiente entregue.

## Recuperação administrativa depois de uma rotação

O retorno de software não altera o estado de um contrato. Se o resultado da rotação divergir, manter o AMM pausado, confirmar o stop no D1, suspender a coleta de novas autorizações e guardar o hash e os blocos. Verificar novamente o mesmo recibo e o estado finalizado antes de considerar qualquer ação. Não repetir uma assinatura pendente ou incerta.

Uma reversão de papéis requer nova simulação, concordância expressa do proprietário e outra transação manual da Treasury com o mercado pausado. A função é rotateObserver com o Reconciler preservado e o segundo endereço aprovado para recuperação. Se o proprietário considerar o Guardian anterior, a análise deve excluir qualquer automação da sua chave. O módulo de preparação desta versão recusa esse destinatário deliberadamente. Esta operação revoga novamente o Operator e invalida o crédito. Não restaura a sequência, as observações ou o prazo anterior. Exigir novo acompanhamento de eventos e finalidade. Qualquer configure posterior exige aprovação independente.

Para retirar a versão 1.1, não usar um bundle que rejeite bindings existentes sem verificar a compatibilidade. A parada segura consiste em manter stopped=1 e emergency_stop=1 e preservar o D1 e os nomes de serviço. Se houver suspeita sobre um Secret, usar a administração autenticada do próprio Worker para revogar o acesso e realizar revisão de custódia. Não tentar extrair valores. O coordenador não recebe chaves. Nenhuma ação de rollback foi aplicada aos recursos entregues.

## Referência após a correção de RPC

O código em uso corresponde a 49ffc5e, versão interna phase11-preflight-3. Os identificadores dos deployments, hashes e restrições estão em [AUTOMATION-TEST-REPORT.md](AUTOMATION-TEST-REPORT.md). A base de comparação do incremento é 2a3a151. O controle observado no banco exclusivo foi stopped=1, emergency_stop=0, generation=1. Nenhuma mutação administrativa foi aplicada ao banco.

Se for preciso recuar, aplicar primeiro a interrupção do início deste documento e comprovar a geração. Guardar os registros e as versões existentes. Conferir os hashes de uma compilação reproduzida do commit anterior e a compatibilidade dos bindings. Voltar apenas nos três serviços de Testnet, preservando os dois Secrets nos respectivos Workers. Manter as escritas em zero, DRY_RUN=true, AUTOMATION_ENABLED=false e AUTO_HEDGE_ENABLED=false. Reconfirmar subdomínios, versão ativa, alarmes, cron, banco, controle, resposta HTTP e bloqueio de assinatura antes de qualquer retomada. A base anterior tinha falhas de recuperação RPC. Se ela não for aceitável, manter a parada e o D1 intacto. Não tocar nos previews, na produção, na main ou nos contratos. Nenhum rollback de software substitui uma revisão de recibos ou desfaz uma transação.
