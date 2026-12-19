# Reconciliação de posição e margem · relatório de segurança

19/12/2026 · revisão operacional em branch isolada. O ensaio financeiro público depende de assinaturas e da validação dos responsáveis. O [roteiro do proprietário](https://github.com/julenosinger/contratforg/blob/dd415207ce8690f95028ee7eacbb406dd10e6373/docs/position-testnet.md) detalha implantação, capitalização, swap e hedge.

| Referência | Identidade |
|---|---|
| Base | [e181f21](https://github.com/julenosinger/BalancaProtocol/commit/e181f214456819fa5076338c6c3ee451f1dff8d4) |
| Solidity, ABI e testes | [23623ce](https://github.com/julenosinger/BalancaProtocol/commit/23623ce7edf5c54ebf2587c28bdf163dfdbbb2ba) |
| Leitor e Worker | [8ecbdc7](https://github.com/julenosinger/BalancaProtocol/commit/8ecbdc770fe7e714c1b63972bbb3fa4c768c8cb7) |
| Identidade da compilação | `efcfe2e4f5f9589e6ba399f12fb674d53fc30c8477075cea0cb5259bce07ade3` |
| Worker de preview com D1 próprio | [Saúde do índice](https://balanca-propamm-integration-preview.julenosinger.workers.dev/api/protocol/health) · versão `6f80810e-b689-46cf-b6bf-147fd62eb92c` |

## Falha reproduzida

Na base, um hedge de −50 continuava compensando uma reserva de 50 após 301 segundos. Com preços novos, o contrato permitia ampliar o estoque. A janela de validade da testemunha protegia o envio do relatório, mas a posição resultante podia continuar sendo usada indefinidamente. Uma liquidação na exchange sem proposta correspondente também não podia ser refletida pelo mandato.

Em v4 a primeira observação é obrigatória. O mesmo cenário, com preços renovados e a posição vencida, perde o crédito de 50 e a cotação é recusada. A margem isolada e relatórios de execução não renovam essa validade. Os contratos já implantados preservam o comportamento da respectiva versão. O painel reconhece esses contratos e identifica os controles disponíveis.

## Como operar no painel

1. Abra [Balança](https://balanca-propamm-integration-preview.julenosinger.workers.dev/), selecione a rede, abra **Protocol Settings** pela engrenagem do cabeçalho e importe o manifesto v4 finalizado, com AMM e mandato vinculados. Compare o endereço do mercado e da conta dedicada. Acesse **Risk → Absolute position and margin**. Com o cofre pausado ainda é possível observar, reconciliar e liquidar relatórios comprovados.
2. Use **Compare sources**. O painel mostra tamanho assinado em HYPE, margem livre em USD, conta, horário e bloco da segunda fonte. O desvio apresentado é posição observada menos posição registrada. Falha ou expiração de leitura aparece como indisponibilidade. A posição reportada continua visível para investigação.
3. Sem ordens abertas, o Guardian inicial ou a testemunha vigente revisa uma leitura de `clearinghouseState` e assina **Witness · observe position**. Essa etapa suspende a proteção antiga. O contrato vincula a amostra ao par imutável, cofre, rede, conta, sequência e papel. O hash é gasto na primeira aceitação.
4. O Reconciler, em outra carteira, revisa a própria leitura Info e uma leitura posterior de L1Read no ambiente correspondente. Use **Reconciler · confirm position**. O mandato exige a primeira evidência exata, duas identidades, dois hashes distintos, tempos crescentes, o mesmo tamanho assinado e época de papéis compatível. Se os tamanhos não coincidirem, recomece com leituras novas. A menor margem de ambas prevalece. A margem livre é o máximo entre zero e patrimônio menos margem usada, em milionésimos de USD, com truncamento conservador.
5. Confira `PositionReconciled` e **Verify & refresh**. O prazo máximo é 300 segundos a partir da primeira observação, incluindo a posição zero. Renove antes de operar e após uma liquidação, alteração externa, rotação ou lacuna de conectividade. O indicador de comparação da interface expira em 15 segundos. O histórico D1 informa a situação no bloco de coleta e a validade daquele registro. O agendamento de cinco minutos não substitui a leitura direta.

## Tratamento de incidentes

| Evento | Conduta e proteção |
|---|---|
| Liquidação parcial, total ou execução externa | Pausar se houver risco. Sem proposta, registrar o tamanho absoluto real com as duas evidências. Não gerar um fill pela diferença. Custos, funding e volume proposto permanecem separados. |
| Margem insuficiente ou posição fora do teto | Registrar a realidade mesmo em violação. Reduções graduais exigem queda do residual sem ultrapassar zero, redução de tamanho se houver déficit ou excesso, limites diário e por ordem, e operador vigente. Sem inversão de posição numa única ordem. |
| Divergência com proposta ativa | O Guardian ou um observador pode usar **Review suspension of hedge credit**. A proposta continua pendente. Com o cofre pausado, reconciliar somente os negócios da ordem terminal comprovada, inclusive parciais. O relatório pausado invalida a proteção. Só depois refazer a leitura absoluta. |
| Ordem ausente, envio incerto, desconexão | Usar **Recover interrupted hedge**. Não reenviar por timeout. Uma consulta vazia não prova rejeição. Sem evidência terminal ou reversão canônica correspondente, a pendência pode permanecer aberta e exigir investigação operacional. |
| Preço fora do limite ou liquidez ausente | Aguardar condições válidas para enviar uma nova ordem. O teto entre marca e oráculo continua em 1%. A reconciliação absoluta usa posição e margem e dispensa livro ou cotação negociável. |

O encaminhamento real usa confirmação da carteira designada. A confirmação do CoreWriter na EVM não comprova execução. O painel exige a ordem terminal, os identificadores dos negócios, o lado e os volumes compatíveis. O contrato confia nos dois atestadores para os relatórios de negócio. Uma operação administrativa de suspensão preserva a custódia e as ordens pendentes.

## Fontes e limites de confiança

- Na HyperEVM 998 e 999, o contrato compara a reconciliação com as precompiles oficiais de ativo, posição e margem. O leitor verifica HYPE, dois decimais do lote, índices 135 e 159 respectivamente, rede e bloco canônico. O tamanho é convertido para WHYPE de 18 decimais. O contrato exige a base WHYPE canônica. Falha de leitura ou mudança da especificação requer investigação. Referências [L1Read.sol](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) e [Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals).
- Na Elysium 99801 e 99901, a segunda leitura provém da HyperEVM do mesmo ambiente. Esses dados não constituem uma prova nativa da Elysium. Os contratos exigem dupla atestação e evidências distintas, mas não provam sozinhos a origem de um hash arbitrário. O conluio dos dois responsáveis ou fontes incorretas continua sendo risco. O [guia de dados da Kinetiq](https://elysium.kinetiq.xyz/docs/hypercore-market-data) encaminhou a uma rota de introdução geral. A consulta Markdown do atalho retornou HTTP 404. O [guia de negociação](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium) e os [endereços publicados](https://elysium.kinetiq.xyz/docs/contract-addresses) não forneceram o conjunto verificável de contrato, versão e ABI de EL1Read ou ElysiumCoreWriter. O envio nativo Elysium permanece pendente. Não reutilizar endereços da HyperEVM nessa rede.
- As duas leituras consultam vias diferentes do mesmo sistema econômico. Não há duas bolsas independentes. Jamais atribuir a mesma conta a dois mercados. Não há garantia atômica entre cadeias, nem bloqueio da conta Hyperliquid pelo mandato. Um evento após a observação pode mudar o risco dentro da janela. Operadores devem suspender o crédito em caso de divergência. Um alerta no navegador não transmite uma transação automática.
- Em 19/12/2026 às 14h30 de Brasília, uma leitura pública sem conta do proprietário observou, na HyperEVM Testnet, bloco 72687452, oráculo 111,9965 e marca 65,1908. O desvio de 41,79% excedia 1%. É uma amostra de Testnet. Reconsultar antes de capitalizar. O ensaio de preço não confirma preenchimento, liquidez futura nem disponibilidade de fundos do proprietário.
- A análise Slither do mandato após a ordenação de estado, eventos e callback retornou 13 avisos baixos de timestamp e uma chamada de baixo nível informativa, sem alertas altos ou médios. A validade depende do relógio da cadeia. As chamadas estáticas têm destinos fixos. Para AMM e dependências permaneceram 46 avisos. O alto é a operação XOR intencional em Math.mulDiv do OpenZeppelin. Entre os 14 médios há nove divisões em biblioteca, dois truncamentos em cotação e três igualdades para janela de volume e transferências exatas. [Revisão anterior](READINESS.md). Riscos de arredondamento e confiança operacional justificam revisão independente antes de capital real.

## Reprodução

Com Node 24 e Anvil, execute `npm ci --prefix vault --ignore-scripts` na raiz. Use um checkout limpo da base em `../BalancaBaseline` com as dependências do mesmo lock. Os nós a seguir são locais e descartáveis. Inicie cada um em terminal próprio no endereço de loopback, sem dados do proprietário.

```sh
anvil --host 127.0.0.1 --port 18673 --chain-id 31337 --silent
anvil --host 127.0.0.1 --port 18674 --chain-id 998 --silent
anvil --host 127.0.0.1 --port 18675 --chain-id 999 --silent
anvil --host 127.0.0.1 --port 18914 --chain-id 99801 --silent
```

```sh
node vault/position-check.cjs --baseline ../BalancaBaseline
node vault/position-check.cjs
node vault/ready.cjs
node vault/native-check.cjs
node vault/local.cjs
node vault/verify.cjs
node worker/local-check.cjs
node --test *.test.cjs
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-position-preview.mjs
python live.browser.py
```

O ensaio nativo local usa respostas ABI controladas no Anvil e verifica inclusive argumentos e destinos. As consultas públicas de leitura foram registradas à parte. O roteiro em ContractForge reproduz a criação, duas assinaturas locais, falha de uma evidência conflitante, recuperação, liquidação, suspensão e conferência do histórico. Nenhuma operação pública foi assinada pelo ensaio.
