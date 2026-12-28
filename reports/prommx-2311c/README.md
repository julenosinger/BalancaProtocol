# PROMMX 2.3.11C

[Preview independente](https://prommx-2311c-preview.julenosinger.workers.dev/) · [Base 2.3.11B](https://github.com/julenosinger/BalancaProtocol/commit/4ec9277d1c7c84e94e37a5262485090dcc991c00)

## Falha reproduzida na Mainnet

No bloco 32721547, a chamada nonces(address) de 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d ao roteador 0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633 devolveu erro -32000 no PublicNode. O estado histórico estava indisponível. Outra consulta individual obteve HTTP 403 e -32602 para acesso a arquivo. Na reprodução com Chromium, o Ethers 6.16.0 apresentou CALL_EXCEPTION, missing revert data, data null e action call. Kinetiq e dRPC responderam 4 no mesmo bloco. As chamadas recentes funcionaram, inclusive os lotes de 12 e 16. Não há captura do JSON-RPC original do dispositivo, por isso a reprodução identifica uma causa comprovada sem atribuir todas as ocorrências ao mesmo motivo. A sequência antiga de chamadas em paralelo também gerou 14 respostas 429 no Kinetiq.

- [Matriz bruta com chamadas individuais, lotes, blocos e controles](https://github.com/julenosinger/BalancaProtocol/actions/runs/52294123507/artifacts/18049193302)
- [Reprodução em navegador com Ethers e statusAt](https://github.com/julenosinger/BalancaProtocol/actions/runs/52294482395/artifacts/18050131418)
- [Limites de eth_getLogs](https://github.com/julenosinger/BalancaProtocol/actions/runs/52296812361/job/161733566737)

O caminho perform → track → discover analisa pedidos pendentes antes de abrir outra revisão. Por isso uma indisponibilidade histórica podia aparecer como erro de cotação mesmo com preço pronto. A validação de estado atual também dependia do primeiro provedor. O arquivo 2311c.patch adapta os pontos de integração somente na compilação isolada. O arquivo vault/rpc2311c.cjs implementa a política de leitura. O build usa uma árvore descartável criada a partir do commit e mantém a compilação B reproduzível.

## Revisão e recuperação

O caminho atual compara dRPC e PublicNode no mesmo bloco, com hash comum, código e duas leituras de estado. Bloqueia divergências, respostas vazias, contas alteradas, saldos ou autorizações insuficientes. Uma falha elegível de disponibilidade do PublicNode pode ser verificada pelo Kinetiq com âncora validada. Não há substituição por voto majoritário. Em caso de atraso de bloco ou indisponibilidade admite uma repetição da mesma consulta. HTTP 429 ativa espera por provedor. Cada fonte tem limite de concorrência. O leitor não admite métodos de assinatura ou transmissão.

As consultas de nonce histórico usam dRPC e Kinetiq. Para mais de 100 blocos de eventos, o PublicNode e o Kinetiq conferem os logs no mesmo hash, mantendo o máximo de 1000 blocos e o cursor original. O dRPC rejeitou uma janela de 1000 com HTTP 400, código 35. O teste de histórico usa uma posição local de teste sem assinatura, na janela 32720548 a 32721547, e leituras reais da Mainnet. As outras verificações de carteira no navegador usam um adaptador de recusa local. Não representam extensões ou novos gastos.

O aviso QUOTE_BUSY podia mascarar o motivo da espera local, que agora conserva a última causa classificada. As tarifas do serviço compartilhado ainda podem ficar indisponíveis. Na primeira publicação C, uma compra perdeu validade durante a verificação simultânea. A revisão agora reconfirma os limites financeiros depois da leitura dos nonces. A ação só prossegue dentro do consentimento. Em DELIVERY_UNCERTAIN, não reenviar. Consultar Activity na origem da operação, aguardar recibo e finalidade e verificar o nonce. Um GET sem resultado não comprova recusa. Nunca limpar o armazenamento como forma de destravar. O histórico local não é compartilhado entre domínios.

## Swaps informados pelo proprietário

Em 28/12/2026, no horário de São Paulo, o proprietário relatou as duas operações abaixo. Os RPCs Kinetiq e dRPC verificaram a cadeia, o código, os eventos, as transferências, os limites, quatro provas distintas no calldata e os nonces antes e depois. A origem da interface não é um campo da transação. A venda ocorreu enquanto a publicação C.2 estava ativa e a compra após a publicação C.3. Uma aba já aberta pode manter o código carregado anteriormente.

| Medida | [Venda](https://elysium.kinetiq.xyz/tx/0x716141aed88b30f13a7112ec758cea8b33a2594d15e66709d5c5c2afcb49d89d) | [Compra](https://elysium.kinetiq.xyz/tx/0x5a3b519ad01c30b6bf785149abd23f9c0c52d21e00d5d5ef7e1ae8fee03b6d20) |
|---|---:|---:|
| Hora | 09:40:11 | 09:43:21 |
| Bloco | 32734738 | 32735691 |
| Nonce da carteira no roteador | 4 → 5 | 5 → 6 |
| Débito líquido | 0,001 WHYPE | 0,069413 USDC |
| Montante ao AMM | 0,000315391717 WHYPE | 0,015513 USDC |
| Recebido | 0,021501 USDC | 0,000223541025782690 WHYPE |
| Taxa da pool incorporada | 0,000022 USDC | 0,000016 USDC |
| Remuneração incluída | 0,000684608283 WHYPE | 0,053900 USDC |
| Fração do débito | 68,46% | 77,65% |
| Unidades consumidas | 683706 | 676965 |
| Limite | 1008935 | 999011 |
| Preço efetivo | 0,501 gwei | 0,501 gwei |
| Gas pago pelo executor | 0,000342536706 HYPE | 0,000339159465 HYPE |

O gas de liquidação é pago pelo executor e já compõe a economia da remuneração. O cálculo do débito não o adiciona de novo. A venda tem diferença de 0,000342071577 entre o valor recebido em WHYPE e o gas em HYPE antes de reciclagem e outros custos. Essa diferença não é lucro líquido. Na compra os ativos são distintos. A política compartilhada permanece inalterada. A verificação de inclusão inicial ficou registrada [neste artefato](https://github.com/julenosinger/BalancaProtocol/actions/runs/52297613899/artifacts/18049694131). Consultar owner-receipt.json na pasta final para a finalidade observada posteriormente e owner-activity.json para a leitura do histórico em navegador novo. Um navegador novo exige finalidade para recuperar entradas remotas. Confirmar inclusão e finalidade separadamente.

## Preservação e reprodução

BEFORE.json contém as cinco versões anteriores. DEPLOYED.json registra os módulos, as origens e os 16 códigos de contrato usados na comparação. Não houve nova implantação de contrato ou alteração do executor, signatários, Treasury ou pool pública. Os swaps acima passaram pelo AMM V5 original. A liquidez permissionless mantém o estado de implantação da base.

A partir de um checkout limpo, instalar as dependências com `npm ci --prefix vault` e executar `bash automation/live2311/build2311c.sh /diretorio/absoluto/existente`. O processo não publica. Os workflows verify2311c e published2311c comparam os resultados da compilação, as referências protegidas e o JavaScript servido. Consultar o resultado de cada job e os denominadores das medições, incluindo tentativas sem sucesso. Sem auditoria profissional externa.

Se ocorrer um incidente, interromper somente o preview C após autorização do proprietário, preservar os diários e reconciliar cada ID em Activity. Manter as cinco origens anteriores, seus vínculos e o executor intactos. Não reverter o protocolo, duplicar assinadores nem reenviar intenções para testar recuperação.

## Finalidade conferida em dois RPCs

A reconciliação do [diário público](https://github.com/julenosinger/BalancaProtocol/actions/runs/52297900134/job/161737182373) encontrou o mesmo hash de bloco finalizado na altura 32.736.634. Ambos os recibos tiveram sucesso nos nonces consecutivos 9 e 10 do executor e 4 e 5 do roteador para a carteira. A leitura seguinte do nonce da carteira retornou 6. FINALITY.json preserva os campos dos dois recibos e a referência da cadeia. O saldo instantâneo do executor não autoriza despesas. Não foi consultada a fila privada.

Na primeira execução das verificações da C.3, a variação de gas da aprovação abriu uma segunda revisão legítima. O adaptador de rejeição aguardava uma chamada imediata à carteira e encerrou o teste por timeout. O teste agora exige também a correspondência do teto anterior e das identidades em cada revisão adicional, com no máximo três confirmações no adaptador e uma única chamada de carteira recusada. [Tentativa original](https://github.com/julenosinger/BalancaProtocol/actions/runs/52297899989/artifacts/18051477491). O ajuste não altera o Worker nem o JavaScript servido. As observações de navegador em duas execuções do mesmo build podem coincidir no tempo e não são amostras independentes.
