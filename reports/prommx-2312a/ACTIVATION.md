# PROMMX 2.3.12A · Verificação pública de 28 de dezembro de 2026

A ativação foi revertida por regressão de disponibilidade. A fase segue aberta.
O [preview da fase](https://prommx-2312a-preview.julenosinger.workers.dev/) voltou a servir a tarifa anterior. Não há comprovação de redução em uma liquidação real.

## Resultado observado

| Medição | Janela 1 | Janela 2 | Conjunto |
| --- | ---: | ---: | ---: |
| Cotações completas no navegador | 97/120 | 89/120 | 186/240 |
| Primeiras cotações completas | 17/24 | 17/24 | 34/48 |
| Respostas HTTP 409 na leitura de tarifa | 34/68 | 42/75 | 76/143 |
| Leituras de saldos válidas | 24/24 | 24/24 | 48/48 |
| Erros JavaScript capturados nas janelas | 0 | 0 | 0 |

Em 48 sessões do Chromium, os testes alternaram entre três larguras, quatro URLs e cinco quantidades. O prazo de cada tentativa foi de oito segundos. A disponibilidade foi de 77,50%, contra 93,33% em uma medição anterior do mesmo preview e meta de 99%. Os percentis consideram as respostas bem-sucedidas. O p95 foi de 7.261 ms para a primeira cotação e 2 ms para a reutilizada. Cada erro de leitura e cada tentativa de cotação pertencem a denominadores distintos.

## Tarifas vistas no aplicativo durante o teste

| Direção | Padrão | Faixa observada com a política ativada |
| --- | ---: | ---: |
| Venda de WHYPE | 0,000684608283 WHYPE | 0,0003658025 a 0,0003663146235 WHYPE |
| Compra de WHYPE | 0,053900 USDC | 0,040596 a 0,040652 USDC |

As reduções cotadas ficaram entre 46,49% e 46,57% para venda e 24,58% e 24,68% para compra. As medições diretas alternadas retornaram três tarifas otimizadas válidas em oito tentativas e cinco recusas de capacidade. A cobrança efetiva depende da liquidação. Nenhum teste financeiro foi enviado. Os cálculos de cobertura e gas passaram na [verificação independente](https://github.com/julenosinger/BalancaProtocol/actions/runs/52384210503). O teste não inclui novas provas assinadas ou latência de inclusão.

## Revisão e regressões

Na [primeira série](https://github.com/julenosinger/BalancaProtocol/actions/runs/52386409941), quatro de cinco cenários passaram. As quatro chamadas à carteira foram rejeitadas localmente pelo adaptador de teste. A recuperação do histórico excedeu o prazo após quatro respostas 409. Na [comparação posterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/52389362610), a 2.3.12 obteve 4/5 e a 2.3.12A obteve 2/5. Três cenários da 2.3.12A pararam na cotação. O arquivo JSON mantém as duas séries e os erros. O teste de concorrência reproduziu recusas quando dois leitores acordaram na mesma janela de capacidade. A simulação isolada evitou 308 recusas em 656 chamadas controladas. Não há atribuição individual de todas as falhas HTTP a essa condição.

A [suíte do código](https://github.com/julenosinger/BalancaProtocol/actions/runs/52381074393) passou em 1.473 testes Node e 179 Foundry, incluindo 3.072 casos de fuzzing e 6.144 chamadas de invariantes. A falha no navegador impede certificar zero regressões. A liquidez pública permanece fora desta intervenção.

## Recuperação e preservação

A entrada otimizada foi retirada. Depois da reconciliação, os serviços foram restaurados às versões anteriores. As oito páginas retornaram seus hashes iniciais do leitor público. As oito consultas de tarifa padrão passaram na verificação posterior. A [Activity](https://github.com/julenosinger/BalancaProtocol/actions/runs/52384799057) mostrou os três recibos públicos históricos, uma vez cada, nas oito versões. Essa amostra pontual não mede disponibilidade sustentada. A primeira execução da verificação de páginas recusou quatro redirecionamentos históricos. A correção do teste valida o destino exato antes de ler a página. A execução seguinte registrou seis respostas 409 sob a política anterior, mantidas nas evidências.

Para recuperar o serviço em uma nova intervenção, interromper a admissão otimizada, aguardar o vencimento das ofertas, reconciliar operações e nonces, restaurar as referências anteriores verificadas e repetir os testes de tarifas e Activity. Não excluir registros nem retransmitir ordens incertas. O pacote contém apenas resultados públicos e agregados.
