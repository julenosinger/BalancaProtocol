# Balança Protocol — 2.3.5

Em 24 de dezembro de 2026, o Preview 44 atende as duas redes. A Mainnet produziu duas assinaturas para uma revisão de posição e quatro para uma cotação pública. O usuário autorizou apenas a consulta da cotação e parou a reconciliação na revisão. A validação financeira completa continua pendente.

[Dados verificáveis](automation/evidence/phase235.json) · [Liquidity](automation/evidence/phase235/mainnet-liquidity.webp) · [Trading](automation/evidence/phase235/mainnet-trading.webp) · [Alterações funcionais](https://github.com/julenosinger/BalancaProtocol/compare/04b2d964d158c839f432bb4648e2ede8fbfdc20c...7300dd82d62e04ea10f93e6c11efe2ad5766eff7)

## O que foi observado

| Operação | Resultado | Onde verificar |
|---|---|---|
| Abertura | Unpaused, bloco 30766931, 23448974500000 wei | [Recibo finalizado](https://elysium.kinetiq.xyz/tx/0xbdc0968504741141f6cdb2bd43630a68d2255a34eccd4fd3d5bba73b890324ab) |
| 0,01 WHYPE | Capital, bloco 30775715, 59405252600000 wei | [Recibo finalizado](https://elysium.kinetiq.xyz/tx/0xb6a76c3d244ee3e7acaefa84123bc3f86b54440fa643677116b59818985e07d1) |
| 0,70 USDC | Capital, bloco 30780011, 59592084650000 wei | [Recibo finalizado](https://elysium.kinetiq.xyz/tx/0xb898d0b0a4dea8c70ab10894ec6d298d866a9f7d665311c1083431deac58d7d2) |

O Kinetiq e o PublicNode concordaram sobre os recibos, hashes dos blocos, remetente, destino, índices, parâmetros, logs e custos. Ambos apontaram o bloco finalizado 30.781.508 acima das três inclusões. Os custos acima pertencem às transações anteriores do proprietário. Nenhum envio foi feito nesta entrega.

| Rede | Estado conferido | Acesso |
|---|---|---|
| 99901 V5 | Mercado aberto. Revisão 8, sequência 1, Operator zerado. Saldos reais, reservas e valores disponíveis de 0,01 WHYPE e 0,70 USDC, sem comprometimento. Leitura no bloco 30.804.709 e conferência da interface em 30.804.991. | [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) · [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading) |
| 99801 V5 | Pausado e sem reservas no bloco 38.074.033. As chamadas de negociação protegidas reverteram por pausa. Serviço de quórum operacional fora do escopo de publicação da Testnet. | [Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) · [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/liquidity) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/trading) |
| 99801 V4 | O ledger de 38.078.260 preserva 0,004 WHYPE e 5 USDC. Segue em separado. | [Mercado V4](https://balanca-automation-preview.julenosinger.workers.dev/?v5=0#testnet/liquidity) |

Na Mainnet, AtomicAMM `0xC80648b76312C2F0D8867811e0a4488F6CA001F6`, AtomicMandate `0xaD83788CcAE7A419D91CF4D3b76073641f0E571E`, AtomicProofs `0x80f295C45c05010b5AB7756827F47CFFd01e8743`. As versões dos contratos, bytecodes esperados e endereços por rede estão em `snapshots` no JSON. O monitor verificou ArbSys da Elysium e utilizou Hyperliquid Info e L1Read da HyperEVM externa para posição e margem. Não foi demonstrada execução nativa de ordens via ElysiumCoreWriter.

## Por que a reconciliação falhou

1. Para a geração 2, o registro de tentativa mostra uma autorização no prazo, duas leituras e a montagem do desafio. Nenhuma reserva de assinatura foi registrada para o desafio. A versão anterior descartava o diagnóstico interno, impedindo identificar retrospectivamente qual resposta chegou primeiro.
2. O teste instrumentado no ambiente real reproduziu HTTP 409, Witness, etapa `anchor`, `L1_PRICE_CHANGED`. A política comparava os preços lidos novamente com os valores exatos da leitura anterior, inclusive na reconciliação apenas de posição. O serviço RPC da HyperEVM fornecia um contexto diferente do solicitado.
3. No checkpoint canônico `0x343eb01` da rede 999, o par original mark/oracle em unidades brutas era 685150/685760. Três leituras posteriores do mesmo número retornaram 683410/683447, 683410/683344 e 683240/683292. Uma chamada agrupada que devolve também o contexto de execução retornou alturas `0x343f0ca` e `0x343f0d1` para o número pedido. O histórico não permitia reconstruir aquele preço no provedor. Essa é a causa reproduzida. Não há indício de que faltasse HYPE para assinar EIP-712.
4. A leitura agora verifica o bytecode do Multicall3, a rede, o hash do último bloco fechado e o horário no mesmo conjunto de chamadas das precompiles. Cada serviço registra sua própria evidência. A reconciliação exige mesma conta, ativo, posição e margem revalidados por fonte, além dos blocos ordenados. Swaps continuam exigindo preços, livro, profundidade e limites. No mesmo bloco os preços devem coincidir exatamente. Uma leitura posterior pode vetar os preços originais e jamais substituí-los. Permanece o limite de 1%.
5. Os retornos de erro expõem apenas código, papel e etapa permitidos. A D1 guarda a rodada sem assinaturas. Falha parcial permite retomar o mesmo conteúdo. Um novo conjunto de evidências para o mesmo nonce só pode entrar quando os relógios local e da blockchain passarem do prazo anterior.

A revisão real de posição abriu com a geração 3 no Preview 43. O D1 registrou Witness e Reconciler. A interface só apresenta a revisão após recuperar os dois endereços, conferir domínio, conta, nonce, sequência, âncora, simulação e gas. O proprietário confirmou que abriu e parou. A sequência permaneceu em 1 no bloco 30.799.999. Uma reserva de assinatura isolada não bastaria para provar o resultado.

## Cotação pública comprovada

A Treasury assinou uma política de mercado com tamanho máximo de 0,0005 WHYPE, sequência 2 e duração de 600 segundos. Um endereço independente, sem fundos nativos e sem aprovação de USDC, solicitou uma compra pelo endpoint público. A chamada levou 11,187 segundos até validar as quatro assinaturas. O bloco 30.802.400 foi reconferido pelo hash. A ordem permitia entrada máxima de **0,034735 USDC** e saída mínima de **0,0005 WHYPE**. Era uma cotação histórica. Restavam 5,453 segundos de validade da evidência no instante da verificação.

| Serviço | Endereço recuperado do EIP-712 | Digest verificado e comparado com o registro D1 |
|---|---|---|
| witness | `0xB3aBA356DeB5a73f922D30acCe4935a7667A0cb4` | `0xd8a3f2e2ff8f900cf1cd01c01c9d3f0bf8d95d9dad7f975551c32cfbfc1d6842` |
| reconciler | `0x4527c601cf8972dD984021962596c7C181Cf4657` | `0x67caafd25988236732717641e40b64a72704e9efaf4194c1996dfc051efe4bbb` |
| reporter | `0x78B494BB088aEAF70CD1E6D29991E204C17f70a5` | `0x1a66e15e441da97e04f3b93e7157dc82e2aa274a77b897c0835f41023e02469e` |
| verifier | `0x3d0b424aa6F0F0770Bc3549984E6900B5C3c625e` | `0xdafe50b88c021014493bfa339a7b3b6cf26e355f41b084af19ffd5dcc1412aa6` |

A simulação do calldata real de `swapAtomic` pela carteira sem aprovação reverteu no controle de allowance. O contrato chegou à transferência depois de validar as provas. Nenhum token foi aprovado. Nenhum swap foi incluído e nenhum recibo de swap existe para essa consulta. Os valores completos das assinaturas não foram armazenados no relatório. O contrato exige `msg.sender == o.trader` e usa os termos assinados daquela ordem. A geração de provas não permite enviar uma transação pela carteira do usuário.

A venda de 0,0005 WHYPE aumentaria o inventário de 0,01 para 0,0105 WHYPE. A consulta sem assinatura foi recusada por `INSUFFICIENT_MARGIN`. A margem livre medida na conta dedicada era zero e o mínimo era 10 USDC. A compra diminuiria o inventário para 0,0095 WHYPE. A revogação do Operator não impediu a cotação de compra. O saldo da reserva USDC do AMM não é margem na Hyperliquid.

## Revisão e acesso

- O visitante pode ler as seis abas sem carteira. Para cotação executável o sistema vincula a ordem à carteira do próprio trader. A Treasury não precisa ficar conectada nem autorizar cada endereço.
- A política EIP-712 `Balanca.PublicTrading` limita plano, rede, AMM, verificador, mandato, checkpoint, epoch, número de série, tempo, tamanho máximo e intervalo de sequência. A duração máxima é um dia. O produto do tamanho pelo número de sequências deve respeitar o limite diário. O contrato continua impondo seus limites no instante da execução. A autorização temporária não é uma lista de controle de acesso imutável no AMM. Os signatários impõem a política fora da cadeia e o contrato valida as quatro provas.
- No Preview 44, a revisão de swap dura 60 segundos. Aprovação, wrap, unwrap, capital, administração e posição duram 180 segundos. A janela visual começa com o modal pronto. O prazo da evidência continua em 15 segundos. A ordem tem seu próprio prazo, limitado pela autorização. O sistema aguarda o vencimento da reserva anterior quando necessário e tenta novamente apenas a requisição de evidências em erros transitórios conhecidos, até duas vezes. Nenhum retry engloba transmissão ou pedido à carteira.
- Ao confirmar, o app consulta o estado, as permissões, o saldo, a simulação, a revisão, as taxas e o nonce. Com mudanças materiais, exibe as diferenças e exige outra revisão. Verifica a política e a validade antes da carteira. O tempo no aplicativo não garante a inclusão durante uma demora na extensão. Uma resposta incerta deve ser recuperada em Activity, sem reenvio automático.
- O V5 existente mantém depósitos e saques de reservas exclusivos da Treasury. O contrato experimental isolado `automation/participation235` tem cotas individuais, duas entradas mínimas positivas, resgate proporcional, arredondamento conservador e validação dos saldos efetivos. O contrato não foi publicado, não integra a pool nem obtém direitos sobre as reservas. Depende de auditoria e autorização próprias.

## Operação controlada

A consulta das 20:46:27 UTC no bloco 30805970 confirmou a expiração da política número 1. Os quatro signatários permaneceram conectados e correspondentes. O mercado continuava aberto e o envio automático continuava desligado.

1. Se o proprietário decidir abrir outra janela, conferir o [estado do quórum](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/quorum/check?network=mainnet) e a conta Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822` na rede 99901. Em Liquidity, abrir **V5 · Proof authorization** e escolher **Public swaps · both directions**. Revisar o tamanho, o número de sequências e a duração que deseja conceder. A janela já testada usou 0.0005, 1 e 600. O código recalcula a próxima sequência. Qualquer carteira pode utilizar a política enquanto ela estiver válida. Usar **Review authorization** e, apenas se concordar, **Sign public policy in wallet**. Não exige gas para a autorização off-chain.
2. Em outra carteira comum, selecionar Mainnet e Trading. Para uma compra, selecionar USDC → WHYPE. Se houver uma nova janela com os mesmos limites, revisar uma quantidade de até 0.0005 WHYPE. Usar apenas o preço atualizado e a aprovação exata para o AMM verificado. O atraso da carteira pode exigir nova cotação. A ordem ainda exige a confirmação do trader e saldo de HYPE para o gas. Essa execução financeira não fazia parte da autorização recebida.
3. Guardar o hash de eventual transação e acompanhar Activity. Conferir sucesso do recibo, hash canônico, eventos AtomicTrade e Swap, sequência, nonce, reservas e finalidade. Uma cotação, a simulação e o hash de envio não comprovam liquidação. Uma reconciliação separada também consome sequência e deve ser planejada fora de uma janela de sequência única.
4. Para interromper, a Treasury pode usar **Review public policy revocation** e assinar a revogação. A revogação impede novas provas e não invalida retroativamente as já emitidas. Uma pausa contratual exige revisão e assinatura separadas da autoridade competente. Um envio pendente ainda pode ser incluído.

## Hedge e segurança

O agendamento registrou quatro avaliações sucessivas em intervalos de cinco minutos. A proposta de -0,01 HYPE é um cálculo de proteção. O hedge observado era zero. O serviço de recuperação consulta o status da IOC por identificador próprio e confere os fills em relação à conta, ativo, ordem, lado, preço, horário e tamanho. A posição precisa ser confirmada pelas duas fontes. Uma ordem pendente ou parcial não equivale ao volume solicitado.

O Operator continua revogado. Não foram instaladas chaves nem habilitadas ordens. Antes de uma operação real, é preciso ter margem suficiente, reconciliação atual, serviço de execução específico da conta autorizada, finalização independente e autorização revisada de limite, vencimento, gas, preço e frequência. A preparação local de `configure` e da revogação é separada. O executor de ordens ao vivo e a finalidade do Operator não foram publicados. Na Testnet, o limite diário de hedge de 0,002 HYPE é menor que o lote observado de 0,01 HYPE. A preparação recusa esse lote sem interferir na Mainnet.

Os serviços compartilham administração Cloudflare e D1. Quatro chaves distintas oferecem separação de papéis, com risco operacional comum. A verificação criptográfica não garante a veracidade de uma fonte externa nem substitui auditoria de segurança.

## Publicação e rollback

Todos os seis artefatos ativos foram comparados byte a byte por SHA-256 com o build local. Todos tinham 100% do tráfego na versão conferida, com os mesmos bindings. Os cinco serviços privados permaneceram sem subdomínio workers.dev e sem alias de versão. O Preview não recebe chaves. Só invoca funções restritas dos serviços privados. O operador financeiro não é um dos cinco serviços. Não houve criação de Worker, cópia de credencial ou troca de D1. A migração aditiva `automation/v5/public235.sql` criou a política de mercado e o limitador de sondagens.

| Worker | Versão | UUID publicado | UUID anterior à fase |
|---|---:|---|---|
| balanca-witness-mainnet | 14 | `501e0acc-187b-4a10-b9d7-1471bf2d8162` | `67179abd-c57f-4e2e-bf6f-567bcc57e070` |
| balanca-reconciler-mainnet | 14 | `21cc19d4-b0bb-4a4d-94c3-bc7ea8eb5fd4` | `051b6dde-40ae-40a1-a77a-2af800b56d64` |
| balanca-reporter-mainnet | 14 | `6a5cc95a-1fb0-4140-a36c-db0d1d45a85a` | `bde4d1ac-25c8-4b6d-ad0b-15fdbb16fb4d` |
| balanca-verifier-mainnet | 14 | `723b41ac-4f74-4f0a-b977-e78da03921eb` | `65d92da6-28cc-4e5a-ab9c-a0bd5bcf9321` |
| balanca-automation-mainnet | 12 | `5caebcad-a5e6-4486-b8c8-5d1dd2c3f3a7` | `6d5ba9dc-eef1-4f16-b23a-9521949d02a6` |
| balanca-automation-preview | 44 | `2709dbb5-39c4-49ea-9ba7-519c5e5b7769` | `6c1678d1-deb1-48a9-8da4-450aab797f45` |

SHA-256 do Preview 44 — `9c52120a3681bd97f19ff27c31ce2868fb59f482ada935a1dcad7bb86ea11818`. O Preview 43 foi usado na validação interativa da política e da posição. O 44 mantém os mesmos serviços de provas e acrescenta o tratamento de transição entre duas janelas de assinatura. O teste público das seis telas foi repetido no 44. As imagens WebP são capturas do aplicativo publicado sem carteira. As comparações automatizadas de pixels foram feitas separadamente, com as entradas de regressão congeladas.

Para desfazer somente a mudança de renovação, selecionar o Preview 43 `2a1db457-8a6b-48d8-9855-31ff3cfda073` em Workers & Pages → balanca-automation-preview → Deployments → Roll back. Para reverter a fase completa, primeiro interromper novas provas e revogar as políticas vigentes. Respeitar os prazos de inclusão das assinaturas já liberadas. Verificar se há envios pendentes antes de qualquer nova ação. Restaurar o Preview, o coordenador e os signatários para os UUIDs anteriores da tabela, sem mudar os bindings. Manter as tabelas D1, os identificadores de sequência, checkpoints e registros de recuperação. Conferir a versão ativa, os hashes, os vínculos, o estado das autorizações e os saldos. O rollback não reverte transações finalizadas. A versão 39 pode reproduzir a falha original.

## Regressão e reprodução

| Verificação | Base 2.3.4A | 2.3.5 |
|---|---:|---:|
| Node | 939 | 983, dos quais 254 do aplicativo e 729 da automação |
| Foundry | 50 | 50 existentes e 5 do vault separado |
| Fuzz | 1.024 | 1.024 e 256 do vault separado |
| Invariantes | 2.048 | 2.048, zero reversões |
| Suítes anteriores em navegador | 10 | 10, mais o teste de relógio |
| Comparações de pixels | 128 | 128, zero diferenças |
| Casos de UX | 60 | 60 |

As verificações incluem os dois ambientes em Anvil, as duas direções de swap e a reconciliação atômica, reorganização sem reenvio, renovação de evidências, expiração e revogação de políticas, recuperação de respostas e de fills, resistência a troca de carteira e preservação de montantes. O relógio foi testado em 390, 768 e 1440 px até 35 segundos, um segundo antes da expiração e depois da expiração. Os testes de compatibilidade com as carteiras usam provedores controlados. O teste de posição do proprietário complementa essa cobertura. Não houve certificação de todas as versões das extensões reais.

Os dez trabalhos de cada uma das três execuções do GitHub Actions passaram. O último commit da entrega contém apenas documentação, capturas, metadados e um verificador de recibos. O commit do build conferido é `7300dd82d62e04ea10f93e6c11efe2ad5766eff7`.

Ajuste do teste público de Liquidity — o contrato estava pausado e sem capital antes das operações do proprietário. Agora o teste lê o estado efetivo pela ABI no bloco da página e compara os valores, exige mercado Mainnet aberto, rede correta e carteira desconectada. As verificações de pausa e saldo zero da Testnet permanecem. Os testes visuais de referência não foram recapturados para eliminar diferenças.

- [Implementação e provas](https://github.com/julenosinger/BalancaProtocol/actions/runs/51661882300)
- [Reconciliação de IOC](https://github.com/julenosinger/BalancaProtocol/actions/runs/51662847266)
- [Build e testes da versão final publicada](https://github.com/julenosinger/BalancaProtocol/actions/runs/51663763376)

Para reproduzir, seguir as versões e o preparo de dados do [workflow](.github/workflows/v5-fee-evidence.yml). Executar os comandos na raiz com as dependências do projeto e os artefatos de replay preparados. A conferência pública abaixo faz somente leituras. Ela verifica recibos, compara os digests documentados e não tenta recriar assinaturas antigas.

```sh
node automation/evidence/phase235/verify.cjs
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test)
(cd automation/participation235 && forge test)
python3 automation/test/review235.py
node automation/test/tabs233.cjs /tmp/balanca-tabs
```

## Classificação

- **Comprovado em ambiente público** — três operações anteriores finalizadas, leitura pública das telas, quatro identidades, emissão e verificação de quatro assinaturas para uma compra, revisão real de reconciliação, rejeição de venda que aumenta risco sem margem e expiração da política.
- **Sem confirmação financeira** — não houve autorização para transmitir a reconciliação, para aprovar tokens nem para fazer um swap real. A janela de política autorizou emissão de provas, não execução por este agente.
- **Bloqueado por requisitos independentes** — venda que aumenta risco com margem zero, execução do Operator, quórum operacional da Testnet e mercado Testnet pausado. A autorização de uma rede não altera a outra.
- **Experimental** — contrato isolado de participações e recuperação do Operator sem ordens reais. Não existe posição pública de LP na pool proprietária.
