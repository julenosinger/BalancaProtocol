# Balança Protocol · segurança e roteiro de validação

**19 de dezembro de 2026 · testes locais e preview concluídos.** A validação pública da implantação, da capitalização e da execução de uma ordem real depende das assinaturas dos responsáveis. Não houve movimentação de fundos ou alteração da produção.

- Base `104f01d6b1ec6656d8d13898e1093f9d5a1d3b8c`, branch isolada `feature/final-deployment-readiness`.
- [Contratos e testes de risco](https://github.com/julenosinger/BalancaProtocol/commit/4af7813430bcc9413463030f21e81d4b379d7a01) e [integração do painel e D1](https://github.com/julenosinger/BalancaProtocol/commit/0ab24b4259105a62bd90855368875b7c43aed1ad).
- [Preview](https://balanca-propamm-integration-preview.julenosinger.workers.dev/) e [estado do serviço](https://balanca-propamm-integration-preview.julenosinger.workers.dev/api/protocol/health). A versão do Worker é `a7c47b3883744315af363ebbc7bc13c4`. O [ajuste de preços](https://github.com/julenosinger/BalancaProtocol/commit/152eee758b2232dc9fa775f32838518ee521627f) preserva o limite de 1%. O banco D1 de preview está conectado e o agendamento roda a cada cinco minutos. Na verificação, nenhuma das seis redes tinha mercado registrado.
- [Assistente](https://1e6b13da.contractv4.pages.dev/deployment-wizard) e [relatório do ContractForge](https://github.com/julenosinger/contratforg/blob/feature/final-deployment-readiness/docs/final-readiness.md). Os dois aplicativos compartilham a identidade `251343c262c74b1384ac1567ac9af702e58b256c1cf69ffd6b3b0fba861ddd14`. Os manifestos anteriores têm versões de ABI e bytecode próprias. Contratos já publicados mantêm o comportamento da versão original.

## Por que o hedge parava

A baseline foi reproduzida no Anvil com 100 unidades em reserva, limite residual 5 e tamanho máximo de ordem 10. Uma primeira redução de 10 falhava porque o residual ainda ficaria acima de 5. Em outro cenário, um preenchimento de 10 de uma ordem de 100 deixava o risco marcado. Mesmo com margem suficiente, o pedido de redução dos 90 restantes era impedido.

O novo HedgeMandate mede separadamente o desvio em relação ao alvo, a reserva absoluta e o residual assinado. Este último soma a reserva à posição atestada. O painel mede a exposição externa usando a posição observada na Hyperliquid. Ordens pendentes não recebem crédito de execução. A AMM consulta o mandato vinculado antes de cotar e de executar. Uma proposta, reconciliação ou atualização de risco invalida a cotação anterior.

O indicador de risco é calculado a partir do estado atual. Uma nova ordem deve reduzir estritamente o módulo do residual, sem inverter seu sinal, e respeitar tamanho, posição e orçamento diário. Quando falta margem para uma posição aberta, a ordem também precisa reduzir o módulo da posição. A reposição de margem sem ordem ativa exige evidência independente e duas confirmações. Uma proposta já usa o orçamento diário pelo valor solicitado, inclusive se houver execução parcial ou cancelamento.

Swaps consideram tanto o cenário sem preenchimento adicional como o preenchimento integral do pendente. A operação deve respeitar os limites da AMM e preservar a direção do hedge. Quando há excesso de risco, o swap deve reduzi-lo sem atravessar o zero. Depósitos e retiradas da tesouraria continuam sujeitos às regras do cofre. Antes de assinar uma ordem, releia a posição e as reservas, principalmente após movimentação da tesouraria.

## Recuperação

1. Após queda de conexão, abra o mesmo mercado e a mesma rede. Use **Recover interrupted hedge**. O identificador deriva da rede, do mandato e da proposta ativa. Para consultar uma transação substituída, informe o novo hash na origem que iniciou o envio. A recuperação consulta a rede e não assina.
2. Compare a conta dedicada, a posição, as ordens abertas, o identificador da ordem, as quantidades e os IDs das negociações. Se a proposta ainda não foi submetida, confira carteira e histórico antes de preparar a mesma IOC. Se já houve tentativa, não repita enquanto a inclusão ou o resultado forem desconhecidos.
3. Em ordem terminal, compare o tamanho inicial com o saldo não executado. O painel deduplica negócios e desconta um prefixo já reconhecido apenas se sua fronteira estiver clara. Um histórico incompleto, uma posição conflitante, uma ordem de outro ativo ou um preenchimento ambíguo interrompem o fluxo. A consulta padrão cobre preenchimentos recentes. Para históricos fora da janela, faça reconciliação independente.
4. O testemunho e a reconciliação usam contas distintas. Confira taxas em USDC, funding assinado e margem livre. Os dois responsáveis precisam validar os mesmos dados em até 300 segundos. O relatório consome a evidência. Uma mudança de inventário entre a proposta e a execução não apaga um preenchimento legítimo.
5. Uma IOC rejeitada com prova terminal pode ser encerrada com quantidade zero. Para uma chamada HyperEVM revertida, pause o mercado, informe a transação e confira **Close a reverted HyperEVM submission**. A verificação considera remetente, destino, rede, payload IOC vinculado à proposta, recibo final, posição e ordens. São necessárias duas revisões. Um prazo vencido ou `unknownOid` isoladamente nunca libera uma nova execução.
6. Se a margem mudar sem hedge ativo, confira o valor observado e use as duas ações de margem. Após qualquer fechamento, atualize o painel antes da próxima proposta. O controle local de envio é específico da origem e do dispositivo. D1 preserva o histórico indexado e os manifestos públicos. Uma carteira aberta em outro navegador não herda a trava local.

## Testnet para o proprietário

Use HyperEVM Testnet 998 para o ciclo completo com a rota CoreWriter. No ContractForge, valide WHYPE/USDC e os papéis públicos. Use **Check HYPE prices** antes da capitalização. Durante a validação pública de leitura, a diferença entre marca e oráculo na Testnet ultrapassou 1%. Nessa condição, aguarde uma observação dentro da faixa antes de financiar ou negociar. Verifique a preferência por blocos grandes e a disponibilidade de gás na conta. Rode o Test Lab. Simule, revise e assine a criação da AMM e do mandato separadamente. Após a finalidade, aplique guardiões, limites, vínculo permanente e operador. Retome o mercado e aprove apenas os valores a depositar. Deposite cada reserva e confira os saldos.

No Balança, escolha a mesma rede. Importe o manifesto e verifique o código, os responsáveis, o vínculo e as reservas. Registre o mercado se quiser que seus metadados públicos sejam recuperáveis em outro dispositivo. O verificador atesta a referência e o reporter publica uma observação recente. O trader obtém uma cotação, verifica a aprovação e revisa o swap. O operador confere residual, margem, lotes, volume diário e o limite por ordem antes da proposta. A carteira dedicada revisa a IOC. A execução externa é assíncrona. Compare os preenchimentos reais e conclua a conciliação. Acompanhe Risk e Activity.

| Ambiente | Recursos verificados | Limite desta entrega |
|---|---|---|
| Simulation e Test Lab | Cenários artificiais, saldos locais, snapshots e reversão | Não alimentam saldos públicos |
| HyperEVM 998 e 999 | WHYPE/USDC, contratos, leitura L1, Info e preparação de CoreWriter | A assinatura e a execução externa continuam pendentes |
| Elysium 99801 e 99901 | WHYPE/USDC, contratos, histórico e observação externa rotulada | EL1Read e ElysiumCoreWriter aguardam confirmação de interface |
| Arc 5042002 e 5042 | EURC/USDC, contratos, controles de risco e histórico | Sem associação automática de EURC a um perpétuo ou a CoreWriter |

A consulta direta à [documentação de dados da Elysium](https://elysium.kinetiq.xyz/docs/hypercore-market-data) descreveu EL1Read. O [guia indicado](https://elysium.kinetiq.xyz/docs/el1read) retornou a introdução geral e a variante Markdown respondeu sem o documento. A [página de negociação](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium), a [lista de contratos](https://elysium.kinetiq.xyz/docs/contract-addresses), o índice da documentação e a pesquisa na organização Kinetiq Research não forneceram um conjunto verificável de ABI, endereço e versão por rede. Não foram usados endereços de outra cadeia. A [Info API](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) e o [CoreWriter da HyperEVM](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) são caminhos distintos.

## Evidências e riscos residuais

- Node passou de 188 para 194 testes, sem falhas. Sete scripts Chromium em Python, o teste de trading em navegador e a suíte de cofre no Anvil passaram antes e depois. A prova de swap, os testes de persistência e a geração do Worker também passaram.
- Com risco excessivo, o Anvil comprovou a sequência 100 → 88 → 84 → 0, refletindo um swap durante uma ordem parcialmente executada. Também testou recuperação de margem, expiração de evidência, revogação, ausência de preenchimento e prevenção de inversão do hedge. Os seis novos testes de integração de dados usam respostas controladas da exchange.
- O teste com ContractForge produziu dois depósitos intencionais, um swap, uma proposta de −2 e um preenchimento de −1. A consulta ao SQLite local confirmou os eventos, reserva 49, residual atestado 48 e pendência zero. Houve rejeição de bytecode divergente, teste de reorganização, idempotência e concorrência. A instância remota foi verificada por leitura. Nenhuma demonstração fictícia foi inserida no D1 público.
- Slither sobre BalancaAMM e dependências registrou 46 ocorrências. O único alerta alto corresponde ao XOR intencional do OpenZeppelin em Math.mulDiv. Dos 14 médios, nove referem-se à aritmética da biblioteca. Dois tratam da divisão antes da multiplicação na cotação, com truncamento do preço médio em unidades mínimas. Há três verificações de igualdade, uma para o período diário e duas para rejeitar transferências inexatas. A revisão preservou essas verificações e o arredondamento existente.
- Slither sobre HedgeMandate registrou nove alertas baixos e um médio de possível reentrada em report. A evidência é consumida antes da notificação. O callback da AMM verificada incrementa a revisão sem chamar terceiros. A avaliação depende do bytecode do par verificado e não se estende a um cofre alternativo.
- Atestações são uma fronteira de confiança. O conluio de testemunha e reconciliador, um RPC inconsistente, dados antigos ou indisponibilidade externa exigem resposta operacional. Esta revisão não certifica solvência futura, ausência de vulnerabilidades ou prontidão financeira de Mainnet. É recomendável auditoria independente antes de capital real.

## Reprodução local

Com Node 24, Foundry e dependências do lock instaladas por `npm ci --prefix vault --ignore-scripts`, mantenha um Anvil descartável em `127.0.0.1:18673` com chain ID 31337. Para reproduzir a falha antiga, use uma cópia limpa da baseline com suas próprias dependências.

```sh
node vault/reproduce-legacy.cjs ../BalancaBaseline
node vault/ready.cjs
node --test *.test.cjs
node vault/verify.cjs
node worker/local-check.cjs
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-preview.mjs
```

Veja [os demais ensaios e os requisitos do navegador](LIVE.md) e a matriz com os blocos de fork no relatório do ContractForge. Use os arquivos de evidência para comparar a linha de base com a revisão atual.
