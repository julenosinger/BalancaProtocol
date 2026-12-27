# PROMMX 2.3.9 · Diagnóstico de SOURCE_IDENTITY

## O que foi demonstrado

As duas ordens anteriores chegaram à obtenção de provas sem hash de transmissão. O primeiro registro terminou expirado, com a categoria genérica PROOF_REFUSED. O segundo registrou SOURCE_IDENTITY. O histórico retido não distingue qual resposta de origem falhou em cada tentativa.

Na versão anterior, uma falha ao obter o contexto de mercado podia produzir uma observação parcial. A guarda de identidade lia o contexto ausente e devolvia o mesmo código usado para uma identificação incorreta. Assim, HTTP 429, timeout e resposta inválida podiam aparecer como troca de mercado. A reprodução do defeito de classificação não determina a causa externa original.

## Mudanças e verificações

- A leitura distingue indisponibilidade, timeout, limitação, contexto inválido, conta não verificada, identidade de rede e divergência canônica. Uma violação de identidade tem prioridade sobre erros transitórios.
- A rodada atômica dispensa o histórico de fills que não participa da prova. Posição, ordens abertas, margem, contexto, livro e leitura independente continuam obrigatórios.
- As consultas independentes terminam antes de liberar a rodada. Os dados públicos de falha se limitam a códigos, etapa e papel permitidos.
- A validade de candles fechados termina na virada aplicável. Uma leitura vencida, uma assinatura inválida ou uma janela de inclusão insuficiente impedem o envio. Não há extensão da validade de uma prova.
- O estado de preço é associado a número e hash de bloco. Uma mudança de inclusão invalida o quadro anterior. A compra requer estoque lido no bloco da venda ou posterior.

O [teste de regressão do navegador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52110998364) reproduziu a recusa no reconciliador do serviço anterior. A [comparação posterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52112158283) completou o replay sem transmissão. Essa alternância evidencia intermitência. Os testes de classificação estão em `automation/test/source239.test.cjs`.

## Limite da conclusão

A versão ativa dos participantes não foi substituída por esta alteração do repositório. Consultas avulsas com resposta positiva não certificam o caminho financeiro. Falta correlacionar uma rodada privada válida, a execução financeira e os eventos finais. Não atribuir as recusas históricas a um provedor, rate limit, concorrência ou virada de candle sem registro de origem correspondente.

## Relógio da validação privada

Às 10h20min15s de Brasília a plataforma registrou uma invocação de sucesso e zero subconsultas. Não surgiu a tabela que precede o pedido de prova. O agendamento foi removido. O código exigia igualdade entre o horário agendado e um instante exato. Um deslocamento de 15 segundos reproduz a saída antecipada em teste isolado. A telemetria informa o instante efetivo e não expõe o valor recebido no campo scheduledTime. Por isso, a verificação de igualdade é uma causa possível, ainda sem confirmação definitiva. Esse evento é distinto das duas recusas históricas.

A correção foi testada em nove condições de horário, incluindo o limite de mudança de minuto, horário inválido e validade vencida. Vinte e cinco tentativas locais de adquirir a mesma reserva SQLite resultaram em apenas uma aquisição. Não houve chamada a um serviço real nesses testes de relógio.
