# PROMMX 2.3.9 · Executor, gas e operação

O titular entrega ao serviço uma intenção e sua assinatura. O serviço aceita exclusivamente esse formato. Qualquer executor pode chamar execute com uma autorização válida e as quatro provas. A conta de gas é separada das identidades de Treasury, hedge, AMM e signatários. A assinatura da intenção não paga gas. Aprovação e cancelamento on-chain ficam a cargo da carteira. O executor paga a inclusão da liquidação e também suporta o gas de uma reversão.

## Operação do serviço

- automation/settlement239/service.cjs expõe serve com configuração de implantação fornecida fora do aplicativo, ABI revisada, provedor de cotação de gas, assinador de transações separado, diário SQLite durável e saída de monitoramento. A função verifica os dados da configuração contra o plano. A distribuição segura desses parâmetros e a custódia do assinador ainda dependem do operador do serviço.
- O servidor escuta em loopback. Requer proxy com TLS e limitação por origem e IP, além do limite global local de 60 entradas por minuto, quatro admissões simultâneas e corpo máximo de 4.096 bytes. A origem HTTP não prova identidade. O serviço confere a assinatura e recusa calldata fornecido pelo cliente.
- POST /intent recebe o pacote. GET /intent/{digest} fornece o andamento sem assinatura. GET /health mostra a fila. A aplicação usa o endereço fixado da implantação. Um processo escritor por conta de gas, rede e banco. O supervisor consulta a fila a cada 1,25 s. Não há eleição distribuída entre hosts.
- A fila aceita até 64 itens ativos. A chave composta impede dois pacotes concorrentes para o mesmo titular e nonce na mesma conta de execução. Uma reserva de preparação sem hash pode ser recuperada após 90 s. Erros transitórios permitem até três tentativas antes de enviar, com espera de 21 s e prazo remanescente suficiente. O contrato continua sendo a autoridade global contra replay.
- O hash assinado fica gravado antes da transmissão. Um erro após esse ponto abre estado incerto. Após reinício, a rotina só consulta o recibo. Não retransmite automaticamente. Uma perda definitiva antes da entrega ao nó pode bloquear a conta. É necessário investigar hash, nonce, recibos e mempool antes de liberar o serviço. Essa contingência ainda exige supervisão humana.
- O histórico local guarda os limites e identificadores. O banco do executor contém assinaturas executáveis. Manter arquivo e backups privados com criptografia, permissão mínima e política de retenção. Logs de diagnóstico não devem receber dados brutos nem chaves.

## Política econômica

A taxa é um valor exato na entrada, com agendas distintas para WHYPE e USDC. O supervisor exige uma cotação de custo verificável vinculada ao token e ao hash do bloco, com idade inferior a 15 s. A cobertura mínima em unidades atômicas é o arredondamento para cima de gasCap × maxFeePerGas × preço atômico por HYPE / 10¹⁸. Um valor insuficiente encerra a preparação sem elevar a taxa. O envelope final usa estimativa acrescida de 15%, limitada pela política. Um executor pode perder gas em uma corrida de inclusão, inclusive com outro executor permissionless. O teto assinado protege o titular.

O laboratório fornece gas de Anvil e aceita a despesa local. As taxas de 7 unidades atômicas de WHYPE e 9 de USDC exercitam a contabilidade. Não representam preços públicos nem uma previsão de rentabilidade. O teste de cobertura com arredondamento, preço vencido ou divergente é separado. Ainda faltam o financiador externo, a cotação verificável em serviço, a tarifa economicamente viável, o assinador restrito e o proxy autorizado. Não há autorização para financiar o serviço pela pool, margem ou Treasury.

## Alarmes e interrupção

Alertar para fila crescente, histórico de recusas, diferença entre provedores, saldo abaixo do teto, preço vencido, perda de quórum, erro de nonce ou qualquer hash incerto. Em incidente, bloquear novas admissões, manter leitura de recibos, conservar o diário e impedir segundo escritor. Recolher métricas por rede e por papel. Nenhuma chave de prova deve assinar transações.
