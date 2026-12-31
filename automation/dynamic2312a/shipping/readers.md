# Leituras da PROMMX 2.3.12A

Os arquivos de `readers/` formam uma montagem de revisão. Nenhum módulo aceita uma URL, conta, carteira, chave, ordem ou preço enviado pelo cliente. A rota HTTP padrão devolve 404. O chamador interno recebe um resultado sem assinatura. Nenhum resultado autoriza execução, publicação ou movimentação de fundos.

O serviço `router.mjs#ReaderSet2312A` recebe os 14 bindings definidos em `manifest.json`. Cada leitor recebe apenas `RPC_CAPACITY`, que aponta para o mesmo serviço `infrastructure/capacity.mjs`. A quota de arquivo dedicado não é um fallback para esses leitores.

| ID | Rede | Entrada no roteador | Dados verificados |
|---|---|---|---|
| 01 e 04 | Mainnet e Testnet | market(rede) | Livro, contexto, L1, conta, ordens e histórico de execuções |
| 02 | Mainnet | reviewCost() | Dois provedores, bloco comum, código, saldos, nonce e custo por direção |
| 03 e 06 | Mainnet e Testnet | state(rede) | Estado V5, checkpoint, pausa e parâmetros de risco |
| 05 | Mainnet | read(5) | Leitura de mercado com histórico e verificação de spread |
| 07 e 08 | Mainnet e Testnet | read(id) | Reporter |
| 09 e 10 | Mainnet e Testnet | read(id) | Witness |
| 11 e 12 | Mainnet e Testnet | read(id) | Reconciler |
| 13 e 14 | Mainnet e Testnet | read(id) | Verifier |

`rede` vale `mainnet` ou `testnet`. `id` é inteiro de 1 a 14. `cohort(rede)` exige a coleta original completa e a ordenação entre testemunha e reconciliador. O leitor 02 reutiliza os cálculos imutáveis de custo sem construir o executor financeiro. A saúde dos signatários permanece sem teste.

## Testnet com poucos negócios

`risk.mjs#Risk2312A.observe()` chama o roteador por `READER_SET`. A instância SQLite `RISK_WINDOWS` conserva as janelas e as pausas de transporte. A captura às 50 s de cada minuto usa `index()` e quatro papéis independentes. Às 02 s do minuto seguinte, `pages()` consulta apenas barras fechadas. Cada ciclo completo consome 32 leituras de índice e 4 páginas. Seis ciclos totalizam 216 leituras com confirmação de liberação.

A janela de índice não depende de candles. A verificação de risco confronta as faixas de preços observadas e os negócios disponíveis, preserva cada lacuna e não imputa volume, fechamento, retorno ou profundidade. O piso de estresse serve à análise de risco. Divergência, ausência de um lado do livro e dados incompletos permanecem vetos. Um erro de transporte não equivale à confirmação de liquidez ausente.

## Verificação independente offline

A partir do commit de revisão com as dependências do `vault` instaladas, a entrada única de conferência é

```sh
node automation/dynamic2312a/shipping/readers-vector.cjs \
  "$PRIVATE_ROOT" "$RELEASE/readers" "$SPEC_SHA256" "$REFERENCE_SHA256"
```

Os diretórios são absolutos. O primeiro contém `expected-modules.json`, `topology.json`, `exec-spec.json` e `reference-2312a.json`. Os dois SHA-256 identificam os arquivos de especificação e referência previamente obtidos de forma independente. A conferência não escreve arquivos, não aceita respostas geradas pelo alvo como aprovação e não configura as duas aprovações pendentes do exercício privado.

A conferência valida os perfis fixos, os pedidos, a ordem das respostas, os horários e os compromissos da referência. Também refaz os 122 campos com os dados RPC, incluindo preços e margem pelos precompilados L1, estado V5 e custos em inteiros pelos dois lados. Aceita os históricos já conferidos de 12 ou 15 confirmações. Um histórico diferente exige nova reconciliação de proveniência. O cenário privado C5 continua exigindo a reserva de 520 unidades e a segunda recusa. O histórico público limitado de 120 unidades não o substitui.

A revisão das capturas, o exercício dos módulos privados intactos, as barreiras de concorrência, a recuperação e as metas operacionais ficam fora do alcance desse comando. Mesmo uma conferência positiva retorna zero handlers privados executados e zero certificações.
