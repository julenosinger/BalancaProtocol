# Swap V5 · tempo, consentimento e execução

## Por que a carteira não abriu

O registro enviado pelo titular mostra uma simulação aprovada no bloco 31.831.066, revisão 8, nonce pendente 20 e estimativa de 920.139 gas. O código anterior em `vault/liquidity-ui.cjs` interrompia o fluxo após uma nova preparação se `R.inclusionHeadroom(next.p) > 8000` fosse falso. O erro foi lançado antes de `operation-log.dispatch` e de `eth_sendTransaction`. O teste aprovado naquele bloco não garantia o sucesso do passo seguinte.

No exemplo, o prazo de inclusão era 12:07:46 UTC. O critério estrito exigia chegar à decisão antes das 12:07:38 UTC, mesmo com evidência utilizável até 12:07:41 UTC. Esses 5 s entre cutoff e deadline não são a vida completa da prova. A captura não fornece os tempos intermediários da renovação que falhou. Não permite atribuir a demora exata a um RPC ou a um signatário. Saldo, gas, margem e allowance não explicam aquela mensagem específica.

A reconstrução determinística exercita exatamente 8.000 e 8.001 ms, uma segunda janela curta e cancelamento durante renovação. No monitoramento da versão anterior, houve oito simulações de venda para cinco sessões. O tempo mediano das etapas foi 5.104 ms para provas, 1.194 ms para verificação e 1.625 ms para simulação. Uma renovação levava mediana de 14.695 ms, incluindo a espera da reserva anterior. Etapas paralelas não devem ser somadas. A espera da reserva ocorre antes da nova assinatura. A ordem já começa a envelhecer a partir do bloco escolhido durante a coleta.

## Relógios independentes

| Referência | Regra preservada e responsável |
|---|---|
| Bloco RPC | Menos de 15 s no cliente, tolerância de até 2 s no futuro para o bloco. O hash canônico é conferido novamente. |
| Fontes financeiras | `automation/v5/operations232.cjs` calcula o mínimo das leituras das quatro funções, incluindo conta, ordens e livro, mais 15 s e o prazo da ordem. `swap231.cjs` exige idade de cada observação e preço abaixo de 15 s. |
| Preço e posição | Para inclusão, o cliente também limita os preços a 30 s e as observações de posição a 300 s. A menor data governa. A evidência para pedir a carteira tem validade mais curta. |
| Assinaturas | O domínio EIP-712, endereço do trader, rede, mercado, direção, tamanho, limites, revisão, sequência, âncora e nonce fazem parte das verificações. Mudar o prazo exige uma nova ordem e as assinaturas correspondentes. |
| Prazo | O coordenador público usa timestamp do bloco Elysium + 18 s. `AtomicProofs.sol` exige no bloco de execução um prazo entre o timestamp desse bloco e esse valor mais 30 s. A âncora anterior deve ter entre 1 e 256 blocos e o hash correto. O limite de 30 s é relativo à execução. O coordenador atual emite ordens mais curtas. |
| Reserva e nonce | Não reutilizar uma ordem expirada. A rotação aguarda o prazo da reserva anterior mais 1 s quando necessário. Os últimos 4 s podem se sobrepor à aquisição de novo estado. O nonce da AMM, a sequência da conta de hedge e o nonce pendente da EOA são verificados separadamente. |
| Revisão | Até 180 s no V5. Trata-se de tempo para decidir sobre valores e limites econômicos. Nenhum relógio criptográfico é estendido pela abertura ou pelo fechamento do modal. |
| Confirmação direta | Mais de 8 s para inclusão e mais de 2,8 s para evidência. O botão direto exige ainda 500 ms de folga sobre o menor desses limites. O clique reavalia o estado. |
| Entrega à carteira | O último controle exige mais de 5 s para inclusão, evidência atual, identidade, saldo, nonce, preço de gas, contrato canônico e simulação compatível. O mesmo tempo restante inclui análise da extensão e inclusão no bloco. |
| Falhas | A coleta interativa impõe orçamento de 20 s, timeout de até 14,5 s por requisição de swap e repetição limitada. Não há repetição automática do transporte financeiro. Uma janela curta admite uma segunda rodada. O fluxo não permite mais de duas renovações solicitadas por revisão da mesma operação sem reiniciar explicitamente. |

## Fluxo autorizado

- Venda com allowance suficiente vai à simulação e à revisão do swap. Se a entrada fixa exige aprovação, a preparação da aprovação ocorre sem reservar quatro provas. O recibo compatível provoca releitura de allowance e nova revisão do swap, conservando o tamanho e a direção. Uma redefinição a zero não é aprovação positiva.
- Compra recebe orçamento em USDC com 6 decimais e define o tamanho em WHYPE com 18. O débito exato só fica conhecido com a ordem assinada. O contrato exige limites exatos. Aprovar todo o orçamento como se fosse o custo poderia exceder o necessário. Se o novo custo subir acima da allowance confirmada, o aplicativo interrompe a operação e exige outra decisão.
- O botão de renovação informa explicitamente que poderá abrir a carteira. Somente condições iguais ou melhores de entrada, recebimento e taxa da pool, com os mesmos limites de gas e identidade, permitem continuar. Mudanças materiais mostram os valores para uma nova revisão. Trocas de conta, sessão ou rede invalidam o fluxo. A reserva no diário e a trava do navegador continuam protegendo contra repetição.
- As provas válidas podem reconciliar a conta dentro de `swapAtomic` por meio de `AtomicMandate.recordPair`. A margem já gravada pelo mandato e a observação atual da Hyperliquid são grandezas diferentes. Uma atualização independente não é condição geral para o swap público validado aqui.

## Limite de uso humano

Não há 60 segundos garantidos numa extensão comum com a ordem atual. A aplicação não consegue substituir os dados depois da entrega da transação. Em `automation/v5/test/HumanWindow.t.sol`, os 20 casos de compra e venda, com e sem aprovação anterior, aguardam 0, 5, 15, 30 ou 60 s na carteira e mais 2 s até a inclusão. Os três primeiros tempos passam no cenário local com ordem recém-selada. Os dois últimos revertem sem débito e sem consumo da autorização. A janela real chega à carteira parcialmente consumida.

O experimento TestOnlyIntentAccount separa autorização de limites pelo titular e anexação posterior de evidência nova. Passaram uma decisão de compra após 60 s, uma de venda após 120 s, a rejeição de mudança de termos e de replay. O ensaio usa a conta titular dos ativos da fixture local. Não transforma uma EOA já existente em conta programável e não recebe fundos reais. Adoção exigiria auditoria e autorização próprias. Não foi implantado.


A seção de medições no Preview será consolidada após as execuções públicas. Nenhuma liquidação foi confirmada até este checkpoint.
