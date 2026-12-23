# Balança V5 · Recuperação da implantação e gas dinâmico 2.3.3A

Em 23 de dezembro de 2026 o [assistente Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet) recuperou três etapas finalizadas e habilitou **Confirm in wallet** em `setLimits`, nonce 3. A verificação pública parou antes da solicitação à carteira. Na [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet), o resultado foi 8/8 finalizadas, V5 pausada, reservas contabilizadas zeradas e Operator revogado. Nenhuma transação pública foi assinada, transmitida ou repetida nesta correção.

[Dados, hashes, parâmetros e medições](automation/evidence/phase233a.json) · [Implementação](https://github.com/julenosinger/BalancaProtocol/commit/eab3416b6de20f05f4187f1c24c14a167931194b) · [Comparação com a versão anterior](https://github.com/julenosinger/BalancaProtocol/compare/6ca59d56605f88326e40a9c236affb3088186fd4...eab3416b6de20f05f4187f1c24c14a167931194b)

## Como retomar na Mainnet

1. Abra o assistente na rede 99901 com a Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822`. Preserve o histórico do navegador. Importe o mesmo `roles.json`, digite `0.6` em **Maximum gas price (gwei)** e use **Load & check plan**.
2. Confira o plano `0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68`, os três hashes abaixo e **Step 4 of 8**. A recuperação automática só completa o prefixo conhecido do plano exato. Diante de um envio incerto, de histórico incompatível ou de nonce ocupado, investigue pelo hash. Não limpe o histórico nem repita a operação.
3. Mantenha **Automatic** ou escolha o modelo de tarifa em **Gas settings for this step**. É possível reduzir os limites da etapa e restaurá-los até o aprovado. Uma mudança de política invalida a revisão. Um teto superior ao original exige outra autorização financeira explícita. O reconhecimento histórico não concede essa autorização.
4. Use **Check & simulate**. Verifique `setLimits`, nonce 3, valor 0 HYPE, destino AtomicAMM `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` e hash da calldata `0x8b43f545f32186c610e6a878ce7a2695edb75ce9315df6b3e13189313d53136f`. Os argumentos em unidades inteiras estão no JSON. A revisão administrativa dura 180 segundos. Recarregar cancela a revisão e preserva os hashes.
5. A decisão de prosseguir cabe ao proprietário. **Confirm in wallet** repete as verificações antes de pedir a confirmação manual. Confira a solicitação atualizada, inclusive o limite de gas, preço máximo e prioridade. Rejeite qualquer aumento introduzido pela extensão. O navegador não controla o conteúdo final acima do qual uma carteira externa aceita assinar. Se a resposta se perder, confira o nonce e recupere o hash efetivamente publicado. Aguarde finalidade antes da próxima etapa.

## Execução e conformidade

O RPC público e a API do explorer retornaram as mesmas transações e custos. Os três envelopes assinados do tipo 2 foram reconstruídos e conferidos contra os hashes e a Treasury. O bloco finalizado 30.256.730 também foi conferido por Alchemy. Esses caminhos podem compartilhar infraestrutura. Os hashes dos blocos de inclusão, chamadas e códigos implantados estão no arquivo de evidências.

| Etapa | Bloco | Gas assinado / consumido | Teto assinado / preço pago em gwei | Custo em HYPE |
|---|---:|---:|---:|---:|
| [1 · AtomicAMM e AtomicProofs](https://elysium.kinetiq.xyz/tx/0x46c8a9749f7f297ceb31e31726ddd6e6ab3edb1f8430fb6e5834d87e6df75cc7) | 30.173.250 | 12.394.979 / 8.197.095 | 0,7150 / 0,5001 | 0,0040993672095 |
| [2 · AtomicMandate](https://elysium.kinetiq.xyz/tx/0xddfd85edf821f4a6fc33ee6afb93ed3d38ca0abc635cdc6db472ee61aa83d17c) | 30.188.071 | 5.759.577 / 3.808.324 | 0,7153 / 0,5 | 0,001904162 |
| [3 · setGuardians](https://elysium.kinetiq.xyz/tx/0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55) | 30.199.684 | 161.790 / 106.853 | 0,7151 / 0,50001 | 0,00005342756853 |

Os três tetos assinados excederam 0,6 gwei e os dois primeiros limites de gas excederam 10.200.000 e 5.000.000. Os preços pagos ficaram abaixo do autorizado. O proprietário reconheceu apenas os desvios históricos. Cada registro continua classificado como desvio. A anotação depende do plano, rede, Treasury, hash e valores exatos. O total efetivo foi **0,00605695677803 HYPE** de **0,00984 HYPE**. Restaram **0,00378304322197 HYPE** de orçamento. O valor não mede o saldo da carteira.

## Causa e correção

A comparação anterior em `treasury23.cjs` exigia objetos de tarifa serializados idênticos. Em um caminho que omitia o teto e a gorjeta EIP-1559 de `eth_getTransactionByHash`, `gasPrice` podia ser tratado como o teto assinado. No preview anterior, omitir esses dois campos no adaptador da carteira reproduziu `GAS_EVIDENCE_CONFLICT` em 8,662 s. Com campos completos, o mesmo código passou em 16,150 s. A resposta original da Rabby e a solicitação local das três assinaturas não estão disponíveis. Não é possível atribuir à extensão uma alteração específica.

O assistente atual separa execução, inclusão canônica, finalidade e conformidade. Compara inteiros em wei, reconhece `gas` e `gasLimit`, distingue preço legado, limite EIP-1559, prioridade e preço pago. A recomposição de campos ausentes exige prova pelo hash do envelope assinado. Preço efetivo incompleto exige recibo e cálculo verificável. Divergência financeira real ou prova insuficiente bloqueia a próxima assinatura. As novas solicitações ficam no diário para comparação com a transação final.

Nos dois ambientes, o assistente consulta `eth_estimateGas` e `eth_gasPrice` nos dois caminhos, verifica o bloco de referência e atualiza a simulação durante a revisão visível a cada 45 s e antes da carteira. O maior consumo estimado recebe os 15% de folga anteriores, arredondados para cima, mais a maior variação entre os provedores ou desde a última amostra. Assim, cobre uma repetição da oscilação observada dentro do teto de gas e do orçamento. Para EIP-1559, o teto autorizado limita a tarifa e a prioridade vem do prêmio sugerido sobre a base. No modo legado segue apenas `gasPrice`.

O gasto finalizado mais o custo máximo solicitado precisa caber no orçamento. Verifica-se também o saldo para esse custo máximo. Não há nova revisão por uma oscilação ordinária dentro dos limites e do prazo. A alteração do modelo, dos limites ou da operação exige revisão. O preço e o consumo estimados podem mudar.

O intervalo observado entre os horários de `latest` e `finalized` variou de 388 a 1.317 s com o mesmo bloco finalizado. Essa medida não determina a latência individual de cada transação. As três inclusões já estavam cobertas. O cache de recibos verificados dura até 120 s e exige nova confirmação dos blocos canônicos e da finalidade. Enquanto o provedor estiver atrasado, uma consulta de altura evita repetir downloads. O assistente revalida os dois caminhos antes de avançar. A exigência de bloco recente de 15 s continua aplicada à simulação, com nonce confirmado e pendente, identidade, código, permissões, saldos e `eth_call` atualizados.

## Verificações no preview publicado

| Caso Mainnet | Bloco de simulação | Preço estimado em gwei | Revisão | Botão |
|---|---:|---:|---:|---|
| Perfil limpo, recuperação e recarga | 30.265.268 | 0,5001 | 24,638 s | Habilitado |
| Diário existente e dois campos EIP-1559 omitidos | 30.265.505 | 0,50025 | 20,554 s | Habilitado |
| Carteira sem suporte aos nomes safe e finalized | 30.266.066 | 0,50005 | 15,493 s | Habilitado |

As três simulações estimaram 51.943 gas e propuseram 59.735, com custo máximo de 0,000035841 HYPE na solicitação observada. O teto original da etapa é 200.000 gas, até 0,00012 HYPE. Na última amostra o custo estimado foi 0,00002597409715 HYPE. Os botões foram observados antes de qualquer assinatura. Os tempos incluem as leituras de histórico e não representam o tempo de inclusão.

O Chromium abriu o preview real com um provedor EIP-1193 de leitura, endereço público da Treasury e sem chaves. Os dois caminhos desse ensaio usaram o RPC público. A conferência pelo explorer e pela Alchemy foi separada. Os perfis de compatibilidade das carteiras foram exercitados localmente. A confirmação pessoal na extensão continua pendente. O cenário pode ser reproduzido antes de executar a etapa 4 com `MAINNET_ROLES` apontando para o arquivo original fora do Git, usando `node automation/test/mainnet233a.cjs /tmp/check-mainnet --reload`. Para as variantes, substitua `--reload` por `--journal --sparse` ou `--journal --numbered-only`. Não publique o arquivo de identidades nem o diário do navegador.

## Regressões e publicação

- Node passou de 786 para 811 testes aprovados, sendo 254 do aplicativo e 557 da automação. Os 25 novos testes estão em `automation/test/fees233a.test.cjs`.
- Foundry passou em 50 testes, 1.024 execuções de fuzzing e 2.048 chamadas de invariantes sem reversões.
- Dez suítes de navegador e 60 verificações adicionais de UX passaram. Nas 128 comparações históricas do aplicativo V4 com dados controlados, não houve diferenças. Essa comparação não cobre o novo controle de gas do assistente. As seis abas foram abertas no preview das duas redes.
- No Anvil, as cerimônias completas nas duas redes passaram nos modos legado e EIP-1559. Os testes cobriram recusa, variação de tarifas, recuperação, resposta perdida, indisponibilidade e limitação RPC. Os swaps V4 e V5 de regressão foram locais.
- Publicação de 100% do Worker `balanca-automation-preview` na versão `c983611d-9fdb-42ff-83a9-959add965c84`. O SHA-256 do código ativo correspondeu ao build local e os oito recursos conferidos foram idênticos. Os demais Workers, contratos, reservas, Secrets, D1, Durable Objects, produção e main foram preservados.

## Recuperação da versão

Se houver regressão, pare novas confirmações. No Cloudflare, abra o Worker de preview, **Deployments**, selecione a versão anterior `a2f584db-90fc-4274-9546-2c39997eab22` e use **Rollback** somente nesse Worker. Ela pode voltar a apresentar o erro antigo. Preserve o diário e confira os hashes dos envios pendentes, sem reenviar. A reversão do aplicativo não desfaz operações finalizadas. Não recrie contratos nem apague dados para corrigir uma divergência de tarifa.
