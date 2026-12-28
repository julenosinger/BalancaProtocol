# Ordem recusada na 2.3.12

O identificador 0x75c55c03a5799c22f677f7e6e2913b65f11412a9a7238ca3b2e016b8461d6d90 identifica a intenção assinada. O serviço retornou REFUSED, RPC_THROTTLED e hash nulo. A execução 52326815104 consultou a entrada real por GET após a publicação de uma lista restrita de códigos públicos. A carteira autorizou a intenção. Uma fonte RPC limitou consultas durante a preparação pelo executor. O código retornado não identifica com segurança o provedor, a etapa específica, o limite por IP ou a causa da saturação.

## Verificação independente

- A aprovação WHYPE para 0x53C7225209f9C62AD613d0586a4eD4244edc94E8 foi incluída no bloco 32766417. Recibo 0x3d8b743d37dc7eab87ff35ac8ec66e51dcd12cf848952ca437c6f10fc008bea7. A quantidade de 0,001 WHYPE é uma permissão de gasto. O gas dessa transação foi de 53.426 unidades, equivalente a 0,00002684977056 HYPE.
- O contrato exige que o tempo do bloco seja estritamente anterior ao vencimento. A consulta independente de nonces e bytecode por Kinetiq e dRPC verificou o início 32765134 e o fim 32767446, este último um segundo após o vencimento de 28/12/2026 às 11h57min43s de Brasília. Não houve evento Settled dessa autorização nem Cancelled para o nonce 7. O nonce permaneceu 7 e o do executor permaneceu 13. Não foi identificado débito de liquidação ou remuneração do executor relativo a essa ordem.
- A primeira consulta ampla de logs falhou com HTTP 400. O diagnóstico usa a seleção de provedores por janela da 2.3.11C, com PublicNode e Kinetiq para janelas longas e verificação do bloco em duas fontes. Os relatórios iniciais registram finalidade ainda anterior à aprovação. O último relatório incident.json no grupo Live-2312 registra separadamente a finalidade observada. Não tratar o tempo do relógio local como prova de finalidade.

## Correção no preview

A resposta pública anterior descartava o motivo da recusa e a interface juntava o estado de consentimento local com o estado remoto. O código novo filtra os motivos por lista restrita, confere identidade da ordem e da rede, salva a recusa na posição correspondente do diário e mostra informação localizada na revisão e em Activity. Dados internos e textos de erro arbitrários ficam fora da resposta. Uma recusa sem hash mantém o bloqueio até a reconciliação. Só a descoberta independente de cancelamento, liquidação ou expiração muda o estado financeiro. Uma ordem incerta nunca é transmitida novamente.

Depois da entrega assinada, a mesma aba adia por até 6,5 segundos a atualização periódica do mercado e da tarifa. O controle termina antes se o serviço reportar hash ou resultado. Uma recusa por limitação de RPC sinaliza uma breve espera de três segundos para as atualizações visuais. As consultas obrigatórias do usuário, simulações, descoberta de recibos e validade do quadro continuam independentes. Nenhum temporizador estende a oferta. A recuperação única de leituras de quadro com estado em transição espera pelo menos 650 ms para evitar consultar novamente o mesmo bloco. A tentativa anterior de defasar toda primeira leitura de pool em 180 ms não demonstrou ganho de latência e foi removida.

Essa mitigação limita concorrência da própria aba. Não controla a capacidade dos RPCs compartilhados nem garante o sucesso de outra liquidação. O executor continua inalterado. Para o proprietário, preservar o diário, recarregar a origem 2.3.12 e conferir a Atividade com a mesma carteira. Aguardar verificação de expiração antes de iniciar uma nova revisão. Se a allowance atual ainda cobrir o valor, o fluxo não requer nova aprovação. Não assinar novamente a intenção anterior.

## Testes

O teste inicial da tradução em inglês detectou uma frase ambígua sobre a confirmação de expiração. A frase foi corrigida, mantendo a asserção. Os testes integrados verificam a resposta sanitizada, a persistência, o bloqueio de assinatura até a finalidade e o descarte de respostas cruzadas. A recusa do proprietário é real. Os testes de carteira no CI usam adaptadores de leitura ou recusa e não assinam novas ordens.
