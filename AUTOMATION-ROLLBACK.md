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
