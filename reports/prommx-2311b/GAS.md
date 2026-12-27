# 2.3.11B | Aprovação e cancelamento com gas variável

## Diagnóstico

Na base ca8187c560cfd0583ff89398bde0e059d4a0df67, a tela da aprovação obtinha outra amostra depois do clique. A função Gas.within encerrava o fluxo com GAS_REVIEW tanto para aumentos de qualquer limite consentido quanto para mudança de rede, formato ou referência de bloco. A captura mostra somente a primeira amostra. Sem a segunda amostra do incidente, não há como atribuir o erro a uma variação específica.

A origem do preview B usa a revisão adaptativa no fluxo dinâmico. Um aumento de limite, taxa máxima, prioridade ou teto total abre uma confirmação atualizada na mesma janela, com a transação completa, a indicação dos componentes que aumentaram e o teto anterior. A função TxReview.start com reutilização limpa as linhas antigas após o clique. A função ask com a opção prepared exige outro clique. O prazo original de 180 segundos é compartilhado. Há no máximo duas novas revisões por transação. Nova alta depois da terceira confirmação encerra sem chamar a carteira. Uma redução dentro dos limites usa diretamente os valores menores.

## Limites e exemplo reproduzível

Cada cotação de gas usa eth_estimateGas e eth_gasPrice em dois provedores. A amostra inclui rede, bloco comum, base fee e, quando disponíveis, eth_feeHistory e eth_maxPriorityFeePerGas. O caminho EIP-1559 combina a base com a prioridade e considera a previsão para a taxa máxima. O caminho legacy envia apenas gasPrice. Mudança de modelo, cadeia, recuo de bloco ou perda da âncora canônica interrompem o fluxo. Se a altura avançar, ambos os provedores precisam confirmar o hash do bloco anteriormente revisado.

O maior consumo estimado pelos dois RPCs recebe a folga preexistente de 15% com arredondamento para cima. Essa folga cobre variação de execução entre simulação e inclusão. É uma escolha conservadora herdada, sem comprovação de ótimo estatístico. Os limites do manifesto permanecem em 100.000 unidades e 0,6 gwei, máximo absoluto de 0,000060 HYPE por autorização ou cancelamento. O consentimento da tela pode ser menor. A estimativa financeira usa unidades estimadas sem a folga. O custo efetivo vem do recibo.

| Exemplo controlado de aprovação de 0,001 WHYPE | Valor |
|---|---|
| Estimativa e limite | 54.220 e 62.353 unidades |
| Preço inicial e prioridade | 0,5 e 0 gwei |
| Estimativa inicial | 0,000027110 HYPE |
| Teto inicial | 0,0000311765 HYPE |
| Novo teto com prioridade de 0,001 gwei | 0,000031238853 HYPE |

O último valor exemplifica uma nova confirmação. Não é uma medição da rede. O fluxo do swap continua a separar o gas da carteira, a taxa da pool e a remuneração do executor que paga a liquidação. Nenhuma mudança de tarifa, assinatura ou movimentação é feita por este teste.

## Segurança e recuperação

A aprovação revalida conta, rede, código, saldo, allowance, nonces, simulação e limites da cotação antes de chamar a carteira. Os limites rígidos permanecem obrigatórios mesmo com nova confirmação. Se a allowance já for suficiente, a aprovação é dispensada. O reset de uma allowance parcial e a autorização subsequente são transações distintas, cada qual sujeita à revisão. O journal registra o pedido antes da chamada. A recusa 4001 registra rejeição. Em resposta incerta, consulte a carteira e a aba Activity. A busca por eventos finalizados em dois RPCs continua sem envio automático. Um cancelamento com resultado incerto também bloqueia nova submissão automática. Caso a carteira jamais tenha enviado o pedido e não haja evento nem hash, é necessária conferência independente do histórico. O bloqueio conservador pode permanecer até a reconciliação.

## Verificação

Execute com dependências instaladas em vault.

```sh
node --test automation/test/gas2311.test.cjs automation/live2311/gas2311b.test.cjs
```

Os novos casos chamam perform e cancel, incluindo o código de review.js com DOM controlado. Os adaptadores locais representam rejeição, concorrência de allowance, perda de resposta, nova confirmação, queda de preço, falhas RPC, expiração, alteração de identidade e reorganização. Esses testes não atestam o comportamento de uma extensão instalada nem liquidação em Mainnet. A aplicação controla a solicitação enviada à extensão. O proprietário deve conferir os parâmetros finais exibidos pela carteira antes de autorizar.
