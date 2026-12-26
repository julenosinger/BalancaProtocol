# PROMMX 2.3.8 · Saldos da carteira

O painel descartava o snapshot após falha ou vencimento. A leitura de exibição concorria com a verificação completa no mesmo agendador, e uma preparação longa podia adiar a próxima atualização. A reprodução inicial demonstrou a perda do valor vencido. A causa da falha de transporte original no computador do titular permanece desconhecida.

## Alterações

- [vault/swap-wallet.cjs](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/vault/swap-wallet.cjs) mantém separadamente o último snapshot completo da mesma conta, rede e aba. O estado atual fica indisponível quando a leitura falha. O valor anterior aparece como “stale” ou “antigo”. Ausência sem referência nunca se converte em zero.
- A aba visível reavalia a necessidade de leitura a cada segundo. O intervalo normal é 8,5 s e a recuperação tem espera crescente limitada a 9 s. A troca de escopo aborta o pedido em andamento. A confirmação financeira invalida o checkpoint.
- [multi/registry.js](https://github.com/julenosinger/BalancaProtocol/blob/6e5686e194aaeb07f44d30ee13c4a1bd42d64b86/multi/registry.js) reserva uma fila de leitura com capacidade um, independente das assinaturas. Um limite de 3,4 s por provedor evita “Checking” indefinido. Na Mainnet o endereço público da PublicNode já utilizado nas verificações passa a integrar a lista connect-src. A retomada refaz a leitura completa, sem misturar blocos ou redes. A Testnet usa apenas a origem cadastrada.
- O leitor valida chain ID, endereços da rede, contrato destinatário da allowance, código de agregação, decimais 18 e 6, timestamp, número e hash. O HYPE nativo é consultado no mesmo bloco. Identidade e decimais inválidos geram recusa.
- 25%, 50% e MAX são calculados com inteiros. O limite de venda considera também o caixa disponível em USDC usando o teto conservador de preço. Compras respeitam saldo, orçamento, disponibilidade de WHYPE e tamanho máximo. A cotação e a simulação ainda podem recusar por mercado, exposição, margem ou gas.
- Saldo apresentado e autorização financeira têm fontes de validação separadas. A execução usa as leituras fixadas no checkpoint V5, confirma saldo e allowance e repete as verificações de envio. Uma aprovação insuficiente pode exigir zerar a allowance antes da aprovação exata. Nenhuma permissão ilimitada foi adicionada.

## Evidência publicada na versão 20

[Actions 51979153359](https://github.com/julenosinger/BalancaProtocol/actions/runs/51979153359) abriu as duas redes com adaptadores EIP-1193 de leitura usando RPC real. Após a primeira leitura, o navegador descartou deliberadamente as respostas dos provedores. O teste conferiu o aviso, bloqueio do MAX e recuperação automática. Nenhum saldo foi injetado e o teste não solicitou provas nem transações.

| Rede | Antes em WHYPE | Durante a interrupção | Depois em WHYPE | Pedidos descartados |
| --- | --- | --- | --- | --- |
| 99901 | 0.09 | 0.09 (stale) | 0.09 | 9 |
| 99801 | 0.001 | 0.001 (antigo) | 0.001 | 9 |

As imagens stale-mainnet, stale-testnet, recovered-mainnet e recovered-testnet do pacote registram as duas transições. Os 72 cenários adicionais verificaram os dois idiomas, as redes, os temas claro, escuro e do sistema, três larguras, a inversão de ativos e o campo sem linha de foco. Os controles de teclado e a cor do rótulo foram preservados.

## Mensagens nos dois idiomas

O teste adicional [Actions 51982055277](https://github.com/julenosinger/BalancaProtocol/actions/runs/51982055277) revelou que a última frase do diagnóstico de desvio de oráculo terminava em ponto e o dicionário só tinha a versão sem ponto. A oferta de compra sem profundidade também manteve dois fragmentos em inglês. A versão 21 cobre esses textos, com verificações específicas de tradução e de geometria no navegador.

## Repetição na versão final

[Actions 51984021243](https://github.com/julenosinger/BalancaProtocol/actions/runs/51984021243) repetiu os 72 cenários de interface e as duas interrupções no leitor final. Em uma sessão limpa com locale pt-BR, o aplicativo abriu em inglês. A alternância explícita persistiu. Os dois parâmetros temporários e a troca de rede foram testados sem sobrescrever a escolha. A largura, a ordem dos ativos e a geometria dos cards nas 72 combinações ficaram iguais às da versão 20. A captura do seletor de arquivo passou a ser registrada antes da navegação. O teste continua exigindo foco de teclado, exatamente um evento nativo de Enter e o input de manifesto correto.

| Largura em px | Entrada conectada em px | Saída conectada em px | Entrada desconectada em px | Saída desconectada em px |
| --- | --- | --- | --- | --- |
| 1440 | 105.00 | 92.19 | 76.00 | 73.00 |
| 820 | 102.00 | 92.19 | 73.00 | 73.00 |
| 390 | 108.00 | 91.52 | 73.00 | 73.00 |

Os valores se referem ao cenário em inglês, tema escuro, Mainnet. A comparação foi por condição equivalente, não entre conectado e desconectado. O foco preservou a borda externa original. O teste interrompeu 9 respostas na Mainnet e 6 na Testnet na versão final. O último saldo foi sinalizado e atualizado automaticamente depois. [Actions 51983153732](https://github.com/julenosinger/BalancaProtocol/actions/runs/51983153732) também confirmou a tradução do texto de profundidade insuficiente em [Testnet · overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview).
