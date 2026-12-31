# PROMMX 2.3.12A · C5 e próxima validação privada

**Situação aberta. 0/14 certificações financeiras. Implantação bloqueada.** A VM deve permanecer isolada. Este material não convoca o operador para repetir o C5. A compilação pública de revisão não executa os consumidores privados. Nenhum arquivo do laboratório A7 precisa ser alterado.

## 1. Evidência recebida

A tabela distingue os métodos de medição. [As 14 linhas de cada série](./observations.json) usam a ordem declarada em `columns`. Nas duas primeiras, a coluna de bloqueio representa BLOCK e a de retorno representa CLOSE. A última registra DENY_IO e ACK. Esses contadores não atestam execução de uma consulta financeira.

| Ensaio | START | GRANT | REFUSE | Bloqueio de saída | Retorno | INVALID | Pareamento expirado |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| C5 | 87 | 9 | 78 | 3 | 3 | 6 | 0 |
| C5R | 96 | 15 | 59 | 9 | 9 | 28 | 22 |
| C5OBS | 101 | 52 | 49 | 51 | 51 | 0 | sem pareamento |

Em C5R, 22 pedidos terminaram no pareamento local e 74 chegaram a uma decisão. Não somar INVALID aos pedidos. Em C5OBS, SENT = 101. Todas as recusas registradas são de Info. Das 49, houve 39 BUSY com espera de pelo menos 2 segundos e 10 RESERVED. Os contadores medem chamadas, não unidades ponderadas. O ensaio impediu a saída física. Essas recusas não medem limitação de um provedor público.

| ID | Resultado C5OBS | GRANT / DENY_IO / ACK | BUSY / RESERVED | Leitura |
| --- | --- | --- | --- | --- |
| 01 | UNVERIFIED | 3 / 3 / 3 | 3 / 1 | 2 R1, 4 R2, 1 R3 |
| 02 | THREW | 0 / 0 / 0 | 0 / 0 | Zero START nos três ensaios |
| 03 | REFUSED | 2 / 2 / 2 | 0 / 0 | Recusa medida em R0 |
| 04 | UNVERIFIED | 6 / 6 / 6 | 0 / 1 | 6 R0 e 1 R3 |
| 05 | UNVERIFIED | 8 / 8 / 8 | 0 / 0 | 7 R0, 1 R3, duas inspeções, candle e histórico |
| 06 | REFUSED | 1 / 1 / 1 | 0 / 0 | Recusa medida em R0 |
| 07 | UNVERIFIED | 4 / 4 / 4 | 5 / 1 | R3 |
| 08 | UNVERIFIED | 3 / 3 / 3 | 5 / 1 | R3 |
| 09 | UNVERIFIED | 6 / 6 / 6 | 3 / 1 | R3 |
| 10 | UNVERIFIED | 5 / 4 / 4 | 3 / 1 | R3, uma concessão sem uso observado |
| 11 | UNVERIFIED | 4 / 4 / 4 | 5 / 1 | R3 |
| 12 | UNVERIFIED | 3 / 3 / 3 | 5 / 1 | R3 |
| 13 | UNVERIFIED | 4 / 4 / 4 | 5 / 1 | R3 |
| 14 | UNVERIFIED | 3 / 3 / 3 | 5 / 1 | R3 |

A série passiva registra 16 R0, 2 R1, 4 R2 e 79 R3. Todas as 76 partidas dos IDs 07 a 14 foram R3. O observador não atribui prova a amostras de diagnóstico. C5R registrou 7 ações após retorno em 05 e 3 conflitos de prioridade em 09/10. Na série passiva, duas inspeções de 05 foram observadas. Os caminhos continuam sem correspondência econômica.

## 2. Causas e limites das correções

