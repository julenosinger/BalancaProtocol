# 2.3.10 · Referência protegida da Mainnet

Base pública [291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f](https://github.com/julenosinger/BalancaProtocol/commit/291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f) em feature/prommx-2.3.9-live-mainnet. A verificação anterior à mudança confirmou as versões e os hashes em baseline.json. O snapshot omite os valores de configuração e os vínculos secretos. O arquivo do release anterior tem SHA-256 aad8f7717ab78a3a4fe01fb5ae49000efcb2b7c6fea52c5fee7624f764e3e201.

Reprodução do cliente em checkout isolado dessa revisão com Node 24.

```sh
npm ci --prefix vault --no-audit --no-fund
node automation/v5/derive.cjs
PROMMX_LIVE239=99901 node vault/bundle-settlement239.cjs
PROMMX_SETTLEMENT_BUILD=239 node worker/build.cjs > live.mjs
sha256sum live.mjs
```

Para interrupção, fechar apenas o endereço workers.dev de prommx-2310-preview e preservar a fila compartilhada. Continuar pelo endereço original https://prommx-swap.julenosinger.workers.dev/. Comparar os dois hashes originais e as versões antes de reabrir. Reconciliar toda ordem em andamento com o executor e dois RPCs. Nunca reenviar transações pendentes ou com resultado incerto. Conferir depósitos individualmente. Nenhuma etapa de recuperação exige publicar no Worker original, alterar chaves, contratos, signatários, dados da fila, permissões ou fundos.
