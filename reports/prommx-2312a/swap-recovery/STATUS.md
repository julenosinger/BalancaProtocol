# PROMMX 2.3.12A · Recuperação do Swap

Fase aberta em 29/12/2026. Estes dados provêm exclusivamente das execuções públicas indicadas em public-runs.json. O pacote documenta o trabalho pré-instalação. A CI de empacotamento confere a integridade dos arquivos. A aprovação operacional depende das medições posteriores à instalação e da liquidação nos dois sentidos.

- [Preview original](https://prommx-2312a-preview.julenosinger.workers.dev/)
- [Candidato](https://github.com/julenosinger/BalancaProtocol/commit/247de7557e8f10a397496e0ae0965ae28ed15baa)
- Branch `feature/prommx-2.3.12a-shared-infrastructure-reliability`. Base `ea25b16c510dfad6fc1e60f102dd40ef3f186d82`.
- [Evidências históricas anteriores](https://github.com/julenosinger/BalancaProtocol/actions/runs/52436073351). A janela anterior, com 50% de ofertas avulsas válidas, 15 de 23 leituras malsucedidas e primeira cotação p95 de 24.154 ms, continua separada. A amostra de 9/24 e os 3/12 cenários da intervenção precedente também permanecem históricos.

## Compra móvel

Na execução 162190994655, o modal de compra exibido em 390 px encerrou a recuperação na quinta falha após a abertura. A sequência continha duas falhas de transporte e três limitações RPC. As consultas de pool e profundidade continuaram respondendo. Os dois outros cenários chegaram à solicitação de aprovação de token e foram recusados no teste.

O leitor candidato conserva o prazo absoluto de 180 segundos e o bloqueio de ofertas vencidas. Permite até duas tentativas adicionais somente para causas transitórias mistas conhecidas, sem reiniciar a espera exponencial, ignorar Retry-After ou revalidar consentimento antigo. O teste unitário repete os tempos observados e injeta uma recuperação hipotética. As revisões de 5, 12, 16, 35, 60, 120 e 180 segundos e o atraso de carteira de 18 segundos são ensaios controlados.

O arquivo mixed/390.json contém a repetição de 0,09 USDC para WHYPE em 390 px, com 16 s de revisão, leitor candidato e APIs da URL original. A primeira leitura teve HTTP 409 BUSY, a segunda foi válida, quatro renovações receberam 409 THROTTLED e as duas últimas foram válidas. Total de 3/8 respostas válidas, das quais duas vieram do serviço e uma da memória. A primeira cotação levou 4.817 ms, a reutilização 2 ms e o indicador de saldo p95 ficou em 770 ms. A amostra de uma compra não estabelece um p95 de cotações. Após novo consentimento, houve pedido de assinatura tipada recusado localmente, sem entrega. Altura do modal de 837 px, 3.059 observações visuais e zero ocorrências de perda, retração ou habilitação indevida registradas nesse cenário. A foto mascarada precede a conexão. As imagens em isolated/ são testes locais das duas redes.

### Compra no preview publicado antes da instalação

[O job 162516893299](https://github.com/julenosinger/BalancaProtocol/actions/runs/52528884813) verificou o leitor publicado com hash 7924e337bc8fcead1ad98fe9d9f02c215287180de8d5ea0ea78e1f741f8da18d. Na URL direta, sem troca de código nem de respostas, a compra de 0,09 USDC em 390 px com 16 s de revisão chegou à assinatura tipada e o adaptador recusou localmente. Houve um único pedido à carteira e nenhuma entrega. Foram válidas as quatro consultas de tarifa, duas novas em 2.680 e 2.442 ms e duas de memória em 29 e 44 ms. A cotação a partir do preenchimento levou 1.527 ms e a reentrada 3 ms. Uma consulta já estava iniciada antes do preenchimento. O p95 de saldo registrado foi 1.014 ms. O modal manteve 837 px em 1.189 amostras, sem perdas ou retrações detectadas. As medições estão em installed/390.json.

Não combinar com a execução mista nem tomar esse caso individual como certificação. O horário, o estado dos provedores e a disponibilidade de cache são diferentes. O aplicativo publicado ainda usa o limite de recuperação anterior. A falha anterior de compra continua válida.

## Capacidade e candles

O bloqueio local do executor podia alimentar o próprio circuito como se outra solicitação tivesse atingido o provedor. A composição instalada proposta distingue a rejeição local. A leitura conjunta passa a deduplicar lotes equivalentes fixados no mesmo bloco por origem, com IDs reatribuídos. Nonces pendentes, estimativas atuais, autorizações, simulações de assinatura e recibos mantêm suas próprias validações. A coordenação global limita capacidade por provedor. Não há compartilhamento de resultados de provas entre papéis. Os limites de cada janela não podem ser extrapolados a outros serviços ou a chamadas diretas da carteira.

O teste de três Workers reproduziu uma incompatibilidade real de redirect no runtime de teste. A tentativa 52527237195 falhou antes de qualquer saída. O transporte corrigido usa modo manual e recusa 3xx. A execução 52527472757 processou 15/15 chamadas instrumentadas, pico de duas, bloqueou nova leitura em outro Worker após HTTP 429 e isolou a Testnet. O teste de recusa em oito papéis não fez saídas externas. Os dois erros de configuração anteriores do ensaio também constam na lista de execuções.

As observações de risco e preço são obrigatórias. O conjunto completo deve ter os seis intervalos fechados de um minuto de HYPE na fronteira atual, com horários e campos válidos, sem divergências. A integração conserva apenas observações originais das páginas incompletas do mesmo leitor, origem e minuto. Um conflito bloqueia a recomposição. A validação de volatilidade e os limites de idade continuam em vigor. A proposta original limita a validade ao fim do minuto. Se o cálculo atravessa a fronteira, a leitura antiga pode ser recusada mesmo que a API esteja disponível. As leituras diretas desta amostra aos segundos 51 e 9 estavam completas. Faltam registros por chamada para atribuir as cinco falhas históricas individualmente.

## Interpretação de erros

| Sinal | Evidência ou decisão operacional |
|---|---|
| RPC_THROTTLED, QUOTE_THROTTLED, 429 | Separar cooldown local, limite HTTP, códigos RPC e limite da rota. Registrar método, tentativa e espera. O retorno 409 do executor também pode transportar essa causa. |
| QUOTE_BUSY, 409 | Conferir concorrência, revisão do estado e fila de leitores antes de repetir. Uma recusa econômica ou de integridade permanece bloqueada. |
| QUOTE_STALE, QUOTE_TIMEOUT, 503, transporte | Conferir validade do bloco e do quadro, tempo excedido, cancelamento e resposta do serviço. Recuperar apenas leituras classificadas. |
| NO_MARKET, QUOTE_NO_MARKET, QUOTE_UNAVAILABLE | Diferenciar dados incompletos e virada do minuto de pausa, fonte errada, conflito ou mercado ausente. |
| CALL_EXCEPTION e missing revert data | O histórico da 2.3.11C registrou rejeições de leituras históricas encapsuladas pelo cliente. Distinguir parâmetros, arquivo, transporte e reversão do contrato. Manter confirmação independente do bloco. |
| GAS_REVIEW | Nova verificação da simulação e limites contemporâneos, sem elevar tetos. |
| DELIVERY_UNCERTAIN | Consultar a intenção original e reconciliar nonce, eventos e recibo antes de permitir nova ação. Sem repetição de POST assinado. |

## Pool e verificações financeiras

No bloco 33145984 a projeção pública concordou com Kinetiq e dRPC. A AMM estava aberta, com 0,091275654001571621 WHYPE e 4,44969 USDC disponíveis. maxSize da AMM é 0,005 WHYPE por ordem e é exigido pelo contrato de liquidação. O aporte é reconhecido e não muda esse teto. A disponibilidade final depende também de preço, exposição e provas. Histórico de contratos e ocorrências de limite de intervalos continuam em reports/prommx-2311c.

A verificação 162502190543 parou em EXECUTOR_NONCE com uma operação incluída ainda acima do último bloco finalizado. A execução 162509271056 confirmou os 15 registros, reserva, nonces, cinco bytecodes e duas leituras de allowance. A operação antecede a instalação, sem atribuição à Price2312A. Nenhuma compra ou venda deste candidato foi liquidada. O token LP e a nova pool continuam fora da intervenção.

## Critérios pendentes

A verificação instalada confirmou navegação em três larguras e os sete arquivos históricos. A 2.3.11B devolveu HTTP 409 e seis aplicativos apresentaram oferta. Preservar a falha mesmo se uma nova execução passar. Não houve janela de aceitação pós-instalação. Continuam obrigatórios a validação privada do conjunto exato, a autorização e a instalação, os testes imediatos nos dois sentidos, as três janelas em pelo menos 24 h e os recibos reais autorizados pelo proprietário.

## Regressão da composição candidata

| Suíte | Resultado |
|---|---|
| Node | 1.565 aprovados, zero falhas, zero ignorados |
| Foundry | 179 |
| Fuzzing e invariantes | 3.072 e 6.144 |
| Comparações de imagens históricas | 60/60 |
| Navegador histórico | 9/9 |
| Verificações específicas | 47 + 63 = 110 |
| Módulo Price2312A vigente, SHA-256 reproduzido | f1223bfea882098ff7e69aa9cbf01654991b3ff0eb768252455d67a3a4502891 |

Os totais se sobrepõem. As verificações históricas são do commit c9e1f09415f157afde753454bdd8046130444353. A única mudança posterior no candidato afeta o transporte do servidor ainda não instalado e o seu teste de redirecionamento. A suíte completa da última revisão é do commit 247de7557e8f10a397496e0ae0965ae28ed15baa. Os logs originais e as três tentativas de integração reprovadas ficam separados em public-runs.json. Os resultados com APIs publicadas e com transporte isolado não são diretamente comparáveis.

