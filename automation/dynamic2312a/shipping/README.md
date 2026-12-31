# PROMMX 2.3.12A · Aplicativo e serviços para revisão

Este diretório é a fonte versionada do aplicativo 2.3.12A. A entrada automation/dynamic2312a/build.sh monta o site a partir do commit inteiro, aplica as mudanças apenas à distribuição 2.3.12A e falha se a base protegida for incompatível. O código dos serviços compartilhados e os aplicativos históricos ficam intactos. Não há comando de publicação.

## Reprodução

Em um checkout limpo com histórico completo no commit de release.json, use Linux, Node 24.14.0, GNU tar e gzip. O arquivo readers/archive02.json é a projeção pública de recibos do pacote. Confira a origem no histórico do Git e os hashes por um canal de confiança antes da revisão. O hash do arquivo deve ter origem independente do arquivo em teste. As variáveis OUT e LEDGER são caminhos absolutos, OUT ainda não existe e PIN é o SHA-256 revisado da projeção.

```sh
npm ci --prefix vault --ignore-scripts --no-audit --no-fund
bash automation/dynamic2312a/shipping/release.sh "$OUT" "$LEDGER" "$PIN"
(cd "$OUT" && sha256sum -c SHA256SUMS)
sha256sum "$OUT.tar.gz"
```

O fluxo de CI separa a base congelada de 12 confirmações da continuação reconciliada de 15. A conferência das duas leituras externas e a comparação binária de duas montagens com a mesma entrada antecedem a retenção do pacote atualizado. O arquivo ZIP distribuído pelo Actions é apenas o invólucro. A referência reproduzível é o tar.gz interno. O pacote não contém chaves, provedores privados ou dados de contas privadas.

## Integração protegida

- O site contém o manipulador do Preview, sua aplicação e o transporte. O caminho público usa PUBLIC_READ e o controle de capacidade. Um erro não autoriza saída direta fora desse controle. PRICE_2312A e o executor permanecem externos. A revisão financeira exige condições válidas e uma entrega incerta não gera retransmissão.
- Os descritores de release.json, infrastructure/capacity.json e readers/manifest.json definem as ligações para revisão. Os 14 leitores incluem as oito rotas R0 e o 02 sem assinatura. A rota de arquivo pesado exige capacidade física separada e comprovada. Sem essa capacidade não se toma a reserva crítica. A prova de carga isolada não atesta cota externa disponível.
- Na Testnet, RiskWindows grava a observação de índice antes do fechamento e verifica as páginas depois dele. Uma lacuna não produz candle, preço negociado ou profundidade. A avaliação das trajetórias de estresse conserva o veto por divergência, falta de observação ou ausência de contraparte. A leitura atual pode acrescentar vetos de risco à tela de revisão. Não autoriza negociação. O serviço de estresse mede risco mesmo com zero candles, sem suprir uma prova privada assinada. VWAP depende do lado e da quantidade consumível.
- A auditoria econômica reconcilia cada ativo e cada ação em ambiente local. Sem transações bilaterais e fluxos privados reconciliados não há prova de solvência operacional.

## Baixa atividade e custo de leitura

A fonte de índice combina as observações de mark e oráculo com as leituras L1 no mesmo intervalo UTC, verificadas nas quatro funções da rede. O oráculo é um dos componentes do mark, portanto não se presume independência estatística. Ver [índices de preço da Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/robust-price-indices). A régua de estresse abaixo é um controle próprio da aplicação.

Cada intervalo conserva os extremos válidos e inclui os preços efetivamente negociados quando existem. O maior movimento entre extremos adjacentes, a maior amplitude e o salto entre negócios observados delimitam o estresse medido em pontos-base. A conta em inteiros arredonda os limites para cima e confere as 64 trajetórias de extremos das seis janelas. A mudança através de uma lacuna entra de uma vez. A métrica cobre os valores observados, sem garantir limites para movimentos intraminuto desconhecidos. A janela incompleta do índice, a divergência entre leitores, dados vencidos e a falha de transporte continuam distintos da ausência de negócios.

Abertura do livro sem arquivo isolado exige oito leituras por rede. O histórico de fills de 120 unidades só é antecipado quando o serviço dedicado comprova o isolamento. A consulta explícita de funding tem orçamento próprio por classe. A antecipação de saldos captura apenas um cabeçalho público, por até 1,5 s, consumido uma vez. O encadeamento da carteira valida novamente o hash no fim da leitura. As medições frias, com preparação e de ponta a ponta são separadas.

## Instalação isolada e retomada local

