# Revalidação da Fase 1.1 · monitor e ciclo controlado

**PARCIALMENTE APROVADA · 20/12/2026 · nenhuma autorização pública de escrita.**

Branch feature/autonomous-protocol-engine. [Medição anterior](https://github.com/julenosinger/BalancaProtocol/blob/cb593164e6d74e1178d15ea70395545c683e5e46/AUTOMATION-TEST-REPORT.md) em cb593164e6d74e1178d15ea70395545c683e5e46. Código desta etapa em [18d6369](https://github.com/julenosinger/BalancaProtocol/commit/18d636991366bdc5ca62728ad2e593d343752f75). Os arquivos posteriores são documentação. O mercado estava pausado nos snapshots válidos. A sequência observada permaneceu em 1. Não houve rotação, envio ou operação de capital. As permissões que faltam estão no [relatório Cloudflare](AUTOMATION-CLOUDFLARE-AUDIT.md).

## Prova de monitoramento contínuo

Usamos a série integral do D1 balanca-automation-testnet-db da versão phase11-preflight-3 entre 16:25:20 e 16:56:50 BRT, incluindo as oito amostras anteriores da mesma versão e nove posteriores. A análise abrange 1.889,871 s entre conclusões, aproximadamente 31 min 30 s. O Worker não foi reiniciado ou republicado para criar uma sequência favorável. O cron e os alarmes continuaram operando. A diferença máxima entre o início estimado de cada ciclo (finished menos elapsedMs) e o próximo horário registrado pelo anterior foi de 50 ms. Não houve slot duplicado.

| Fim BRT | Resultado | Total s | 429 | −32017 | Idade máxima s | Bloco simulado | Gas | Circuito |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 16:25:20 | SIMULATED | 23,332 | 1 | 5 | 10,410 | 37319516 | 217334 | CLOSED |
| 16:27:47 | SIMULATED | 27,256 | 1 | 6 | 11,710 | 37319846 | 217335 | CLOSED |
| 16:30:16 | SIMULATED | 28,626 | 3 | 3 | 10,381 | 37320219 | 217334 | CLOSED |
| 16:32:51 | STALE_OBSERVATION | 34,834 | 2 | 15 | — | — | — | OPEN |
| 16:34:12 | SIMULATED | 21,457 | 1 | 2 | 8,721 | 37320782 | 217326 | CLOSED |
| 16:36:38 | SIMULATED | 25,971 | 2 | 2 | 8,694 | 37321071 | 217325 | CLOSED |
| 16:38:45 | RPC_THROTTLED | 6,633 | 0 | 7 | — | — | — | OPEN |
| 16:40:08 | SIMULATED | 23,044 | 0 | 8 | 10,373 | 37321591 | 217327 | CLOSED |
| 16:42:23 | RPC_THROTTLED | 15,285 | 0 | 15 | — | — | — | OPEN |
| 16:43:53 | SIMULATED | 29,933 | 4 | 2 | 11,644 | 37322130 | 217327 | CLOSED |
| 16:46:00 | RPC_THROTTLED | 7,186 | 0 | 10 | — | — | — | OPEN |
| 16:47:22 | SIMULATED | 21,528 | 0 | 5 | 10,362 | 37322577 | 217325 | CLOSED |
| 16:49:45 | SIMULATED | 23,154 | 0 | 5 | 10,518 | 37322948 | 217327 | CLOSED |
| 16:51:54 | RPC_THROTTLED | 9,347 | 3 | 1 | — | — | — | OPEN |
| 16:53:14 | SIMULATED | 19,833 | 0 | 3 | 8,749 | 37323430 | 217324 | CLOSED |
| 16:55:28 | RPC_THROTTLED | 14,140 | 1 | 12 | — | — | — | OPEN |
| 16:56:50 | SIMULATED | 21,389 | 0 | 5 | 10,281 | 37323928 | 217326 | CLOSED |

- 11/17 ciclos simulados, 64,7%. Três sucessos consecutivos no máximo. Cada falha abriu o circuito e a tentativa imediatamente seguinte o fechou. Foram cinco RPC_THROTTLED e uma STALE_OBSERVATION. As seis recuperações levaram entre 79,835 e 89,936 s desde a conclusão com erro até o sucesso seguinte. Mediana de 81,494 s.
- Duração mediana de todas as tentativas 21,528 s. Nas simulações aprovadas, média 24,138 s, mediana 23,154 s, mínimo 19,833 s, máximo 29,933 s. A idade da fonte mais antiga ao concluir cada sucesso chegou a 11,710 s, abaixo dos 15 s permitidos. A janela V4 continua em 300 s.
- Em Elysium houve 18 respostas HTTP 429 e 106 itens JSON-RPC −32017 nas duas etapas de leitura, incluindo os recuperados dentro do ciclo. Não somar essas contagens como ciclos. Falhas de RPC ocorreram três vezes na leitura inicial e duas na coleta da política. A observação vencida foi rejeitada durante a simulação.
- No GraphQL, de 16:24:33 a 16:57:00 BRT, 43 invocações com zero erros de runtime. Isso inclui leituras de status e RPC de serviço. O cron, o painel e as políticas podem gerar mais de uma invocação por ciclo. A leitura de conteúdo de logs foi negada. Tratar indisponibilidade do RPC como risco operacional mesmo com disponibilidade do monitor.
- Todas as simulações válidas foram de attestPosition com a identidade pública do Witness vigente. Sem first não há reconciliação pública. Os dois feeds retornaram zero HYPE, margem zero e nenhuma ordem em todos os sucessos. Contagem de envios públicos zero. A identidade dos Secrets deriva do diagnóstico privado da mesma versão e não foi refeita.

## Ensaios desta revisão

Passaram 112 testes de automação, incluindo 22 novos sobre o conjunto anterior de 90, sem falhas, cancelamentos ou saltos. Os 254 testes do aplicativo, dez suítes de navegador e 128 comparações visuais pertencem à [base](https://github.com/julenosinger/BalancaProtocol/blob/cb593164e6d74e1178d15ea70395545c683e5e46/AUTOMATION-TEST-REPORT.md). Não foram repetidos, pois não houve alteração em UI, aplicação, runtime público ou contratos. A compilação padrão dos três Workers permaneceu binariamente idêntica. O perfil pós-rotação passou em workerd com controles de emergência, disparos duplicados, D1, políticas privadas, HTTP negado e zero chamadas externas.

Em Anvil com contas descartáveis, o teste --once reproduziu a revogação do Operator e levou a sequência 2 para 3. Dois recibos finalizados em 141 s de cadeia local, uma ação por papel, com perda da resposta do Witness, leitura do mesmo hash, retomada SQLite, verificação da geração de parada e quatro alarmes duplicados após COMPLETE. Foi preservado o bloqueio de margem insuficiente, sem crédito ou renovação. Os dados de bolsa são controlados. O caso não testa latência real de inclusão ou a liberação do adaptador Elysium. A leitura em ambiente público permanece permitida e a assinatura fica bloqueada. Consulte [arquitetura](AUTOMATION-ARCHITECTURE.md) e [segurança](SIGNER-SECURITY.md).

## Reprodução em ambiente isolado

Com Node 24, dependências do lock de vault e Miniflare no laboratório, usar uma instância nova de Anvil restrita a 127.0.0.1, porta 18676, chain ID 99801, chaves aleatórias e saída silenciosa apenas para o último comando.

```sh
node --test automation/test/*.test.cjs
node automation/build.cjs /tmp/balanca-post --post-rotation-readonly
node automation/test/runtime.cjs /tmp/balanca-post
node automation/test/automatic.cjs --once
```

A [simulação da Treasury](WITNESS-ROTATION.md) retornou 0x e estimou 110.200 unidades no bloco 37.322.873. Nova simulação necessária no momento da revisão manual. O processo não autoriza restaurar o Operator ou publicar uma versão de assinatura. Consulte [procedimento de interrupção](AUTOMATION-ROLLBACK.md).
