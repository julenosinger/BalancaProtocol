# Publicação independente

A aplicação [PROMMX 2.3.11](https://prommx-2311-preview.julenosinger.workers.dev/) usa a Elysium Mainnet 99901 para o Swap e o V5 existente. [Liquidity](https://prommx-2311-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) exibe o estado da pool pública separadamente. O estado previsto neste release é “Not deployed”. Não há permissão para captar capital externo sem a implantação da pool paralela.

| Item | Valor |
|---|---|
| Código verificado | [3c972dd82b8c3155b9f3e040afbe15910be6c8cf](https://github.com/julenosinger/BalancaProtocol/commit/3c972dd82b8c3155b9f3e040afbe15910be6c8cf) |
| Worker | prommx-2311-preview |
| Versão | 4c0b0d22-788c-4fb5-81e2-794fd547f299 |
| Deployment | fd0001db-15ba-437a-ac82-11134ed78e51 |
| Criação UTC | 2026-12-27T20:47:01.250317Z |
| SHA-256 de candidate.mjs | e260e30c169aa0982a396908b209b59e78b490daa16b976a9f7a9f36051998d0 |
| SHA-256 de index.js | 4daef27fc7cfbd8278174fa47753ab1b92ad879230436af6d4d0a314065170a3 |

O readback confirmou os dois módulos e os vínculos de leitura pública e execução compartilhada. Não foi criado outro assinador. O escopo é Mainnet, com a mesma proteção de origem, contratos, filas e limites do executor existente. O pré-carregamento lê a tarifa pública. O endpoint de status só informa execução disponível quando o quadro passa nas verificações. O usuário ainda precisa autorizar o débito. Uma indisponibilidade da fonte deve ser investigada antes de assinar, nunca contornada com preços anteriores.

A comparação após a publicação confirmou as mesmas versões e configurações consultadas de 12 serviços preexistentes, incluindo o coordenador e as quatro funções de prova. Os hashes dos dois aplicativos anteriores e os três ponteiros de branch permaneceram iguais aos da referência. Nenhum valor de Secret, inventário privado ou chave integra este relatório.

As métricas do relatório de desempenho provêm dos testes de navegador e das leituras públicas. A consulta opcional ao histórico interno de telemetria da Cloudflare não foi autorizada pelo escopo do conector mesmo após reconexão. Não se atribui causa definitiva a cada 409 sem evidência do servidor.

A revisão anterior da própria 2.3.11 foi 550b041f-9613-406a-8fee-a6785a1c41f7 com o módulo b8644ae76e2c15662512fabe81ce2fd8ed9b483a4e8f3ff8c3eda4758b9b6d24. A alteração na indicação de vendas preserva o preço do V5 como provisório enquanto chegam as informações de profundidade. A política financeira e os dois bindings continuam iguais.
