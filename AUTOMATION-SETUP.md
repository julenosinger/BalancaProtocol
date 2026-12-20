# Configuração publicada · Fase 1

A conta Cloudflare conectada é a mesma do subdomínio julenosinger. Nenhum domínio personalizado foi ligado. Os recursos anteriores permanecem fora desta configuração.

| Worker | Exposição | Função e bindings |
|---|---|---|
| [balanca-automation-preview](https://balanca-automation-preview.julenosinger.workers.dev/) | workers.dev | Build manual original. DB aponta para balanca-automation-preview-db, `38cdca82-1a76-4851-b4e3-6a9a2ad12b26`. Sem cron. |
| [balanca-automation-testnet](https://balanca-automation-testnet.julenosinger.workers.dev/automation) | GET e HEAD do painel | DB aponta para balanca-automation-testnet-db, `fd685b1c-7eec-401b-a9c5-079cd9f17a4e`. CYCLES → MarketCycle. WITNESS e RECONCILER são Service Bindings. |
| balanca-witness-testnet | Privado, sem workers.dev, preview URL ou cron | Inspeção de attestPosition, sem chave |
| balanca-reconciler-testnet | Privado, sem workers.dev, preview URL ou cron | Inspeção de reconcilePosition, sem chave |

O Worker do aplicativo manual usa o build aprovado de 2026-02-01 (compatibility date). Os três módulos novos usam 2026-12-20. A classe SQLite usa migration `automation-market-v1`. O Cron `*/5 * * * *` aciona o coordenador em UTC e funciona como recuperação do alarme. O modo de publicação tem AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false e MAX_DAILY_WRITES=0. O arquivo `automation/config.cjs` contém os valores exatos das variáveis públicas e os endereços. Os três Workers novos usam a mesma configuração pública. Não há modo ativo nesse binário.

## Secrets

**Nenhum Secret deve ser configurado.** Esta é a configuração definitiva da Fase 1. Uma variável privada extra causa falha fechada. A relação a seguir reserva nomes para uma implementação futura, condicionada a nova autorização. Não colar chaves no chat, no Git, em arquivos de teste ou no coordenador.

| Nome reservado | Destino exclusivo futuro | Identidade pública esperada |
|---|---|---|
| WITNESS_PRIVATE_KEY | balanca-witness-testnet | A definir após seleção e rotação aprovadas. O Guardian atual 0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12 está excluído. |
| RECONCILER_PRIVATE_KEY | balanca-reconciler-testnet | 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 |
| REPORTER_PRIVATE_KEY | balanca-reporter-testnet, não criado | 0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8 |
| VERIFIER_PRIVATE_KEY | balanca-verifier-testnet, não criado | 0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33 |
| OPERATOR_PRIVATE_KEY | balanca-operator-testnet, não criado | 0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f |

Owner, Treasury, Guardian, Backup e Dedicated Hedge Account não têm destino para chaves. Não dar a uma conta de leitura permissão de administração. Não compartilhar Secrets de produção. Acesso futuro de um Worker a um signatário exige revisão independente de identidade, política e gestão de nonce.

## Validação sem assinatura

1. Abrir o [painel](https://balanca-automation-testnet.julenosinger.workers.dev/automation) e o [status JSON](https://balanca-automation-testnet.julenosinger.workers.dev/status). Verificar network 99801, enabled false, dryRun true, autoHedge false, signing false. Refresh apenas relê o histórico, sem iniciar ciclos. O dashboard original permanece em outra origem.
2. Verificar a existência de um novo slot, sua hora, resultado e breaker. Comparar o bloco da simulação com o bloco da observação. Verificar Info e HyperEVM 998 separadamente, e a validade da primeira observação em segundos. Conferir o cabeçalho e o marketId na Elysium. Nunca interpretar as duas transações históricas como novas assinaturas.
3. D1 deve conter apenas um controle com stopped=1, emergency_stop=0 em monitoramento normal e geração positiva. As consultas abaixo são somente leitura. A data de finished é Unix em milissegundos.
4. Se um dado faltar, manter a escrita desligada. Uma simulação bem-sucedida não substitui uma observação on-chain. Para interromper leituras ou retirar uma versão ver `AUTOMATION-ROLLBACK.md`.

```sql
SELECT * FROM controls;
SELECT slot, finished, status, json_extract(details,'$.reason') AS reason,
       json_extract(details,'$.simulation.method') AS method,
       json_extract(details,'$.writes') AS writes
FROM cycles ORDER BY slot DESC LIMIT 10;
SELECT tx, block_hash, finality, observed FROM checkpoints ORDER BY observed DESC;
```

## Reprodução técnica

Na raiz, usar Node 24 e `npm ci --prefix vault`. Os seguintes comandos não implantam recursos.

```sh
node --test automation/test/*.test.cjs
node automation/build.cjs /tmp/balanca-worker-build
node automation/public-read.cjs --read-testnet
node worker/build.cjs > /tmp/balanca-manual.mjs
```

O comando public-read utiliza exclusivamente RPCs públicos de teste e adaptadores locais das duas políticas. O diretório de build recebe coordinator.mjs, witness.mjs, reconciler.mjs e vars.json. Para validar no workerd local, disponibilizar miniflare 4.20260730.0 via NODE_PATH em diretório separado e executar `node automation/test/runtime.cjs /tmp/balanca-worker-build`. Esse teste usa a data máxima do runtime local, 2026-07-30, com acesso de saída bloqueado. A confirmação remota da configuração é separada.

Na conta Cloudflare, a verificação exige Workers Scripts Read e D1 Read. Publicação e manutenção exigem Workers Scripts Write e D1 Write nos recursos dedicados, gestão de triggers e subdomínio Workers. A telemetria integral pode requerer uma autorização de observabilidade adicional. Não é necessária permissão para editar DNS ou a produção. A publicação foi realizada pela API da Cloudflare. Para reproduzir em outro ambiente autorizado, conferir a conta, o subdomínio e a ausência de colisões antes de criar D1 e Workers novos. Não reaplicar IDs destes bancos em outra conta.

O esquema `worker/schema.sql` é exclusivo do preview manual. O esquema `automation/schema.sql` é exclusivo da automação. Usar módulos ES e o main_module worker.js, Workers privados primeiro, depois coordenador com bindings da tabela, migration inicial new_sqlite_classes MarketCycle apenas uma vez, e observability habilitada. Verificar hashes e flags antes de configurar o cron de leitura. O preview manual é publicado separadamente, usando somente DB e o módulo original. Nunca substituir outro preview.
