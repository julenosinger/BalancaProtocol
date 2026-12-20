# Configuração publicada · Fase 1.1

A conta Cloudflare conectada é a mesma do subdomínio julenosinger. Nenhum domínio personalizado foi ligado. Os recursos anteriores permanecem fora desta configuração.

| Worker | Exposição | Função e bindings |
|---|---|---|
| [balanca-automation-preview](https://balanca-automation-preview.julenosinger.workers.dev/) | workers.dev | Build manual original. DB aponta para balanca-automation-preview-db, `38cdca82-1a76-4851-b4e3-6a9a2ad12b26`. Sem cron. |
| [balanca-automation-testnet](https://balanca-automation-testnet.julenosinger.workers.dev/automation) | GET e HEAD do painel | DB aponta para balanca-automation-testnet-db, `fd685b1c-7eec-401b-a9c5-079cd9f17a4e`. CYCLES → MarketCycle. WITNESS e RECONCILER são Service Bindings. |
| balanca-witness-testnet | Privado, sem workers.dev, preview URL ou cron | Inspeção de attestPosition. Identidade conferida em diagnóstico privado |
| balanca-reconciler-testnet | Privado, sem workers.dev, preview URL ou cron | Inspeção de reconcilePosition. Identidade conferida em diagnóstico privado |

O Worker do aplicativo manual tem data de compatibilidade 2026-02-01. Os três módulos novos usam 2026-12-20. A classe SQLite usa migration `automation-market-v1`. O Cron `*/5 * * * *` aciona o coordenador em UTC e funciona como recuperação do alarme. O modo de publicação tem AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false e MAX_DAILY_WRITES=0. O arquivo `automation/config.cjs` contém os valores exatos das variáveis públicas e os endereços. Os três Workers novos usam a mesma configuração pública. Não há modo ativo nesse binário.

## Estado de configuração dos signatários

O nome de serviço contém testnet. O painel da Cloudflare pode usar a palavra production para a versão principal desse serviço isolado. Confirmar o nome completo, o subdomínio julenosinger e o Chain ID. Nunca usar configurações do aplicativo original. A seção correta é Settings → Variables and Secrets, tipo Secret. Links administrativos exigem login.

| Worker e configurações | Binding | Endereço esperado | Uso futuro | Estado nesta entrega |
|---|---|---|---|---|
| [balanca-witness-testnet](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-witness-testnet/production/settings) | WITNESS_PRIVATE_KEY | 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4 | attestPosition | Correspondência confirmada no Worker. Envio proibido. Preservar. |
| [balanca-reconciler-testnet](https://dash.cloudflare.com/?to=/:account/workers/services/view/balanca-reconciler-testnet/production/settings) | RECONCILER_PRIVATE_KEY | 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 | reconcilePosition | Correspondência confirmada no Worker. Envio proibido. Preservar. |

A configuração ainda não está liberada para chaves operacionais. O inventário indica a presença do binding. A derivação privada independente confirmou a correspondência de ambos. O novo Witness continua sem autorização no mandato. Não inserir valores como texto público, em chat, Git ou terminal compartilhado. Worker coordenador e frontend não recebem esses bindings. Nenhum Worker tem transporte de assinatura neste build. O provisionamento de uma chave não habilita envio.

Reporter, Verifier e Operator estão fora desta fase. Os nomes REPORTER_PRIVATE_KEY, VERIFIER_PRIVATE_KEY e OPERATOR_PRIVATE_KEY ficam reservados e ausentes. Owner, Treasury, Guardian, Backup e Dedicated Hedge Account não recebem destino de chave. Para a gestão de Secrets, consultar [a documentação da Cloudflare](https://developers.cloudflare.com/workers/configuration/secrets/).

## Roteiro histórico suspenso

**A revisão atual não libera assinatura.** A identidade criptográfica já foi verificada antes da rotação por solicitação do proprietário. A condição de prontidão depois da rotação continua separada. O procedimento registrado abaixo é a referência histórica e não constitui uma instrução de execução nesta revisão.

1. **Conferir o Witness.** O endereço já foi informado. Validar o controle da carteira dedicada na própria extensão. Nunca revelar a frase de recuperação. Confirmar que o endereço é o da tabela e que não é compartilhado com outro papel.
2. **Revisar o ambiente.** Conferir o [status](https://balanca-automation-testnet.julenosinger.workers.dev/status), a pausa em cadeia, a ausência de first, active e pending, a lista de ordens abertas, os fundos de gas e as identidades. Um circuito aberto, erro de leitura ou envio incerto exige parar e investigar. O protocolo deve continuar pausado durante toda a validação.
3. **Atualizar a simulação.** Pedir a revalidação de [WITNESS-ROTATION.md](WITNESS-ROTATION.md) imediatamente antes de assinar. O operador técnico gera e guarda o JSON de revisão com o comando de leitura desse documento. Conferir origem, destino, seletor, os dois argumentos, valor zero, calldata e gas estimado. Se o estado mudar, repetir apenas a leitura. A autorização de rotação pertence ao proprietário.
4. **Assinar manualmente uma única rotação, apenas depois de aprová-la.** O app manual não oferece rotateObserver. A alternativa de revisão é o [Remix oficial](https://remix.ethereum.org/), [guia de contrato existente](https://remix-ide.readthedocs.io/en/latest/run.html). Em File Explorer, criar HedgeMandate.abi e colar o array JSON da [ABI fixada](https://raw.githubusercontent.com/julenosinger/BalancaProtocol/c93fac8f428b2539e6a7e2fc7c410a5156b3c2be/vault/HedgeMandate.abi.json). Manter essa aba ativa. Em Deploy & Run Transactions, escolher Browser Extension, Elysium Testnet 99801 e a Treasury da ficha. Definir Value 0. Usar Add Contract no endereço do HedgeMandate da ficha e clicar Add. Não usar Deploy. Abrir a instância em Deployed Contracts e expandir somente rotateObserver. Informar observer = 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 e second = 0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4. Solicitar a revisão na carteira. Comparar com a ficha. Rejeitar qualquer divergência, transferência, chamada adicional ou rede incorreta. A aprovação no popup transmite a transação. Guardar o hash.
5. **Verificar a rotação antes de prosseguir.** Informar apenas o hash público ao operador técnico. Conferir o resultado FINALIZED do verificador, os eventos e o estado por bloco. O Operator deve permanecer revogado. Não restaurá-lo implicitamente. O monitor recusa papéis diferentes da referência até a publicação revisada dos novos valores. Esta interrupção é deliberada.
6. **Auditar e preparar os serviços após a rotação.** Exigir uma atualização específica, auditada e ainda em dry-run, dos papéis fixados. Conferir que o novo Witness e o Operator revogado são esperados. Concluir o inventário de rotas por zona com Workers Routes Read. Exigir aprovação da custódia, da validação privada, do controle independente de emergência, da reserva de nonce e dos orçamentos nos dois serviços. Esta revisão precisa ocorrer antes de inserir ou trocar qualquer Secret. Não reutilizar uma autorização anterior para liberar envio.
7. **Revalidar a autorização de cada endereço após a mudança do contrato.** Ambos os nomes já constam como Secret. Não recriar, exportar ou substituir os valores. A mudança do inventário do Reconciler durante a auditoria foi confirmada no serviço e não é necessária nova inclusão. Se houver uma divergência, interromper e solicitar revisão da custódia ao administrador autorizado. Só em uma correção aprovada, o proprietário usa o link do próprio Worker, Settings → Variables and Secrets e tipo Secret, com o nome da tabela, diretamente no painel. Conferir a versão e os bindings após salvar. Exigir que cada serviço derive o endereço localmente e confirme a correspondência com o seu papel on-chain. Qualquer falha bloqueia o ciclo. A operação de diagnóstico nunca deve devolver uma chave.
8. **Autorizar separadamente um ciclo único.** Revalidar gas dos dois signatários, margem, fontes, ordens, nonces, validade, teto e custo do par. Com a margem atual abaixo do piso, manter o bloqueio para proteção operacional. Nenhuma recarga, transferência ou liberação de mercado integra este roteiro. Antes de qualquer teste assinado, aprovar expressamente uma versão com transporte de envio auditado e uma sessão não renovável com rede, mercado, sequência, prazo, orçamento e no máximo uma ação por papel. O build atual não oferece este modo. Não basta inverter flags.
9. **Encerrar e avaliar.** Exigir os dois recibos finalizados, observação consumida, sequência correta, eventos e posição verificados, menor margem, origem e tempo das evidências, uso de gas e histórico no D1. Conferir retorno ao modo desabilitado. Uma falha exige [interrupção e recuperação](AUTOMATION-ROLLBACK.md). Operação recorrente, reautorização do Operator e Fase 2 dependem de decisões separadas.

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

Para verificar o pacote com fontes públicas em workerd local, usar `node automation/test/runtime-read.cjs /tmp/balanca-worker-build --read-testnet`. Para comparar as consultas no mesmo bloco, executar `node automation/test/parity.cjs --read-testnet`. A validação de renovação automática com chaves descartáveis e envio implementada nesta fase está em `automation/test/automatic.cjs`, restrita a Anvil local em 127.0.0.1 na porta 18676 e chain ID 99801. Usar uma instância descartável nova com mnemonic aleatória e saída silenciosa. Não expor a porta externamente.

O ensaio de relógio real usa outra instância nova, na mesma porta, após encerrar a anterior. Executar `node automation/test/automatic.cjs --realtime`. O teste confere que o horário dos blocos acompanha o relógio do processo, sem injeção de tempo. Aguardar o final de cinco pares. Ambos os ensaios isolam fontes externas por dados sintéticos e dispensam qualquer Secret real.
