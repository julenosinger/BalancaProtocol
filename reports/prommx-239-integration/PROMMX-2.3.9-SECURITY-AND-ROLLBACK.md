# Segurança, interrupção e recuperação

O site possui apenas duas ligações de serviço, EXECUTOR e PUBLIC_READ. O executor privado usa credencial própria, fila persistente, serviço de leitura e parâmetros de operação. As carteiras de venda e compra não estão ligadas ao modo LIVE. As duas autorizações de teste foram consumidas. As versões dos signatários preservam as credenciais, os vínculos, os papéis e o controle de acesso. As verificações de código e do manifesto não equivalem a uma auditoria profissional.

## Procedimento de interrupção

1. Parar a entrada de novas ordens no Worker prommx-swap. Em emergência, desativar a exposição pública deste Worker e preservar os serviços privados de reconciliação. A interrupção não cancela uma transação já propagada.
2. Preservar fila, nonces, reservas, histórico e hashes. Consultar o estado dos dois provedores e reconciliar qualquer operação pendente ou incerta. Não reenviar. Não alterar o banco, os Secrets, a margem, os signatários ou as reservas.
3. Conferir a versão e o hash de cada serviço na tabela do relatório de publicação e em mainnet.json. Para problema restrito à antecipação de taxas, a versão pública b6a6ffa3-dd3d-4187-87d8-8e4ae0352fd0 já abria a aba correta e passou nos testes de navegador. Não restaurar o executor de testes, o fluxo de passagem da autorização ou versões com chaves de validação vinculadas.
4. Antes de reabrir, comparar os módulos com os hashes privados do titular, conferir os dois recibos, a identidade dos quatro participantes, o saldo próprio do executor e os limites de gas. Verificar a página e Activity em dispositivo móvel e desktop. Uma nova operação financeira de teste exige autorização específica.

## Riscos residuais

Ainda há exposição a atrasos de finalidade, indisponibilidade e limitação das fontes externas, reversão, desvio de preço e variação de gas. A amostra financeira cobre dois endereços e um único tamanho por lado. A disponibilidade de fundos para gas pode interromper a operação. A reciclagem só pode usar receita liquidada com liquidez e solvência verificadas. Não foi realizada auditoria profissional externa.
