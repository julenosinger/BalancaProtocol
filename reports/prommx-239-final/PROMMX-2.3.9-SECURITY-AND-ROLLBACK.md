# PROMMX 2.3.9 · Segurança e recuperação

A revisão interna e a contraprova por outro agente identificaram riscos na recuperação da fila, no estado de preço entre as ordens, no registro das taxas de conversão e na possibilidade de uma biblioteca repetir um POST. O candidato recebeu correções e testes dirigidos. A auditoria externa profissional permanece pendente.

## Proteções do candidato

- Comparar rede, endereço, código, proxy, bloco e nonces em dois provedores. Conferir identidade, origem, validade e encadeamento das quatro provas.
- Exigir o escopo de cada carteira, preservando limites e consentimento. Encerrar a autorização privada em janela finita. Nenhum método de financiamento está disponível ao validador.
- Preservar a reserva única e o histórico original. Registrar o hash antes da transmissão. Falha de rede, HTTP 429, redirecionamento ou resposta ambígua deixam a ordem em reconciliação sem reenvio.
- Distinguir Pending, Included e Finalized. A inclusão pode desaparecer por reorganização. Uma reversão no primeiro lado impede iniciar o seguinte. A confirmação de finalidade permanece independente.
- Manter segredos e assinaturas fora da interface, dos relatórios, do pacote e do GitHub público.

## Procedimento de interrupção

1. Fechar admissão financeira e retirar disparos temporários. Preservar a fila, os recibos, os nonces e as versões anteriores.
2. Manter apenas leituras para os hashes já registrados. Comparar recibo, bloco, eventos, conta e finalidade nos dois provedores. Suspender em qualquer divergência.
3. Encerrar os validadores depois da conciliação. Para restaurar uma versão anterior, conferir a identidade do serviço e a compatibilidade de armazenamento antes de mudar a versão ativa.
4. Verificar saldos e Activity antes de reabrir. Uma transação finalizada não é desfeita pela reversão do software. Não criar ordem de compensação, aprovação ou financiamento automático.

Atrasos de propagação de agendamentos podem atingir 15 minutos segundo a [documentação da Cloudflare](https://developers.cloudflare.com/workers/configuration/cron-triggers/). A restrição de janela e a trava durável devem continuar efetivas durante a remoção.

Uma revisão automática interrompeu a instalação de um diagnóstico com herança de credenciais e o cadastro de agendamentos por risco de repetir consultas. O diagnóstico foi isolado sem segredos e os agendamentos temporários foram limitados às autorizações recebidas. A versão financeira permaneceu inativa durante a análise. O histórico de implantação dos contratos não foi alterado.
