# Auditoria da Cloudflare · Fase 1.1

## Atualização da transferência de 20/12/2026

A [nova auditoria](AUTOMATION-HANDOVER.md#cloudflare-e-custódia) obteve acesso a Workers Observability. A amostra teve 53 eventos do coordenador. O bloqueio das rotas de oito zonas e da auditoria administrativa persiste. A lista de conferência abaixo continua válida. Incluir também Logpush da conta e o intervalo de 18:19 a 20:41 UTC. Não enviar logs brutos ou valores de credenciais.

## Escopo da auditoria anterior em 20/12/2026

A conexão autenticada acessou as configurações e as referências dos serviços, os domínios personalizados, o D1 e o GraphQL Analytics. A API enumerou oito zonas. As oito consultas de rotas, as consultas de membros, papéis, grupos, tokens de conta e auditoria retornaram HTTP 403. A consulta de Workers Observability também retornou 403. Não houve alteração de permissão ou de configuração na Cloudflare. Uma recusa não é evidência de ausência de rotas ou privilégios.

| Controle | Evidência |
|---|---|
| [Witness](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-witness-testnet/production/settings) | WITNESS_PRIVATE_KEY como único binding privado. Referência de entrada WITNESS apenas do coordenador. |
| [Reconciler](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-reconciler-testnet/production/settings) | RECONCILER_PRIVATE_KEY como único binding privado. Referência de entrada RECONCILER apenas do coordenador. |
| Dois Workers de política | workers.dev e previews desligados, nenhuma referência de saída, nenhum domínio personalizado, nenhum alias encontrado nas 12 versões de cada. Sem cron, tail ou Logpush de script. HTTP fixo em 404. |
| [Coordenador](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-automation-testnet/production/settings) | Sem Secret de carteira. Dois Service Bindings, CYCLES do tipo MarketCycle, cron de recuperação de cinco minutos, D1 exclusivo balanca-automation-testnet-db. stopped=1, emergency_stop=0, geração 1. |
| Logs e métricas | Logs da aplicação ativos, traces e logs de invocação desativados. GraphQL retornou 27 invocações do coordenador, 15 do Witness e uma do Reconciler, todas com status de runtime success, entre 16:24:33 e 16:57:00 BRT. Não comprova sucesso de cada leitura ou execução de reconcilePosition. |

O identificador de ambiente padrão production nos links e Service Bindings da Cloudflare refere-se aos serviços isolados com sufixo testnet. Não há publicação no aplicativo de produção. A correspondência das duas chaves é a evidência anterior da mesma versão. Nenhuma chave foi reprocessada para esta conferência.

## Permissões de leitura por recurso

| Recurso recusado | Menor acesso específico ou alternativa de leitura |
|---|---|
| [Workers Routes](https://developers.cloudflare.com/api/resources/workers/subresources/routes/methods/list/) em cada uma das oito zonas da conta | Zone → Workers Routes → Read. A referência também aceita Workers Metadata Read-Only com escopo apropriado. |
| [Membros](https://developers.cloudflare.com/api/accounts/members/methods/list/), roles e grupos | Account → Account Settings → Read na conta dos três serviços. |
| [Tokens da conta](https://developers.cloudflare.com/api/accounts/tokens/methods/list/) | Account → Account API Tokens → Read para inventário de metadados. Não fornece os valores. Não é necessário se a revisão for feita pelo administrador no painel. |
| [Audit Logs](https://developers.cloudflare.com/api/accounts/logs/audit/methods/list/) | Audit Logs Read ou o mesmo Account Settings Read acima. Não pedir ambos. |
| [Workers Observability, consultas](https://developers.cloudflare.com/api/resources/workers/subresources/observability/subresources/telemetry/methods/query/) | Uma das alternativas Workers Observability Read, Observability Read ou Workers Metadata Read-Only, conforme o escopo disponível. A especificação embutida no conector só listava escrita. A referência oficial atual também aceita leitura. Não conceder escrita. |

A conexão já acessa métricas agregadas em GraphQL. Não é necessário pedir Analytics adicional. Um 403 também pode decorrer do escopo da integração ou dos direitos do usuário que a autorizou. A concessão a outro token não altera uma conexão OAuth existente.

## Como conferir sem fornecer credenciais

1. Abrir [Cloudflare Dashboard](https://dash.cloudflare.com/) na conta do subdomínio julenosinger. Em Workers & Pages, abrir cada signatário e a aba Domains ou Settings → Domains & Routes. Confirmar workers.dev e Preview URLs desativados, nenhum alias ou domínio público. Em cada uma das oito zonas, conferir Workers Routes e filtrar pelos dois nomes exatos, incluindo rotas com curingas. Nenhuma deve apontar para esses serviços.
2. Em Settings → Bindings, conferir os nomes da tabela sem abrir valores. Conferir Triggers, versões, integrações, destinos externos, consumidores de tail e histórico de publicação. Cada signatário deve ter como consumidor apenas balanca-automation-testnet. Não criar Worker, Secret ou domínio.
3. Em Manage Account → Members, revisar usuários, grupos e políticas, inclusive escopos herdados. Em Account API Tokens e nas integrações de build, identificar quem pode editar código, alterar bindings, ler logs, trocar Secrets, fazer deploy ou editar rotas. Conferir também acesso por tokens pessoais dos publicadores, quando aplicável. Um administrador capaz de publicar código em ambos representa risco comum mesmo sem conhecer os valores dos Secrets.
4. Em Audit Logs, filtrar pelos nomes dos três Workers, banco dedicado e eventos de permissão, versão e Secret. Em Workers & Pages → Worker → Observability → Logs ou Query Builder, usar o período 20/12/2026, 19:24:33 a 19:57:00 UTC. Conferir contagens, códigos inesperados, destinos externos e ausência de valores de credenciais, payloads assinados e dumps. Não exportar o conteúdo bruto. Se a retenção expirou, declarar a lacuna.
5. Registrar somente resultados, totais e identificação dos serviços, sem chaves, tokens, cookies ou logs sensíveis. Caso seja preferível delegar leitura, o administrador pode restringir as políticas à conta e às zonas auditadas. Para um token administrado pelo proprietário, usar a edição de permissões em My Profile → API Tokens ou Manage Account → Account API Tokens. Em uma integração OAuth, revisar o usuário e reautorizar a conexão só se a integração oferecer os escopos de leitura. Caso contrário, usar a conferência manual. Não conceder administrador ou edição para contornar a recusa.

Referências oficiais de [domínios](https://developers.cloudflare.com/changelog/post/2026-05-14-domains-tab/), [membros](https://developers.cloudflare.com/fundamentals/manage-members/manage/), [escopos de Workers](https://developers.cloudflare.com/workers/authorization/workers/), [tokens](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) e [Query Builder](https://developers.cloudflare.com/workers/observability/query-builder/).