**02.** O [motor público](../live239/engine.cjs#L39) cria a carteira durante a construção. A [entrada de preço](../live2312a/stage.cjs#L69) utiliza a mesma via de execução. O teste inicia o motor público com SQLite efêmero vazio, sem credencial. Reproduziu exceção de inicialização antes do primeiro acesso RPC, sem gravar ordens ou ofertas. Trata-se de uma causa suficiente no código público. A linha THREW, sozinha, não revela a exceção da composição privada. Uma fita RPC não satisfaz a pré-condição. Não fornecer chave de produção, carteira substituta, admissão LIVE ou histórico inventado.

**Pressão e devolução.** O [candidato de transporte](./reservation.cjs) limita a fila de fundo de Info a 14 esperas, por até 1,8 segundo, respeitando a janela de 2,4 segundos desde a chegada à ponte. Uma correção não aumenta a cota. A fila compartilhada limita somente o tráfego R3 de Info dentro de um ensaio. As demais classes continuam sujeitas ao controlador. As respostas continuam isoladas por serviço e rede. Uma concessão confirmada antes da entrega, quando o destinatário já saiu, é devolvida pelo próprio intermediário como inconclusiva. A limpeza não conta como ACK do consumidor, não reembolsa o peso e não faz nova leitura. Resposta perdida, devolução sem confirmação, cancelamento e espera expirada reprovam o vetor. Se já houve entrega, a ponte não presume que a operação cessou. A expiração permanece como proteção residual. Ainda não se sabe em qual intervalo se perdeu a concessão do ID 10.

**Testes locais em V8.** Foram usados os dois auxiliares de referência conferidos, relógio controlado, armazenamento em memória e saída externa negada. Foram 192 combinações de quatro papéis, duas redes, três valores de jitter, quatro tipos de entrega e duas variantes. Em 24/24 cancelamentos antes da entrega, o próximo pedido passou de BUSY na referência para admissão imediata no candidato. Em 24/24 perdas integrais da resposta a proteção continuou recusando a segunda leitura. Outras verificações atingiram 598, 728 e 1.200 unidades de Info, com RESERVED, RESERVED e OPEN, respectivamente, e retomada após a janela móvel. Uma concessão não liberada pode ocupar a única vaga de fundo por 12,5 segundos. Na concorrência controlada, 14 pedidos de fundo e um crítico terminaram com 15 concessões e 15 encerramentos em cada um dos três valores de jitter. Com um cancelamento anterior ao despacho, houve 14 encerramentos e um cancelamento separado. São testes de mecanismo. Nenhum desses números corresponde aos 14 handlers certificados.

**Vetor.** [O cálculo independente](./archive-oracle.cjs) reconstrói contabilização e projeções do mercado histórico em inteiros. Cada previsão de tarifa de compra usa a venda do par como entrada. Foram 3 projeções exatas e 67 pares compatíveis em 143 consultas arquivadas, com 76 falhas preservadas. A relação testa consistência, sem deduzir o gas corrente de uma oferta antiga. Não transferir histórico, saldos ou limites para a PropAMM nova.

O [montador de revisão](./review-build.cjs) verifica os arquivos públicos por SHA-256, trabalha em diretório descartável e conserva o esquema original. Corrige exclusivamente o perfil legado completo de Testnet em 04, 10 e 12. Restringe vínculos laterais às inspeções verificadas de 05. Integra a fila ao medidor estrito, exige intervalo de ordinais sem lacunas e verifica a presença das três famílias de leitura para cada função de prova antes de conferir eventos reais, rede, prioridade e projeção. A lista de referências independentes ainda não foi aprovada. O valor vazio de aprovação é deliberado. O candidato rejeita até um hash bem formado calculado pelo próprio operador. Os testes estruturais usam dados de teste e não autorizam execuções.

## 3. Verificações públicas e falhas conservadas

| GitHub Actions | Evidência |
| --- | --- |
| [e01df0f](https://github.com/julenosinger/BalancaProtocol/actions/runs/52870364359) | 6 jobs aprovados. Node 1.650, Foundry 179 + 32, fuzz 3.072 + 512, invariantes 6.144 + 2.048. Subconjuntos ReadBudget 55, cliente 43 e específicos 47 + 63. Navegador local 10 arquivos e 48 fluxos da PropAMM. Referência histórica 308f26b com 60 comparações e 9 casos, incluindo fee-proof. A ocorrência anterior de 8/9 continua registrada. |
| [9c7b979](https://github.com/julenosinger/BalancaProtocol/actions/runs/52871558391) | 14 testes iniciais. Duas origens da rede 99901, 10 leituras de cabeçalho, identidade e gas, âncora 33702626. Sem cotação executável. |
| [52ffe2b](https://github.com/julenosinger/BalancaProtocol/actions/runs/52872419206) | 28 testes aprovados e Linux aprovado. Falha PATH no diretório temporário Windows antes do workerd. |
| [641845f](https://github.com/julenosinger/BalancaProtocol/actions/runs/52872810497) | Caminho canônico conferido sem remover a checagem de ancestrais. Transporte e reinício nativos passaram. Os dois sistemas reprovaram o processo aninhado que retornou zero sem contadores TAP. |
| [97a6e9e](https://github.com/julenosinger/BalancaProtocol/actions/runs/52873045573) | Ambiente separado para o processo filho. 28 testes, 6 de revisão e 36 originais no candidato. Workerd e SQLite em Linux e Windows com controlador público anterior. A etapa externa de gas foi executada apenas no primeiro job específico. |
| [2e5b615](https://github.com/julenosinger/BalancaProtocol/actions/runs/52873309909) | Job reprovado. Cada fonte confirmou os 12 pares históricos de transação e recibo, incluindo nonce, gas, preço e custo. Em 33702626 a consulta de bytecode falhou no primeiro RPC e passou no segundo. Quatro raízes não aceitaram o modo que rejeita redirecionamentos. |
| [6067259](https://github.com/julenosinger/BalancaProtocol/actions/runs/52873597511) | Job reprovado no critério de 8 documentos diretos. Quatro respostas 302 da mesma origem e quatro 200, inclusive o preview 2.3.12A. No bloco 33707015 os dois RPCs confirmaram os cinco hashes esperados da AMM, mandato, provas, roteador e implementação históricos. |
| [b19b3a0](https://github.com/julenosinger/BalancaProtocol/actions/runs/52873799192) | Verificação específica das quatro raízes redirecionadas. Todas concluíram 302 → 200 por navegação na mesma origem. O teste não carregou JavaScript nem avaliou ofertas. |

Os subconjuntos não devem ser somados ao total de Node. Os jobs usaram versões de código e finalidades distintas. As duas falhas de leitura externa e as duas falhas de teste anteriores continuam registradas mesmo com o diagnóstico posterior. O resultado do navegador histórico não demonstra que a intermitência foi eliminada.

Duas consultas somente de metadados, feitas durante esta investigação, coincidiram nos 23 serviços do escopo. Foram comparados ETag, data de modificação, implantação, distribuição de versões, data e flags de compatibilidade, nomes, tipos e destinos de bindings verificados. Nenhuma configuração confidencial foi exportada. Não há comprovação de continuidade financeira por esse método. As leituras da Cloudflare não são um instantâneo anterior ao primeiro commit. Nenhuma publicação de Worker foi realizada.

O binding do controlador não estava ativo nos 14 consumidores. A consulta agregada de telemetria não retornou evidência útil do executor Mainnet para atribuir os 409. O código público comporta 409 por mudança de estado ou validade, 429 por saturação local e 503 por falha de dependência. A classificação de uma falha de prova depende também do código e estágio internos. Não inferir a causa de um incidente específico pelo status HTTP ou por uma recusa observada na VM.

## 4. Procedimento consolidado da próxima validação privada

**Nenhum comando deve ser executado agora na VM.** Não repetir C5, C5R ou C5OBS. O bloqueio antecede a execução. A autorização de instalação anterior não abrange os novos artefatos.

### Condições a resolver antes de chamar o operador

1. O revisor técnico precisa vincular o caso 02 a uma leitura válida sem assinador, acesso à fila ou emissão de oferta. O ensaio público isolou o cálculo da política. Esse cálculo não pode ocupar a vaga do handler. Se a composição não tiver uma rota compatível, manter o resultado de incompatibilidade e submeter uma alteração mínima do ponto de leitura a auditoria e novos hashes. Conservar os originais como referência.
2. Resolver a diferença entre amostragem R3 e prova financeira R0 para cada papel nas duas redes. Uma promoção no medidor, uma identidade fictícia ou uma substituição por uma chamada capaz de assinar são proibidas. A aprovação continua impossível se o caminho real exigir credenciais.
3. Obter fora da execução sob teste as respostas de referência revisadas e os resultados financeiros de cada caso, com origem, consistência temporal, rede, validade e contraprovas. Confirmar que a instrumentação permite gravar apenas as leituras locais aprovadas. Não enviar fitas ou módulos à nuvem. O revisor independente deve verificar os cálculos antes de fixar o digest dos pares ordenados e a impressão do arquivo inteiro. O histórico de tarifas valida só uma parte do caso 02.
4. Preservar o formato de [plan.cjs](../dynamic2312a/audit/plan.cjs). Em cada caso, conferir serviço, rede, papel, entrada, método, parâmetros públicos, argumento, prazo, projeção e sequência de respostas. Fixar separadamente o SHA-256 revisado do vetor e o conjunto exato de artefatos da ferramenta. Nunca aceitar o hash fornecido pela própria execução. Aprovar um pacote único de leitura somente após passar os testes em ambas as plataformas. O montador atual é um candidato de CI sem esse aceite e não é um pacote de instalação.

### Única rodada prevista após cumprir as condições

1. Manter as quatro interfaces externas desligadas, apenas loopback, sem área de transferência ou pastas compartilhadas, sem USB ou credenciais. Se houver mídia local de entrada previamente autorizada, verificar sua impressão independente e desmontá-la antes da execução. Não alterar o diretório público A7 nem os diretórios selados.
2. Em ambiente vazio, repetir as verificações de isolamento de [c5.cjs](./c5.cjs), o selo de 17 originais, os 14 fingerprints individuais, a topologia e o runtime. Manter as datas de compatibilidade originais. Ler o vetor pelo caminho seguro, validar seu pin externo, os 14 casos e os oito perfis de prova com as respectivas origens. Falha de segurança ou campo ausente interrompe a rodada antes de abrir os handlers.
3. Usar diretórios efêmeros distintos para o reinício do controlador, o teste de fronteira e o ensaio dos consumidores. Provar em processos separados a persistência de SQLite, o bloqueio por Retry-After, a expiração das reservas, os limites móveis, candles fechados, a preservação de prioridade e o débito sem reembolso em cancelamento. Medir os recursos da VM. Não reduzir a barreira se faltar memória.
4. Executar a barreira dos 14 handlers. Negar qualquer saída externa e serviço lateral fora dos caminhos revisados. Exigir eventos individuais por origem e custo, uma chamada física local por concessão consumida e confirmação da devolução. Falta, ambiguidade, cancelamento não resolvido, divergência de projeção ou sobra de respostas reprovam a execução. Exigir quatro papéis por rede e contraprovas que isolem uma fonte incorreta por vez. Não compartilhar uma observação entre funções independentes.
5. Encerrar os processos, conferir novamente os selos e o isolamento e remover apenas o estado efêmero criado pela rodada. Reter somente códigos sanitizados, contagens e hashes permitidos. Descartar o candidato em caso de regressão. Não apagar filas, não reenviar intenções e não restaurar bancos históricos. Uma correspondência local não concede autorização de implantação.

Continuam separados o teste positivo da composição privada, a confirmação de origens e hedge independentes, a auditoria externa, qualquer ativação e as janelas operacionais após aprovação. O laboratório não assina, não transmite e não altera políticas financeiras.
