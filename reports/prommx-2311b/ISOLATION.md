# Verificação de isolamento da 2.3.11B

A branch de trabalho é feature/prommx-2.3.11b-operational-fix. A única publicação permitida é prommx-2311b-preview. Não há comando de implantação financeira nestes workflows. O cliente e o intermediário de acesso público são verificados por SHA-256. A publicação do intermediário exige manter os dois vínculos originais de serviço sem mudar os serviços aos quais apontam.

## Registros da Cloudflare

- BEFORE.json contém ETags e datas dos serviços, compatibilidade, vínculos de serviços e IDs das versões da primeira leitura. ISOLATION.json identifica a primeira B e registra na seção protected a leitura das quatro publicações anteriores depois da ativação de B.
- Para os dois módulos públicos de cada versão, a verificação usa os SHA-256 anteriores, conservados em mainnet.json da versão 239, evidence.json da 2310, readback.json da 2311 e BEFORE.json da 2311B. No pacote esses arquivos estão em docs/previous-releases e docs. A rotina compara separadamente versão, vínculos, datas, flags e ETags. Nenhum valor de Secret é coletado.
- Antes e depois da segunda rodada pública, o navegador e as consultas HTTP verificam os arquivos servidos. Os SHA-256 de / e /vault/forge-reader.js são distintos dos hashes dos módulos do Worker. A compilação final verifica os bytes do JavaScript e o marcador X-Prommx-Release 2311B.2. O marcador identifica a correção de concorrência dentro da fase B.
- A primeira leitura da API de telemetria não forneceu contagens HTTP úteis. A consulta de invocações do Worker B agrupa os estados da execução, incluindo interrupções do cliente. O resultado não mede o sucesso das cotações. Não foi habilitada nova instrumentação nos serviços compartilhados.

## Verificação dos contratos

O teste usa dois provedores em cada rede e um bloco finalizado comum. Para cada contrato compara o Keccak-256 do código com a identidade fixada antes de B. Também registra SHA-256 dos bytes e o resultado da consulta histórica no bloco anterior à primeira publicação. O cabeçalho histórico deve corresponder à captura feita antes da publicação. Um provedor que não serve estado antigo é registrado como indisponível e não recebe crédito por essa comparação. Uma divergência nos bytes é tratada como falha. Os dados ficam em validation/preservation.json e validation/protected-after.json. A conferência cobre AMM, mandato, provas e dependências de tokens nas duas redes, além de roteador, implementação e tokens da execução Mainnet. O replay V4 é uma verificação separada.

## Erros observados

O teste histórico de navegador registrou em uma execução HTTP 409 ao consultar o preço efetivo do recibo 6 pelo serviço 237 na Testnet. O mesmo recibo fora aceito para os dois adaptadores na primeira rodada. O código do cliente bloqueou a validação em vez de substituir o preço. O artefato inclui o log da ocorrência, a verificação direta com dois RPCs e a execução das mesmas nove verificações históricas. Um resultado posterior positivo não exclui a falha anterior. Não há evidência de causa exata no provedor externo.

Em uma reprodução controlada da primeira publicação B, quando faltava o histórico opcional de negociações, 1 de 10 leitores concorrentes recebeu HTTP 200 e os 9 restantes receberam 503. O código descartava o resultado não reutilizável antes de atender quem já aguardava. A correção separa a entrega aos leitores concorrentes do cache futuro, com prazo máximo de 150 ms e invalidação imediata em envio financeiro. O teste passou com 10 de 10 na reprodução corrigida. As duas rodadas públicas têm registros separados.

## Carteiras e valores

O arquivo FIRST-B-CHECKS.json conserva duas leituras públicas, com allowance zero, de uma simulação de approve de 0,001 WHYPE. A alta de 500.000.000 a 500.050.000 wei por unidade reproduz um caso em que o limite autorizado teria aumentado. A amostra não recupera o segundo bloco da tentativa original do proprietário. As mudanças de preço, recusas e incertezas de transmissão foram testadas com adaptadores. A entrada em extensões reais, ERC-1271, envio financeiro, tempo de quatro provas e consolidação de novo recibo permanecem sem demonstração.

Arquivo ECONOMICS.json compara a remuneração lida nas ofertas com a política candidata calculada a partir do diário finalizado. As coletas usam instantes diferentes. A coluna de redução não representa economia obtida em uma execução. Somente a política em uso pelo executor original pode ser aceita no caminho financeiro atual.

## Recuperação

Se for necessário interromper a demonstração, parar apenas o novo endereço B. Para voltar à primeira B, a referência é firstPublication no ISOLATION.json, vinculada ao commit ab11586b25bb54767b343e7b55debcf26125ad8e. Antes de repetir qualquer pedido, conferir o hash, o nonce e o estado de autorização de tokens na origem de envio. Nunca trocar os ambientes, copiar signatários ou reprocessar operações de resultado incerto. A política de gas do executor permanece sem autorização de mudança. Uma eventual ativação exigirá nova decisão sobre o código privado verificado, orçamento, fila e plano de reversão descrito em docs/base/EXECUTOR.md.

## Ajustes da verificação após a primeira rodada

No commit 2e9ed297, a primeira consulta de disponibilidade recusou o redirecionamento das raízes protegidas. A leitura dos quatro módulos anteriores confirmou o redirecionamento HTTP 302 para /?v5=99901#mainnet/overview na mesma origem. O teste agora confere o destino completo e constrói um único GET para a rota fixa. A raiz da B deve responder diretamente. Nenhum destino arbitrário é aceito.

Na Mainnet o bloco finalizado 32.524.732 ainda antecedia a captura 32.527.337. A verificação anterior pressupunha que a finalidade avançaria durante o ensaio. A verificação atual compara o código em três pontos distintos, no cabeçalho histórico, no bloco finalizado comum e em um bloco incluído após a captura. Confere a canonicidade de cada referência ao terminar. O código incluído não tem classificação de finalizado. Os dois provedores devem concordar com todos os hashes esperados nos blocos finalizado e incluído.

A primeira B teve 111 de 120 cotações completas, p95 inicial de 1.736 ms, reutilização em 2 ms e saldos em 432 ms. Foram 13 falhas em 42 leituras de tarifa, 10 por limitação, duas por indisponibilidade e uma por expiração. No ensaio separado, 36 de 36 chegaram a Ready, sendo 31 em até 8 segundos. Em 108.045 quadros durante 1.800.222 ms, foram registradas 115 interrupções, 104 recuperações dentro das janelas, 0 retrações e 0 perdas de valor ou de detalhes. O relatório preserva cada tentativa e as interrupções sem recuperação dentro da própria janela. A comparação entre as duas rodadas não isola diferenças de carga, horário ou disponibilidade do executor.

A revisão dda3b31 confirmou os dez recursos HTTP e o bloco da Testnet. Uma das leituras de eth_getCode na Mainnet retornou erro RPC -32000. O teste foi mantido e passou a usar o mesmo par de provedores que atende às consultas de estado histórico do diário, Kinetiq e dRPC. O teste não aceita divergência de código, respostas vazias ou uma única fonte para os blocos incluído e finalizado.
