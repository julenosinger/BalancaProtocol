# Balança Protocol · 2.3.4A

Em 24 de dezembro de 2026 o quórum privado de provas da Mainnet foi publicado e verificado. A operação financeira permanece pendente. O contrato está pausado, as reservas da V5 estão vazias e a Treasury ainda não emitiu um mandato para coleta de provas. Nenhuma transação pública foi enviada nesta entrega.

[Liquidity da Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) · [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading) · [Monitor](https://balanca-automation-preview.julenosinger.workers.dev/operations?network=mainnet) · [Controle](https://balanca-automation-preview.julenosinger.workers.dev/automation?network=mainnet) · [Dados verificáveis](automation/evidence/phase234a.json)

## Resultado e escopo

| Componente | Evidência | Situação |
|---|---|---|
| Preview 39 | SHA-256 `2f096527524f8cb8007902049f091dd89ebcc920f1586533445e8cd128043c80` | Publicado |
| Quórum na Mainnet | 4/4 identidades, rede 99901, papéis on-chain, contrato VERIFIED_V5, revisão 5, sequência 1 | Operacional para validação e pedidos delimitados |
| Coleta de assinaturas | Workerd com chaves descartáveis, 4 por direção e 2 por reconciliação, recusa sem mandato no serviço público | Requer mercado aberto e mandato real |
| Liquidez e abertura | Modal do Preview com adaptador EIP-1193 somente leitura, chamada pública de resume aprovada, depósito recusado com EnforcedPause | Confirmações manuais pendentes |
| Compra e venda | Provas e liquidação em Anvil, chamadas públicas sem mandato recusadas | Sem swap público |
| Reconciliação | Validação local do par e da recuperação, sem assinatura real | Sem recibo público |
| Hedge | Operator zerado, margem livre zero para mínimo de 10 USDC | Configuração preparada, sem permissão ou transporte ativo |
| Testnet | Abas públicas e histórico revalidados | Serviços privados e autorizações preservados |

A base foi `11c0a9fb7b70c2dde4af17071909e40b5d22d41e`. O código está em [c382049](https://github.com/julenosinger/BalancaProtocol/commit/c382049826aaab012c1b09bd6522b9cebf277025) e [e2ce397](https://github.com/julenosinger/BalancaProtocol/commit/e2ce39719f9d122b4b5683003f9100121b7f33c1). A revisão de segurança combinou inspeção do código e testes automatizados. Não houve auditoria profissional independente.

## Serviços reais

O Preview usa o binding V5_MAINNET para a entrada privada V5Coordinator no coordenador existente. Este abre sessões V5Operational nos quatro Workers. Cada Worker deriva a identidade de seu próprio Secret e valida o manifesto, o domínio e o papel. O coordenador não recebe as chaves. Os nomes abaixo identificam os Secrets já cadastrados. Nenhum precisa ser reinstalado.

| Worker | Versão | Serviço ou Secret | Verificação |
|---|---:|---|---|
| balanca-automation-mainnet | 9 | V5Coordinator, DB e CYCLES | Privado, sem chave de assinatura |
| balanca-witness-mainnet | 11 | V5_WITNESS · WITNESS_PRIVATE_KEY | MATCH · `0xB3aBA356DeB5a73f922D30acCe4935a7667A0cb4` |
| balanca-reconciler-mainnet | 11 | V5_RECONCILER · RECONCILER_PRIVATE_KEY | MATCH · `0x4527c601cf8972dD984021962596c7C181Cf4657` |
| balanca-reporter-mainnet | 11 | V5_REPORTER · REPORTER_PRIVATE_KEY | MATCH · `0x78B494BB088aEAF70CD1E6D29991E204C17f70a5` |
| balanca-verifier-mainnet | 11 | V5_VERIFIER · VERIFIER_PRIVATE_KEY | MATCH · `0x3d0b424aa6F0F0770Bc3549984E6900B5C3c625e` |
| balanca-oracle-mainnet | Mantida | ORACLE | Artefato anterior conferido |

Os serviços privados mantêm workers.dev e aliases de preview desabilitados. A função HTTP padrão não oferece assinatura. O Preview restringe formato, origem, tamanho, contrato, rede, propósito e campos das solicitações. A verificação decisiva é a assinatura da Treasury em cada política privada. Um cabeçalho Origin isolado não confere autoridade. A conta Cloudflare e o D1 compartilhados pelos serviços da mesma rede são pontos comuns de confiança. A independência de chaves não elimina o risco de um administrador com direito de modificar todos os scripts.

O D1 dedicado recebeu somente seis tabelas adicionais, criadas se ausentes, sem apagar o histórico. O controle de geração, o bloqueio de emergência e as concessões por papel são revalidados antes e depois de assinar. Uma operação concorrente não pode substituir a primeira autorização válida. O registro persistente permite recuperar o mesmo desafio e o mesmo conteúdo assinado após falha parcial. Um nonce consumido, uma revisão diferente ou uma sequência alterada invalida a tentativa. Não há retentativa de envio financeiro pelo servidor.

O monitor mantém o Durable Object ActivationCycle e o cron `1-59/5 * * * *`. Foram conferidas oito amostras de cinco em cinco minutos, entre 14h35 e 15h10 UTC. A última, no bloco 30.662.505, registrou ArbOS 116, divergência de 3 bps e zero escritas financeiras. O D1 registrou zero autorizações, reservas de assinatura e rodadas. O disparo em segundo plano permanece com `AUTOMATION_ENABLED=false`, `DRY_RUN=true`, `AUTO_HEDGE_ENABLED=false`, `MAX_DAILY_WRITES=0` e `stopped=1`. O fluxo manual de autorização de provas é separado. O modo de monitoramento não pode emitir uma permissão.

## Verificação no Preview

- [Conexões e autorização](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/quorum?network=mainnet) informa identidade, geração, validade e disponibilidade.
- [Contrato e quórum](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/quorum/check?network=mainnet) confirma o plano, bytecode, papéis, limites, revisão, reservas, ArbSys e canonicalidade. A confirmação do bloco de implantação finalizado é separada da atualidade do estado. A leitura recente não é declarada finalizada.
- [Observações dos quatro papéis](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot?network=mainnet) mostrou `quorumBinding=true`, `operatorBinding=false`, `agree=true`, `validSpread=true`, divergência de 5 a 7 bps e listas de problemas vazias. A falta de mandato aparece como `OWNER_AUTHORIZATION_REQUIRED`. A leitura pública não emite provas.
- [Reservas](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pool?network=mainnet) distingue os dois ativos, saldo real, saldo contabilizado e parcela disponível. O bloco 30.661.613 mostrou zero nos dois ativos. O RPC confirmou novamente no bloco 30.662.040. A Treasury possuía 0,223750382934401793 HYPE, zero WHYPE, zero USDC e allowances zeradas nesse bloco. A conta dedicada é separada.
- As seis abas de cada rede abriram sem erros de JavaScript registrados. Operations e Automation retornaram HTTP 200 nas duas redes. Com um adaptador sem assinatura e os destinos Testnet bloqueados no navegador, o painel Mainnet mostrou as quatro identidades e o Operator revogado. A validação no bloco 30.661.862 não solicitou assinatura. Os tamanhos 390, 768 e 1440 não apresentaram overflow no novo controle.

### RPC e validade

O runtime real rejeitou a opção de redirecionamento da primeira implementação. O transporte passou a recusar explicitamente respostas 3xx, sem seguir a URL. A verificação posterior reproduziu indisponibilidade de blocos na Kinetiq. A Mainnet consulta o estado no PublicNode e confere separadamente cabeçalhos pela [dRPC](https://drpc.org/chainlist/elysium-mainnet-rpc). A dRPC recebe apenas chain ID e cabeçalhos, em grupos de até três. Se o transporte alternativo falhar, a Kinetiq precisa demonstrar novamente rede, checkpoint, finalidade e mesmo bloco. Uma divergência de identidade ou hash é terminal. Não há votação por tolerância. As duas rotas podem compartilhar infraestrutura a montante.

Os lotes PublicNode têm até cinco leituras, com apenas um lote em voo por cliente. As filas são canceladas quando a verificação falha. O campo de conexão do serviço Operator foi separado do endereço autorizado pelo contrato. Na conexão já aberta, três verificações antes da otimização levaram 3.953, 4.046 e 4.042 ms. As quatro verificações com as versões finais levaram 1.760, 1.486, 1.682 e 2.529 ms. A amostra é pequena e mede a conferência de estado, sem coleta de assinaturas, revisão na carteira ou inclusão. Nós frios e limites de frequência continuam podendo causar expiração. Nenhum prazo financeiro foi estendido.

ArbSys é verificado na Elysium no endereço 0x64, incluindo cadeia, altura e bloco pai. Hyperliquid Info e HyperEVM L1Read na rede 999 são leituras externas com validações separadas, mas compartilham a origem econômica. A coleta do Reconciler deve ser posterior à do Witness. Os signatários verificam preços, exposição, margem, ordens e o cabeçalho correspondente. Não se atribui a uma precompile nativa da Elysium uma ordem de hedge que não ocorreu.

## Operação pelo proprietário

1. Abra [Liquidity na Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) e escolha Elysium Mainnet, chain ID 99901. Confirme a seleção V5 e a Treasury `0x228DD6CfE98D736B2EF5e21e3E9e520528549822`. Não reabra o assistente de implantação. A última operação de configuração é [configure](https://elysium.kinetiq.xyz/tx/0xd2f78eed67f4638f98fb74536937c997e63e3e4e5e6fdde1d5c5803623b6f848).
2. Em **Market management → V5 · One-operation proof authorization → Check quorum**, confira 4/4, o bloco atual e a ausência de autorização ativa. O mercado está pausado. A tela mantém as operações de prova indisponíveis nessa condição.
3. Apenas se decidir abrir o mercado, revise **Resume Market**. O destino é [AtomicAMM](https://elysium.kinetiq.xyz/address/0xC80648b76312C2F0D8867811e0a4488F6CA001F6), chamada `resume()`, dados `0x046f7da2`, valor zero. O modal do bloco 30.658.295 apresentou nonce 8, 51.767 gas, solicitação de 59.533 gas, estimativa de 0,00002589126505 HYPE e máximo de 0,00003349624245 HYPE. A simulação posterior no bloco 30.662.040 retornou 51.767 gas a 0,5 gwei, ou 0,0000258835 HYPE. A rede e a carteira podem mudar essas cifras. Confira os valores atualizados antes de confirmar. A abertura libera funções contratuais, inclusive a gestão de reservas. Não aprova tokens, não movimenta reservas e não autoriza o Operator. Aguarde recibo, canonicalidade, finalidade e nova revisão. Recupere por hash se a resposta se perder.
4. Para conferir a posição sem realizar swap, com o mercado aberto selecione **Position reconciliation**. Use a carteira que fará a transação como **Authorized trader**. O valor do par é zero. Defina a duração, revise e, se concordar, assine **Sign one permit in wallet** pela Treasury. A outra autorização é separada. Na carteira indicada como trader, **Review reconciliation** solicita as provas Witness e Reconciler antes de apresentar a transação `reconcileAtomic`. Confira conta dedicada, posição, margem, sequência, prazo e gas. Uma reconciliação de posição zerada não gera margem nem executa hedge.
5. Para liquidez, escolha os valores em uma decisão própria. A Treasury precisará ter o ativo correspondente na Elysium. **Wrap HYPE** é uma operação separada de **Add Liquidity**. A simulação de 0,000001 HYPE foi somente uma verificação da chamada. Aprove somente o token, destino V5 e valor necessários. Revise depósito e recibo de cada ativo individualmente. Em **Remove Liquidity** respeite as reservas disponíveis, as parcelas comprometidas e a solvência. A V4 permanece separada.
6. Para aprovar uma compra ou venda, defina o trader, o tamanho em WHYPE, o pagamento máximo em USDC para compra ou recebimento mínimo em USDC para venda. O tamanho máximo contratual por swap é 0,005 WHYPE. A operação requer estoque do token de saída. Com margem insuficiente, a exposição absoluta tem que diminuir sem inverter o sinal. Partindo de exposição zero, a venda de WHYPE ao protocolo aumentaria a exposição. Um depósito de WHYPE pode viabilizar uma compra redutora de risco, sujeito às demais verificações. A prova é específica a uma revisão. Autorize depois que alterações de reserva estiverem confirmadas.
7. Em [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading), use o mesmo trader, tamanho e direção. A aprovação ERC-20, se necessária, e a confirmação de `swapAtomic` são independentes. A carteira pode exigir renovação de evidência. Não confirme se valor, rede ou destino divergirem. Aguarde recibo, eventos e atualização de reservas e Activity. A cotação simples retornou `stale` em ambas as direções para 0,0005 WHYPE. Isso descreve o estado de preço armazenado. Não é uma simulação de `swapAtomic` com assinaturas válidas.
8. Os quatro Secrets foram reconhecidos, portanto não há cadastro pendente para o quórum. A configuração futura do Operator é outra decisão. O comando `node automation/v5/operator234a.cjs mainnet` gera a configuração sem credencial. O candidato `0x039C90fEF5d4bD3f395eA8A518B78BF1c43c117F` não tem mandato ativo no [AtomicMandate](https://elysium.kinetiq.xyz/address/0xaD83788CcAE7A419D91CF4D3b76073641f0E571E). Exige serviço privado próprio, verificação de execução e finalidade, limite por ordem, tamanho de lote, expiração, orçamento de gas, limites diários, margem e autorização separada. Não configure nenhuma chave administrativa em Workers. Não houve execução IOC nem fills públicos.

O mandato usa EIP-712 `Balanca.Operations` versão 5, com o AMM como contrato verificador. Ele cobre rede, plano, geração, checkpoint, início e fim, propósito, carteira, direção, tamanho, limites, nonce, sequência e revisão. O padrão é 120 segundos, com limite de 300. Um pedido precisa ter mais de dois segundos restantes ao ser aceito. As provas usam `Balanca.Atomic` versão 5 com [AtomicProofs](https://elysium.kinetiq.xyz/address/0x80f295C45c05010b5AB7756827F47CFFd01e8743). O prazo do mandato não estende o prazo financeiro. O motor exige evidência recente de menos de 15 segundos e usa o menor prazo aplicável. Uma assinatura válida comprova origem e integridade, não a veracidade externa de uma cotação.

## Regressões e reprodução

| Cobertura | Antes | Depois |
|---|---:|---:|
| Node | 900 | 939, sendo 254 do aplicativo e 685 da automação |
| Foundry | 50 | 50 |
| Fuzz | 1.024 | 1.024 |
| Chamadas de invariantes | 2.048 | 2.048, sem reversões |
| Suítes de navegador | 10 | 10 |
| Comparações visuais | 128 | 128, zero diferenças |
| Validações adicionais de UX | 60 | 60 |

[GitHub Actions 51611078570](https://github.com/julenosinger/BalancaProtocol/actions/runs/51611078570) aprovou os dez jobs no commit de código. O primeiro ensaio local do baseline esgotou a espera por readCustody. A mesma suíte isolada no arquivo original da revisão 11c0a9f passou. No [primeiro CI](https://github.com/julenosinger/BalancaProtocol/actions/runs/51610005136) uma projeção divergente do preço de gas da etapa histórica 6 da Testnet foi bloqueada. A evidência daquele ensaio não permite atribuir a causa a um provedor. O mesmo Preview 39 passou depois no Chromium local e no CI final para os dois adaptadores, com oito projeções e duas revisões cada, sem envio. Os adaptadores não substituem extensões reais. Não houve alteração do código de reconciliação de taxas. O digest do script publicado e os hashes dos sete ativos verificados estão na evidência.

Os ensaios locais em Anvil incluíram gestão de liquidez, compra, venda, reconciliação e reorganização nas duas redes, com carteiras descartáveis. Na configuração Mainnet simulada os custos foram 491.774, 491.698 e 344.634 unidades de gas para compra, venda e reconciliação. Não são tarifas públicas. Workerd validou chamadas privadas, D1, chaves de teste, verificação de assinaturas EIP-712, recuperação e revogação. O CI e os comandos abaixo exercitam ambientes de teste. O segundo comando de integração necessita de Miniflare, como instalado pelo workflow.

```bash
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test --offline)
OUT=$(mktemp -d)
node worker/build.cjs > "$OUT/preview.mjs"
node automation/test/manual234a.runtime.cjs "$OUT/private" "$OUT/preview.mjs"
node automation/test/permit234a.runtime.cjs
node automation/test/fee-proof.runtime.cjs "$OUT/preview.mjs"
node automation/test/tabs233.cjs "$OUT/tabs"
node automation/v5/activation233.cjs mainnet automation/v5/mainnet-history234.json 500000000000000
```

## Emergência e rollback

- Para interromper a coleta use **Review revocation** e assine a revogação na Treasury. Confira o estado do mandato. O mecanismo de emergência do coordenador também verifica `release21.emergency_stop` e a geração de segurança. Mantenha o processo automático parado. Uma prova já liberada pode continuar válida até o seu prazo contratual. Uma transação transmitida precisa ser acompanhada pelo hash.
- Se a proteção contratual exigir pausa, a Treasury ou Guardian autorizados podem rever **Pause Market** em Liquidity e confirmar manualmente. A pausa também impede depósitos e retiradas. Não suponha que uma pausa desfaça uma liquidação finalizada.
- Antes de reverter, pare novas concessões, valide a ausência de rodadas e aguarde a expiração de eventuais provas. No Cloudflare, use **Workers & Pages → serviço → Deployments → Rollback** para restaurar primeiro o Preview 36, depois o coordenador anterior e os quatro Workers anteriores. Os IDs exatos e hashes estão em `cloudflare.release[].previous` e `previousSHA256` na evidência. Preserve os bindings anteriores, Secrets, cron, namespace de objetos e todos os dados. Não apague as tabelas adicionadas. Valide novamente identidade, bloqueios e histórico. O Oracle não foi alterado.
- O rollback da aplicação é independente do Git. Se necessário, reverta os dois commits de código em ordem inversa na branch de trabalho, sem reescrever o histórico. Nenhuma reversão de software altera o estado da blockchain.