O job shipping confere o mesmo arquivo montado duas vezes e instala a distribuição em workerd com saída de rede fechada. Cada perfil permanece no seu próprio namespace SQLite. Os 14 leitores usam o mesmo controlador de capacidade em tempo real. A ativação física do arquivo histórico exige uma saída dedicada, cota independente e atestado verificável. O perfil local não comprova a contratação dessas condições.

O instalador recebe a pasta de dependências do job, a distribuição descompactada, uma pasta de saída inédita, o SHA-256 externo de SHA256SUMS e a pasta de estado dentro de LAB. O ambiente e as versões estão em .github/workflows/dynamic2312a.yml. Use caminhos absolutos. O kit exporta installation.json, recovery.json, os módulos auxiliares e as somas. A pasta de estado fica local e deve ser protegida separadamente.

```sh
node automation/dynamic2312a/shipping/isolated.cjs "$LAB" "$OUT" "$KIT" "$ASSEMBLY_PIN" "$LAB/isolated-state"
(cd "$KIT" && sha256sum -c SHA256SUMS)
node "$KIT/shipping/isolated.cjs" resume "$LAB" "$OUT" "$LAB/isolated-state" "$ASSEMBLY_PIN" "$LAST_STATE_PIN" "$NEXT"
```

Guarde stateSha256 de recovery.json em registro independente. LAST_STATE_PIN deve corresponder ao último registro confirmado. Depois de cada retomada bem-sucedida, registre o novo stateSha256 do arquivo NEXT e use outro caminho inédito na próxima retomada. Uma divergência, um bloqueio de processo ou um estado ausente interrompem o procedimento. Preserve os arquivos para reconciliação. Reinicializar a base apagaria os débitos e os bloqueios de proteção.

## Leitura da pool e cálculo bilateral

A rota pública da pool usa o mesmo orçamento que os leitores. Mesmo o recibo histórico de configuração usa prioridade pública. A consulta confere inclusão, finalização, bytecode, configurações, saldos e hash após as leituras. O perfil de Testnet mantém a pausa e a ausência de vendedores como impedimentos distintos de HTTP 503. A ausência de arquivo dedicado nunca permite ignorar os limites do provedor.

A etapa de revisão usa o bloco reconciliado do leitor 02, os dois RPCs, as seis observações fechadas, o quórum e a proteção externa original. Os dois lados usam o mesmo tamanho de negociação de 0,002 WHYPE antes da tarifa do executor. Os campos pay e receive são expressos nas unidades mínimas dos respectivos ativos de entrada e saída. As tarifas da pool e as diferenças de limites são em micro-USDC. Uma recusa preserva o motivo de cada lado e reprova a verificação bilateral. O arquivo paired.json registra cálculos indicativos. Nenhuma oferta é registrada, nenhuma assinatura é solicitada e os dados históricos do teste não servem para admissão.

## Conferência dos serviços isolados

Em release.json, cada leitor recebe apenas a entrada Meter01 a Meter14 correspondente ao seu identificador. O módulo shipping/reader-scope.mjs valida a origem e a prioridade e separa os identificadores de pedido. Todos os perfis compartilham o mesmo ReadBudget. Confira o código emitido, as entradas e os quatro namespaces SQLite antes de avaliar a retomada. O gateway de histórico começa fechado. Os requisitos para comprovar contrato, saída e autoridade independentes constam em offline/capacity.md.

Na Mainnet, a leitura da pool confere o bloco principal na PublicNode. A Kinetiq verifica bytecode e a dRPC consulta a publicação e a ancoragem. A coleta exige consenso sobre rede, altura, hash, pai, horário e tarifa base. A leitura 02 independente mantém o mesmo par de provedores, as 54 verificações e a ordem de nonce, gás e bloco final. Antes de usar dados carregados em paralelo, a revisão confirma a validade do livro, o quórum e as restrições da conta.

O campo economics atribui o desvio até o limite V5 em micro-USDC e separa o ajuste de inventário da tarifa do executor. A capacidade calculada apenas pelo livro representa um limite necessário. Os resultados de Anvil em signed-coverage.json e signed-002/signed-coverage.json distinguem a margem condicional com reposição, a perda possível sem cobertura, o custo de conversão e o débito de uma transação revertida. Nenhum deles comprova execução externa.

## Limites do pacote

offline/requirements.json fixa a topologia, os módulos esperados e os campos por consumidor. readers-vector.cjs é o verificador externo no checkout referenciado. A especificação e o vetor independentes ainda precisam dos respectivos hashes revisados. Valores nulos impedem aceitação automática. A integração instalada, a referência independente, os limites físicos e os exercícios dos serviços privados exigem comprovação separada. Não usar o pacote para emitir ofertas, alterar serviços, movimentar ativos ou atestar prontidão.