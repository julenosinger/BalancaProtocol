# PROMMX 2.3.12A — correção da expiração da revisão

[Aplicativo publicado](https://prommx-2312a-preview.julenosinger.workers.dev/) · [Código da aplicação](https://github.com/julenosinger/BalancaProtocol/commit/308f26bfb14a618a2860ec9b5ab1070dbea36b11) · Elysium Mainnet 99901

**Instalação verificada. Aceitação operacional pendente.** As medições abaixo incluem as falhas. A validação de uma liquidação financeira permanece em aberto.

## Integridade e alcance

Os três SHA-256 ativos coincidiram com os valores autorizados antes e depois da instalação. O arquivo measurements.json separa os hashes aprovados dos hashes lidos após a ativação.

| Artefato | SHA-256 |
|---|---|
| policy2312a.mjs | f1223bfea882098ff7e69aa9cbf01654991b3ff0eb768252455d67a3a4502891 |
| candidate.mjs | 5b51c5422a4f3fd98e4becbc8da262713011eda86cec4afceead82661eee0dab |
| index.js | 1926a541949442838a692d9a5f1c17cb842ee1f18eb6308b9807a6e6f07be47e |

A revisão distingue a validade breve da tarifa do prazo da intenção. Uma nova oferta precisa ter emissão independente e validade própria. Uma diferença financeira antes da assinatura exige nova confirmação. Se a verificação posterior à assinatura falhar, a aplicação interrompe a entrega. Nenhum consentimento assinado é reescrito. A seleção da Price2312A continua a depender do vínculo do serviço e das verificações de elegibilidade. Os limites de gas e os controles financeiros foram mantidos.

## Validação publicada

| Janela | Chamadas de carteira verificadas | Ofertas avulsas válidas | HTTP 409 avulsos |
|---|---|---|---|
| 1 | [0/3](https://github.com/julenosinger/BalancaProtocol/actions/runs/52423199879/job/162164091398) | [3/8](https://github.com/julenosinger/BalancaProtocol/actions/runs/52423199879/job/162165578635) | 5 |
| 2 | [2/3](https://github.com/julenosinger/BalancaProtocol/actions/runs/52424202106/job/162167485406) | [4/8](https://github.com/julenosinger/BalancaProtocol/actions/runs/52424202106/job/162168490844) | 4 |
| 3 | [0/3](https://github.com/julenosinger/BalancaProtocol/actions/runs/52423199879/job/162169772572) | [2/8](https://github.com/julenosinger/BalancaProtocol/actions/runs/52423199879/job/162171131424) | 6 |

O teste com Chromium usa o leitor publicado com SHA-256 c242cd797b259d1bd1ab6ea233d493ec110e3e3f013a9981b576355dd9134434. Um adaptador local sem chaves recusa as chamadas. As leituras RPC são públicas. O teste bloqueia as escritas externas. Uma chamada eth_sendTransaction neste teste representa um pedido de aprovação recusado localmente. A assinatura de uma intenção usa eth_signTypedData_v4. Não houve assinatura válida, entrega de ordem ou gasto pelo agente.

| Janela | Largura | Sentido | Espera após abrir | Renovação observada | Chamada local | Desfecho |
|---|---|---|---|---|---|---|
| 1 | 1440 | Venda | 16 s | Não | Nenhuma | BACKOFF_TIMEOUT_OTHER |
| 1 | 390 | Compra | 16 s | Não | Nenhuma | CONFIRM_OTHER |
| 1 | 768 | Venda | 20 s | Não | Nenhuma | CONFIRM_MARKET |
| 2 | 1440 | Venda | 16 s | Sim | eth_signTypedData_v4 | REJECTED_LOCALLY |
| 2 | 390 | Compra | 16 s | Sim | eth_sendTransaction | REJECTED_LOCALLY |
| 2 | 768 | Venda | Sem revisão | Não | Nenhuma | QUOTE_TIMEOUT_OTHER |
| 3 | 1440 | Venda | 16 s | Não | Nenhuma | BACKOFF_TIMEOUT_OTHER |
| 3 | 390 | Compra | 16 s | Não | Nenhuma | BACKOFF_TIMEOUT_OTHER |
| 3 | 768 | Venda | 20 s | Não | Nenhuma | CONFIRM_MARKET |

Entre as três janelas acima, o diagnóstico da segunda janela respeita a contagem para nova leitura. Os demais testes usam o limite original de quatro interações e 14 segundos por espera de recuperação. As janelas não são simultâneas. O registro preserva cada tentativa, inclusive quando a revisão não abre. A renovação observada exige duas respostas de oferta verificadas com nova emissão a partir do vencimento da primeira.

As consultas avulsas, com intervalo mínimo de 13,3 segundos após cada resposta e respeito ao Retry-After, produziram **9/24 (37,50%)** ofertas válidas. A meta é 99%. Das 15 falhas HTTP 409, 13 vieram classificadas como limitação de RPC. Uma teve classificação de transporte e outra ficou sem classificação reconhecida pelo coletor. Nas mesmas três janelas, o navegador recebeu 12/41 respostas HTTP 200 de tarifa, incluindo acertos de cache. As duas amostras têm perfis distintos. Não se deve combinar os denominadores.

Na amostra avulsa, a remuneração da venda variou de 0,0003658025 a 0,0003658756605 WHYPE e a da compra de 0,040596 a 0,040604 USDC. Como referência, a tarifa padrão observada foi 0,000684608283 WHYPE e 0,053900 USDC. O p95 das nove consultas avulsas bem-sucedidas foi de 3.266 ms, pelo método do posto mais próximo. Esse intervalo mede o endpoint de tarifas, sem representar o tempo da cotação completa. A taxa de cada operação depende do gas e da elegibilidade. Nenhuma economia foi comprovada em recibo nesta intervenção.


### Espera de 35 segundos na revisão e até 18 segundos antes da recusa local

[Janela adicional do navegador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52426480396). Este cenário foi separado das três janelas padronizadas. Cada caso usa o mesmo leitor publicado e o serviço de preços real. A espera na carteira só ocorre se a revisão alcançar o adaptador.

| Largura | Sentido | Leitura | Renovou | Método local | Tempo no adaptador | Resultado |
|---|---|---|---|---|---|---|
| 1440 | Venda | 35 s | Não | Nenhuma | — | CONFIRM_MARKET |
| 390 | Compra | 35 s | Sim | eth_sendTransaction | 18000 ms | REJECTED_LOCALLY |
| 768 | Venda | 35 s | Não | Nenhuma | — | CONFIRM_MARKET |

Considerando todos os cenários publicados, 11 de 12 abriram a revisão e 3 de 12 concluíram a verificação até a recusa local. O adaptador recebeu um pedido de assinatura e dois pedidos de aprovação. Não houve chamadas duplicadas ao adaptador nem exceções JavaScript detectadas por pageerror. As consultas de tarifa no navegador somaram 17/48 respostas HTTP 200, incluindo cache. Estes resultados limitam o que se pode afirmar sobre disponibilidade. Nenhuma assinatura real foi coletada.

### Limitação da revisão atual

Na janela de 35 segundos, as duas vendas receberam HTTP 409, com classe candles e erro NO_MARKET, depois de duas tentativas internas de leitura. A profundidade de mercado da interface respondeu HTTP 200. A informação usada pelo executor para gerar a oferta continuou indisponível. O aplicativo converte a resposta em QUOTE_NO_MARKET. Esse código fica fora da lista de recuperação no modal. Nenhuma das duas vendas chamou a carteira. Sem uma oferta válida, a operação deve ficar bloqueada. O diagnóstico não autoriza usar o preço anterior nem alterar a política.

Na compra do celular a tarifa mudou de 0,040596 para 0,040604 USDC. A segunda confirmação chegou ao pedido de aprovação do token, recusado pelo adaptador após 18 segundos. A solicitação de assinatura de intenção observada no teste com pausa de 16 segundos também foi recusada pelo adaptador. Ainda não se demonstrou a liquidação real neste código. Recomendamos aguardar a recuperação do serviço de tarifas antes de gastar gas em uma aprovação.

## Continuidade e diagnóstico

[Suíte histórica](https://github.com/julenosinger/BalancaProtocol/actions/runs/52425425151) executada no código da aplicação. As 60 comparações históricas foram idênticas byte a byte. Passaram 9/9 cenários de navegador. Os detalhes constam no campo historical. A comparação visual usa a base determinística original. Ela não mede a disponibilidade dos provedores de Mainnet.



Foram verificados os sete aplicativos protegidos, seus módulos, versões e configurações. Todos os sete retornaram HTTP 200 na página e no leitor, com hashes inalterados. Na leitura da tarifa padrão, os mesmos quatro aplicativos retornaram 409 antes e depois. [Antes](https://github.com/julenosinger/BalancaProtocol/actions/runs/52383742948/job/162155959042) · [Depois](https://github.com/julenosinger/BalancaProtocol/actions/runs/52383742948/job/162166845483). O código público classifica RPC_THROTTLED como rpc. Os registros disponíveis não permitem atribuir cada recusa a um provedor. O controle de leituras RPC e a formação da tarifa foram preservados. Não foi identificada incompatibilidade de artefatos que justificasse reverter a instalação. A ocorrência anterior e a preservação dos sete artefatos não demonstram que a disponibilidade atual seja suficiente.

A releitura em dois RPCs confirmou a identidade dos cinco contratos, o adaptador, os nonces e a reserva de gas. As duas allowances foram consultadas. Não se presume que o saldo ou a autorização continuem iguais no momento da próxima revisão. [Verificações em rede](https://github.com/julenosinger/BalancaProtocol/actions/runs/52384210503). Sem implantação de contrato, aporte, operação de Treasury ou alteração de assinador.

[Suítes do código instalado](https://github.com/julenosinger/BalancaProtocol/actions/runs/52420941384) com 1.486 testes Node, 179 Foundry, 3.072 casos de fuzzing e 6.144 chamadas de invariantes. [Compilação pública](https://github.com/julenosinger/BalancaProtocol/actions/runs/52420941285) · [Conferência do módulo](https://github.com/julenosinger/BalancaProtocol/actions/runs/52422465051) · [Simulação de revisão e carteira](https://github.com/julenosinger/BalancaProtocol/actions/runs/52420941298). A simulação cobre 16 segundos de revisão mais 18 segundos na carteira nos dois sentidos. O sucesso local usa entrega simulada. A geração real das provas, a liquidação e a taxa realizada aguardam operações do proprietário.

## Recuperação segura

1. Diante de tarifa indisponível, aguardar a contagem do aplicativo. Atualizar a revisão e comparar os termos antes de confirmar. A aprovação do token e a assinatura do swap são etapas distintas.
2. Se houver entrega incerta, consultar Activity e reconciliar a ordem, os eventos e o nonce em duas fontes. Não reenviar.
3. Em caso de incompatibilidade da instalação, conferir versões e hashes novamente, verificar pendências, compromissos e ofertas em vigor. Restaurar primeiro a publicação anterior da própria 2.3.12A. Aguardar a drenagem segura antes de reverter o módulo privado, se necessário. Preservar o estado da fila e os vínculos. Repetir as verificações de integridade e cobertura de gas.
