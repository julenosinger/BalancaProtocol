# PROMMX 2.3.8 · Da revisão à inclusão

O relógio de 180 s mede o tempo disponível para ler as condições. O caminho direto de uma EOA continua limitado pelo calldata que a extensão recebe. A implantação atual permite uma decisão demorada antes da confirmação no aplicativo, seguida de renovação. Ela não garante 60 s após o envio à extensão.

## Relógios independentes

| Etapa | Condição verificada |
| --- | --- |
| RPC do navegador | Cabeçalho e hash canônicos, idade inferior a 15 s, tolerância de 2 s apenas para o relógio do bloco |
| Candle fechado | Seis períodos UTC de 60.000 ms. O conjunto vence no início do minuto seguinte |
| Amostras | Cada papel confere sua fita, livro, conta, ordens e leitura externa. O menor prazo entre os tempos de coleta mais 15 s limita o pacote |
| Operação | A política contínua usa o timestamp do bloco do coordenador mais 18 s. A verificação Solidity exige um prazo entre o bloco de execução e esse bloco mais 30 s |
| Assinaturas EIP-712 | O domínio, a ordem com deadline, nonce, conta, versão, sequência, âncora e os payloads vinculam os quatro papéis. Uma assinatura não renova um campo isolado |
| Cotação | Corte de revisão mínimo entre o prazo da ordem, expiração do serviço e os tempos de Info, L1Read e preços acrescidos de 15 s |
| Preço na inclusão | Menor entre o deadline da ordem, preço independente mais 30 s e preço do mercado mais 30 s |
| Margem e posição | MAX_AGE da base do mandato é 300 s. O ensaio de piloto usa 15 s. Nenhum deles amplia a exigência de evidência recente do serviço |
| Reserva | O cliente espera o deadline anterior mais 1 s para a mesma rodada, mesmo após vencer a evidência. A reserva da ordem difere do nonce pendente de transação da carteira |
| Confirmação | Porta de preparação exige mais de 2.800 ms de evidência e mais de 8.000 ms de inclusão. Caminho direto ainda exige 500 ms de folga. Despacho final exige mais de 5.000 ms de inclusão, evidência válida e simulação atual |
| Extensão | O relógio continua correndo. Uma aba não pode alterar ou cancelar o que já está aberto na extensão |
| Finalidade | Inclusão bem-sucedida, eventos e leitura do bloco finalizado são necessários. Um retorno de RPC sem recibo não comprova liquidação |

Fontes de código incluem [automation/v5/operations232.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/operations232.cjs), [automation/v5/swap231.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/swap231.cjs), [automation/v5/src/AtomicProofs.sol](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/src/AtomicProofs.sol), [automation/v5/src/AtomicAMM.sol](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/src/AtomicAMM.sol), [automation/v5/src/AtomicMandate.sol](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/automation/v5/src/AtomicMandate.sol), [vault/BalancaAMM.sol](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/BalancaAMM.sol), [vault/HedgeMandate.sol](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/HedgeMandate.sol), [vault/ticket237a.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/ticket237a.cjs) e [vault/operation-log.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/operation-log.cjs).

## Por que a confirmação foi recusada

A ordem da captura antiga ainda tinha 5 s de inclusão quando a primeira evidência já havia vencido. Um eth_call válido em um instante anterior não autoriza a extensão nesse estado. [Actions 51976472504](https://github.com/julenosinger/BalancaProtocol/actions/runs/51976472504) reproduziu o erro com relógio controlado, duas tentativas e zero envio. O teste não identifica qual provedor do navegador do titular consumiu cada milissegundo. A medição pública imediata prévia registrou 6.344 ms nas provas, 1.607 ms na validação, 1.797 ms na simulação e 1.794 ms na confirmação até o adaptador. Restaram 3.248 ms de evidência e 8.248 ms de inclusão.

## Mudança no Preview

A leitura completa sobrepõe a coleta. Quando a leitura anterior foi rápida, seu início pode ser deslocado até 1.800 ms dentro da coleta, amostrando um bloco mais recente. O navegador aguarda a virada crítica antes de assinar. Mantém a referência à reserva anterior mesmo se o objeto de cotação tiver sido descartado. Há no máximo uma repetição transitória por pedido interativo, com orçamento de 20 s e até 14,5 s por resposta. Timeout ambíguo interrompe a solicitação. Uma renovação com janela curta comporta até duas rodadas. O despacho e o pedido de carteira ficam fora das repetições.

Parâmetros financeiros mais desfavoráveis exigem consentimento novo. Ganhos dentro dos limites anteriores só são aceitos com identidade, nonce, sequência, revisão, escopo, margem e limites de gas compatíveis. A aprovação não delega o swap ao aplicativo.

## Alternativa com decisão longa na carteira

O contrato V5 confere msg.sender contra order.trader. Uma EOA que assina a transação final não pode trocar as quatro provas depois. O ensaio [d1dd65b83d15](https://github.com/julenosinger/BalancaProtocol/commit/d1dd65b83d1528cb7917b6724b3aea36a3dbe200) usa um adaptador imutável por titular no ambiente Foundry. A EOA autoriza termos tipados e uma allowance exata a esse adaptador. O executor paga gas, obtém evidência nova para o endereço do adaptador e pode executar só para o próprio titular. O contrato consome um nonce cancelável e reverte integralmente se a taxa em USDC ou os saldos finais violarem os limites. A diferença não consumida volta à carteira.

[Actions 51977358040](https://github.com/julenosinger/BalancaProtocol/actions/runs/51977358040) exercitou 19 cenários da primeira versão, inclusive compras e vendas com 5, 15, 30, 60 e 120 s de decisão antes das novas assinaturas. O avanço de tempo no EVM foi controlado. [Actions 51979153297](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979153297) mediu separadamente a passagem de tempo real no adaptador sem transporte financeiro. Os dois experimentos são distintos.

Não há adaptador, executor ou nova autorização ativados nas redes públicas. Uma aprovação anterior ao AMM não confere nenhuma permissão ao protótipo.

## Evidência final de tempo humano

[Actions 51979153297](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979153297) executou 24 combinações de compra e venda, aprovação e troca, leitura de 0, 5, 15, 30, 60 e 120 segundos no navegador com espera adicional correspondente no adaptador de laboratório. Cada caso registrou uma solicitação, bloqueio de duplicidade e rejeição local. Doze casos exibiram aviso de expiração durante a espera na carteira. Esse exercício de interface com parâmetros locais não avalia inclusão de blockchain.

O ensaio mais recente do adaptador de autorização econômica em [Actions 51979776319](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979776319) abrangeu 24 casos contratuais. O titular fixa rede, verificador, titular, AMM, par e direção, máximo de entrada, mínimo de saída, teto de taxa, destinatário, nonce e prazo. O gasto limitado, cancelamento, devolução de sobra e proteção de repetição foram testados em EVM local. A cadeia real precisaria de uma implantação aprovada, endereços de adaptadores, integração da carteira e uma política segura de execução posterior.

Na versão 21, [Actions 51983378237](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983378237) registrou duas entregas diretas em menos de um segundo, com aproximadamente 11 s de inclusão remanescente. Uma pessoa que leva 15 s para conferir uma transação já aberta na extensão pode ultrapassar o prazo. Essa incompatibilidade com a meta de 60 s impede a classificação de prontidão. Não há garantia de que uma transação entregue seja incluída.
