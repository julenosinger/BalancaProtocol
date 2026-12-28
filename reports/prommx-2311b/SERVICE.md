# Serviço público 2.3.11B

## Evidência de partida

A fase A registrou 111 cotações completas em 120 tentativas (92,5%). Das 43 consultas de tarifa, 13 retornaram HTTP 409, incluindo 9 THROTTLED, 2 UNAVAILABLE e 2 STALE. Os p95 de live e pool chegaram a 2.094 e 2.485 ms. Uma resposta 409 pode significar limitação interna mesmo sem HTTP 429. A amostra não permite atribuir todos os casos a um provedor, à fila financeira ou à inicialização da Cloudflare.

## Mudanças no Worker independente

- A raiz serve a aplicação diretamente. A consulta com v5 continua aceita.
- Apenas GET /api/v5/pool e /api/v5/live com a consulta exata ?network=mainnet usam as duas entradas compartilhadas. O destino PUBLIC_READ é fixo. O Worker omite credenciais, cookies e cabeçalhos da carteira.
- Os leitores concorrentes consultam o estado local do isolate. Não compartilham fluxos de resposta ou promessas de rede. A primeira leitura fica associada à requisição original via waitUntil. A concessão expira em até 15 segundos.
- O Worker confere a rede, o plano e o escopo de leitura. Para reutilização, exige as identidades e carimbos esperados, resposta pública com max-age positivo e validade restante. O menor prazo prevalece entre 4 s, a validade HTTP descontada de Age e Date, e o limite aplicável ao dado original. A aplicação continua a validar os dados. O navegador recebe no-store.
- Falhas de leitura impõem espera progressiva com variação aleatória e respeitam Retry-After. Uma tarifa ainda válida, porém com até 1,4 s restantes, pode ser renovada uma vez no mesmo orçamento de 6,1 s. Nenhum prazo é prorrogado. Não há repetição de POST ou de consulta limitada por 429.
- Antes e depois de um envio financeiro, o Worker descarta os dados locais. Uma leitura anterior concluída tardiamente perde a validade. Nenhuma mudança na fila financeira, na política de remuneração ou nos signatários.

## Verificação e recuperação

Executar `node automation/live2311/inspect2311b.cjs CAMINHO_DO_WORKER_COMPILADO`. As respostas sintéticas exercitam 100 leituras de tarifa e 80 de mercado, expiração, identidade, respostas fora de ordem, invalidação, sigilo dos cabeçalhos e limite de tentativas. Conferir no preview os cabeçalhos X-Market-Source, X-Quote-Source e X-Quote-Attempts. Medir a disponibilidade sobre todas as tentativas, inclusive falhas. Os testes locais não medem disponibilidade publicada. Isolates distintos ainda podem consultar a mesma fonte.

Para reverter, suspender apenas a rota do preview 2311b ou restaurar uma versão já verificada desse mesmo Worker. Conferir operações pendentes por hash e Activity antes de qualquer nova decisão do usuário. Não reenviar intenções ou alterar os serviços compartilhados.

## Ajuste 2311B.2

Na reprodução sintética com dez leituras simultâneas de live, uma falha de fills no retorno público permitia que o primeiro leitor recebesse HTTP 200 e levava os outros nove a HTTP 503. O navegador podia então iniciar consultas de contingência a /api/live. O caso sem a falha entregava dez respostas 200. Esses números descrevem a reprodução em memória com adaptadores.

O ajuste distingue uma falha transitória de fills ou orders de uma falha do livro, da conta ou da fonte externa. Confere o contexto, os níveis, os identificadores e o frescor antes de entregar a resposta pública intacta, inclusive os erros, somente a leitores que já aguardavam a mesma operação. O prazo máximo é 150 ms após a leitura e respeita os limites anteriores e a validade HTTP restante. A remoção da entrada é imediata. Novas consultas não reutilizam o resultado parcial. Uma escrita invalida inclusive as entregas em espera. Respostas privadas, no-store ou com Set-Cookie ficam excluídas.

O inspetor exige dez respostas idênticas para os casos permitidos, uma nova consulta para a leitura seguinte e bloqueio da entrega concorrente nos casos de expiração, escopo inválido ou escrita. Apenas GET /vault/forge-reader.js recebe X-Prommx-Release com valor 2311B.2 para identificar a versão antes das medições públicas.
