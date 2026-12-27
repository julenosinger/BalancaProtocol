# PROMMX 2.3.11 · Contrato, patrimônio e resgate

**Estado da arquitetura** · Projeto de uma instância paralela. Não existe autorização financeira implícita. Uma execução com ativos de teste e ArbSys local não comprova implantação, negociação ou resgate na Mainnet. Os endereços de demonstração da cerimônia não podem receber ativos.

## Escolha arquitetural

| Alternativa | Viabilidade | Decisão |
|---|---|---|
| A · Módulo no V5 em produção | O `ReserveVault` exige `onlyTreasury` para depósito e retirada. O contrato atual não mantém direitos de LP. Uma custódia externa isolada não consegue integrar esse capital ao preço e à liquidação do mercado sem interferir na autoridade atual. | Descartada |
| B · Instância V5 independente | Um controlador imutável de participações assume o papel exclusivo de administrador das reservas desde o construtor de uma nova instância. Seu código limita os fluxos às contas dos participantes e à configuração inicial aprovada. | Adotada |
| C · Capital misto dentro de uma mesma pool | Seria necessário atribuir perdas, prioridades de saída, hedge e custos de execução entre patrimônios. O V5 não tem esses compartimentos. | Descartada para este release |

O AMM original permanece de propriedade da Treasury e com seu domínio de provas. O novo mercado separa todo o inventário por contrato. O endereço da Treasury existente não ganha direitos sobre a nova pool. Também não há migração ou soma automática dos dois inventários em TVL. O controlador não contém procuração, saque administrativo, operação genérica nem chave separada de assinatura.

A referência experimental [Participation.sol](../../automation/participation235/src/Participation.sol) traz verificação da transferência nos dois extremos, cotas proporcionais e arredondamento conservador. O experimento [RevenueParticipation.sol](../../automation/participation235/src/RevenueParticipation.sol) exige financiamento explícito por um distribuidor. Os testes Participation, Revenue236 e Segregation237 documentam a conservação, a separação entre principal e receita e o tratamento de doações. A nova implementação credita somente taxas efetivamente lançadas no livro do novo AMM.

## Fluxo e isolamento

1. Uma carteira aprova os valores exatos dos dois tokens ao [PublicLiquidity2311](../../automation/v5/src/PublicLiquidity2311.sol). As aprovações são transações independentes e podem permanecer após falha. Conferir allowance antes de retomar.
2. Uma chamada `join` verifica revisão, prazo, cobertura, estado da margem e posição. Ela move ambos os ativos ao novo V5 por `deposit`, confere as duas pontas e contabiliza as cotas. A falha de qualquer etapa reverte o depósito inteiro. As autorizações do controlador para o AMM devem terminar zeradas.
3. O próprio [AtomicAMM](../../automation/v5/src/AtomicAMM.sol) calcula o preço de inventário, limita o risco, verifica a margem e movimenta as reservas desse mesmo livro em `swapAtomic`. As quatro provas pertencem ao domínio da nova instância de [AtomicProofs](../../automation/v5/src/AtomicProofs.sol). O roteador de intents 239 continua vinculado ao V5 original. Ativar o controlador por si só não conecta o roteador antigo nem oferece um novo caminho de execução patrocinada.
4. Somente o titular das cotas pode resgatar. A carteira recebe o principal atual proporcional e os micro-USDC já ganhos, numa única realização. Os eventos `Joined`, `Exited`, `RevenueIndexed`, `Capital`, `Swap` e `AtomicTrade` permitem conciliação independente de armazenamento do navegador. Usar rede, contrato, hash e índice do evento para evitar duplicidade.
5. O mandato externo desta instância serve para observação e controle de risco. O operador é zero e o controlador não tem método para empenhar ativos, financiar uma posição ou autorizar um agente de hedge. O lucro, a margem e o prejuízo de uma conta externa não integram o patrimônio dos LPs. Uma estratégia futura que assuma passivos externos precisará de contabilidade e revisão próprias.

## Cotas inteiras e proteção de preço

Os inteiros usam 18 casas para WHYPE e 6 para USDC. Os símbolos X e Y representam reservas contábeis sem taxas. S é a oferta de cotas internas não transferíveis. A e B são os limites de entrada. A emissão independe de um token negociável, evitando transferir direitos sem atualizar o histórico econômico.

- Primeira emissão com cotação inicial P em micro-USDC por WHYPE, previamente aprovada e imutável. O contrato calcula `n = min(A, floor(B × 10^18 / P))`, cobra n unidades de base e `ceil(n × P / 10^18)` de USDC. O primeiro LP não escolhe arbitrariamente a proporção. A regra vale novamente se toda a oferta for resgatada. Antes de entrar numa pool vazia, conferir a cotação inicial em relação ao mercado. Ela não acompanha automaticamente o preço externo.
- Com oferta positiva e reservas bilaterais, `n = min(floor(A × S / X), floor(B × S / Y))`. As entradas são `ceil(n × X / S)` e `ceil(n × Y / S)`. Para cada ativo, `entrada × S >= n × reserva` preserva o valor unitário dos detentores anteriores. A emissão exige n positivo, pelo menos 0,000001 WHYPE e uma unidade mínima de USDC, oferta e reservas dentro de uint128 e a quantidade mínima de cotas aceita pelo titular.
- A pool limita depósitos ao menor teto de estoque, exposição bruta e residual. O residual de 0,05 WHYPE domina com posição externa zero. A entrada exige conta externa independente, posição observada zero, margem recente de pelo menos 10 USDC, ausência de ordens ou compromissos e reservas íntegras. Se um lado zerar com S positivo, novos depósitos ficam indisponíveis. O resgate proporcional pode ser unilateral.
- Ao sair com k cotas, o titular recebe `floor(k × X / S)` e `floor(k × Y / S)`. O último resgate de toda a oferta leva exatamente os saldos contábeis de principal. Um resgate parcial que deixaria a posição imediatamente sem nenhuma unidade resgatável é recusado. Recalcular 100% nesse caso. A carteira informa mínimos para os dois ativos antes das receitas. Valores originais não são garantidos.
- O contrato recusa uma versão superada e prazos vencidos ou além de 15 minutos. Uma entrada ou saída muda a revisão e invalida provas ainda não usadas da revisão anterior. O prazo mínimo de uma hora após o último aporte da própria carteira reduz a captura instantânea de receita. Uma nova contribuição dessa carteira reinicia a espera para toda a sua posição. Essa proteção não elimina o risco econômico de uma entrada deliberada antes de um swap.

## Receita, arredondamentos e reconciliação

A proposta para o novo mercado destina aos LPs a taxa V5 de 10 pontos-base realizada em USDC. Essa política depende de aprovação antes da implantação. Não se modifica a destinação do V5 existente. O gas de depósito ou retirada pertence ao titular que envia a transação. Gas da liquidação e eventual remuneração de executor permanecem separados da taxa da pool.

O acumulado F é a soma da taxa de USDC ainda no livro V5 com tudo que o controlador já pagou. Antes de modificar cotas, o contrato incrementa o índice com `floor((F − F anterior) × 2^128 / S)`. A atualização credita ao participante o produto entre as cotas antigas e o avanço do índice, dividido pela mesma escala. Guarda-se a fração individual entre atualizações. A participação recém-emitida começa no índice atualizado. Nenhum novo depósito financia receita anterior.

Em uma saída, inclusive parcial, paga-se toda a receita inteira acumulada da carteira, sem uma segunda chamada de claim. Frações abaixo de um micro-USDC são conservadas durante a posição. Na saída integral elas deixam de acumular. A diferença de arredondamento global e as frações descartadas permanecem separadas no livro de taxas, sem beneficiário administrativo ou crédito para nova coorte. Assim, `pago + créditos inteiros em aberto <= taxas realizadas`. Doações diretas ao controlador ou ao AMM não geram cotas nem mudam a reserva contabilizada. Uma deficiência em qualquer ativo bloqueia movimentos para proteger os demais.

A leitura `position(user)` distingue principal atual, receita inteira pendente, receita já paga e histórico agregado de entradas e saídas. Os fluxos brutos não equivalem a lucro líquido. Para avaliar lucro seriam necessários preços, conversão e custos de toda a trajetória. A soma das cotas das carteiras deve identificar a oferta publicada. Conferir ambos os ativos, o saldo real do V5 e os débitos de cada carteira. Não deduzir nova taxa de pool ou gas do valor já conciliado.

## Autorização e cerimônia

1. Fixar commit, dependências, código-fonte, compilador 0.8.30, Paris, via IR e 200 otimizações. Em checkout limpo, executar os comandos abaixo.
2. Exigir um endereço público de implantação com nonce validado, endereços distintos das funções, conta externa independente da posição do V5, preço inicial aprovado e política aceita. Os dados públicos são `chain`, `nonce`, `bootstrapPrice` como string decimal inteira, `deployer`, `guardian`, `witness`, `reconciler`, `reporter`, `verifier` e `independentAccount`. Não incluir chaves.
3. Em dois provedores, ler chain ID, implantação e implementações de token, papéis, saldo de gas, nonce confirmado e pendente e ausência de código nos endereços previstos. Conferir os hashes dos artefatos, bytecodes com argumentos e proibir colisões com qualquer contrato existente. Estimar cada etapa em estado encadeado. Declinar a emissão de transação se qualquer parâmetro sair do escopo. Um custo de fixture não é um teto financeiro de Mainnet.
4. Solicitar aprovação consolidada com endereços, nonces, hashes, gas por etapa e total. O primeiro CREATE implanta o controlador. O segundo cria o novo V5 com o controlador como autoridade exclusiva e cria AtomicProofs internamente. O terceiro cria o novo AtomicMandate. A quarta chamada é `activate` pelo implantador e vincula mandato, limites e papéis uma única vez. O endereço de recuperação interno é um contrato inerte, sem capacidade de propor troca de autoridade. Depois da ativação o implantador não tem acesso especial. O guardian pode suspender a nova instância e solicitar retomada ao controlador.
5. Após cada ato, esperar inclusão, finalidade, código, eventos e ligações validados antes do próximo. Não reenviar resultado incerto. Recalcular endereços se algum nonce mudar. A ativação não é depósito e não movimenta capital. Um primeiro checkpoint `reconcileAtomic` com duas fontes recentes e concordantes é necessário antes do primeiro aporte. É uma transação separada, sujeita a autorização de gas. Uma sincronização vencida precisa de dados frescos.
6. Identificar explicitamente a instância na integração. Em Mainnet, rede 99901, HyperEVM 999, ativo 159. Em Testnet, rede 99801, HyperEVM 998, ativo 135. ArbSys no endereço 100 valida a rede, o número e o hash do bloco de referência no intervalo de até 256 blocos. O domínio EIP-712 Balanca.Atomic versão 5 utiliza o endereço recém-criado de AtomicProofs. As assinaturas Witness, Reconciler, Reporter e Verifier de outra pool não servem. Usar o novo identificador de mercado e provas frescas. A ligação dos serviços, a revisão independente e a validação de resgate continuam necessárias antes de disponibilizar a rota financeira a usuários.

```sh
npm ci --prefix vault --no-audit --no-fund
node automation/v5/derive.cjs
(cd automation/v5 && forge test --use 0.8.30 --match-path 'test/PublicLiquidity*2311.t.sol' -vv)
node --test automation/live2311/ceremony.test.cjs
node automation/live2311/ceremony.cjs --local-fixture > UNDEPLOYED-FIXTURE.json
```

O último comando produz endereços sintéticos para verificar o empacotamento. Não utilizar esses valores na carteira. Para uma compilação autorizável, fornecer ao mesmo gerador o caminho do JSON público aprovado no lugar da opção de fixture.

## Gas dinâmico da cerimônia

O comando abaixo consulta somente RPCs públicos depois da compilação fixada. Não recebe chaves nem aceita uma carteira do usuário. O cálculo usa endereços sintéticos, sem sobrescrever saldo, código ou estado. Separar leituras rejeitadas e valores obtidos de um único provedor das observações pareadas.

```sh
node automation/live2311/estimate-creation.cjs --simulate-sequence > creation-gas2311.json
```

No [ensaio de 27 de dezembro de 2026](https://github.com/julenosinger/BalancaProtocol/actions/runs/52161529972/job/161295355101), PublicNode e dRPC coincidiram no bloco Mainnet 32.461.163. O cálculo utilizou 500.050.000 wei por gas nesse bloco e prioridade de zero. Adicionou 15% ao limite de unidades, com arredondamento para cima, sem somar a margem ao consumo observado.

| Criação sintética isolada | Estimativa | Limite calculado | Projeção em HYPE | Máximo calculado em HYPE |
|---|---:|---:|---:|---:|
| PublicLiquidity2311 | 3.871.450 | 4.452.168 | 0,0019359185725 | 0,0022263066084 |
| AtomicAMM e AtomicProofs | 8.262.842 | 9.502.269 | 0,0041318341421 | 0,00475160961345 |

A Testnet reportou 3.875.847 para o controlador em duas URLs no bloco 38.620.186. Na segunda consulta, a URL de Conduit respondeu HTTP 429. O valor de 8.271.987 para o AMM teve somente uma leitura nessa amostra. O utilitário agora espaça as consultas independentes e aguarda solicitações pendentes antes de registrar a falha. Duas URLs que convergem no mesmo operador não demonstram independência de infraestrutura.

Essas duas criações foram estimadas separadamente. O cálculo não cobre `AtomicMandate`, `activate`, a sincronização inicial de risco, operações de participantes ou criação de uma conta externa. O construtor do mandato lê proprietários e ativos do novo mercado. A ativação depende de todos os contratos. A opção `--simulate-sequence` tenta uma sequência efêmera via [eth_simulateV1](https://geth.ethereum.org/docs/interacting-with-geth/rpc/ns-eth#eth_simulatev1) apenas quando suportada. Ela confere o bloco de origem, a ordem dos nonces sintéticos, o tamanho dos códigos e o evento `Activated`. Os dados dessa simulação não constituem cotação, saldo validado ou recibo. Em particular, não existe orçamento global aprovado.

O [ensaio local](https://github.com/julenosinger/BalancaProtocol/actions/runs/52161127939/job/161294078034) registrou 3.871.349 unidades internas no controlador, 8.203.930 no mercado, 3.838.935 no mandato e 487.044 em `activate`. O teste confere os limites de tamanho, a relação de autoridade, o mandato e as provas. Não inclui o custo total de uma transação na rede. A suíte específica desse ensaio passou em 18 testes, incluindo 1.024 casos de fuzz e 6.144 chamadas de invariantes em 128 sequências sem reversão. A simulação de identificadores de rede usa tokens e ArbSys locais.

Na cerimônia real, obter base fee, histórico, prioridade sugerida e estimativas contemporâneas de duas fontes, verificar o hash comum, as quantidades e o saldo. A tarifa deve ser escrita na proposta de carteira junto com a rede, nonce, limite, hash dos dados e teto expressamente autorizado. Divergência ou aumento além dos limites exige interromper a proposta. A implantação continua condicionada a essas verificações em cada etapa.

## Reprodução com o intervalo entre coletas

A [segunda execução](https://github.com/julenosinger/BalancaProtocol/actions/runs/52161817186/job/161296272247) substituiu a leitura unilateral por leituras pareadas também para o AMM de Testnet. Os endpoints concordaram sobre cada bloco observado. As taxas atuais devem ser recalculadas. O preço observado na Mainnet caiu de 500.050.000 para 500.000.000 wei por gas entre as duas medições.

| Rede e chamada | Bloco de cotação | Unidades estimadas | Limite estimado | Máximo em HYPE na amostra |
|---|---:|---:|---:|---:|
| Mainnet · controlador | 32.461.986 | 3.871.462 | 4.452.182 | 0,002226091 |
| Mainnet · mercado | 32.461.993 | 8.262.867 | 9.502.298 | 0,004751149 |
| Testnet · controlador | 38.620.472 | 3.875.847 | 4.457.225 | 0,0004457225 |
| Testnet · mercado | 38.620.475 | 8.271.987 | 9.512.786 | 0,0009512786 |

A sequência de simulação também passou pelos quatro passos em dois endpoints por rede. Os blocos de origem foram 32.462.000 e 32.462.001 em Mainnet e 38.620.478 em Testnet. Nenhum passo gerou transação ou recibo público. Os valores abaixo são unidades de gas da simulação, sem cotação de envio.

| Rede | Controlador | Mercado | Mandato | Ativação |
|---|---:|---:|---:|---:|
| Mainnet | 3.839.730 | 8.196.458 | 3.807.852 | 478.802 |
| Testnet | 3.839.764 | 8.196.446 | 3.807.852 | 478.814 |

## Verificação da rota de negociação da nova pool

[direct-preflight.cjs](../../automation/live2311/direct-preflight.cjs) prepara a verificação independente para uma implantação futura, sem poder de envio. O procedimento fica separado da liquidação 239. A aplicação não pode escolher o mercado, os papéis e os hashes com base na mensagem de um participante.

- O ambiente autorizado fornece `deployment.input` com dados públicos de criação, `deployment.manifestHash` conferido com a cerimônia e `deployment.runtimes` com hashes Keccak dos códigos reais de `controller`, `market`, `mandate`, `proofs` e `inert`. Os hashes do modelo sem imutáveis resolvidas não servem. O verificador recusa as identidades da fixture. A revisão precisa conferir os papéis e o estado da instância após ativação.
- Usar duas funções RPC independentes de leitura, `(method,params) => result`. O verificador recebe `verify({deployment,order,data,rpc})`. O serviço autorizado de coleta deve fornecer o calldata privado do novo domínio, com duas provas de posição em `reconcileAtomic` ou quatro provas em `swapAtomic`. Testar sem registrar ou publicar esses dados.
- A revisão independente fixa `order.chain`, `market`, `controller`, `proofs`, `operation`, `trader`, `buy` booleano e `payloadHash`. Informar como strings decimais exatas `size`, `maxIn`, `minOut`, `version`, `sequence`, `nonce`, `deadline`, `capWei`, `capPrice` e `capUnits`. A revisão deve estabelecer limites econômicos antes da verificação. A compra fixa a saída em WHYPE. A venda fixa a entrada em WHYPE. Uma reconciliação tem os três valores zerados.
- O verificador confere domínio e dados canônicos, conta segregada sem posição, evidências diferentes, margem, âncoras, simulação integral e resposta esperada no bloco comum das duas fontes, código e saldo para gas. A simulação de mercado aciona as verificações reais de assinatura da instância, incluindo o domínio EIP-712 e a leitura de ArbSys. A janela deve deixar ao menos cinco segundos para inclusão no bloco observado. A validade é pontual e precisa ser reconferida antes de qualquer pedido à carteira.
- `PREFLIGHT_ONLY` informa que a chamada passou nas fontes indicadas. Não autoriza execução ou alteração de saldo. O titular teria de aprovar os tokens para esse novo mercado, validar o custo e assinar a chamada. Essa rota direta não usa o capital nem as autorizações do executor 239. A ativação exige perfil privado específico dos quatro participantes, monitoramento e revisão de risco. Os testes Node da fronteira RPC usam respostas locais, enquanto os testes Foundry exercitam as verificações do contrato em um ambiente local.

```sh
node --test automation/live2311/ceremony.test.cjs automation/live2311/direct-preflight.test.cjs
```

## Falha e recuperação

Se houver divergência, impedir novas entradas no cliente e considerar a pausa somente da nova instância pelo guardian autorizado. Conferir código, saldos e débitos em dois provedores. Conferir a posição e a janela de saída na cadeia. Não repetir aprovações suficientes ou uma operação de resultado incerto. Uma contribuição cuja segunda transferência falha reverte por inteiro, mantendo eventuais aprovações separadas.

Após o prazo de posse, o resgate não depende do oráculo recente. No estado pausado, a autoridade imutável retoma o V5 dentro da própria transação de saída, realiza a retirada validada e restaura a pausa. Uma alteração inesperada de revisão ou uma transferência incompatível reverte a sequência. Em déficit de token, falha do emissor, compromisso real ou risco de insolvência, o contrato não promete resgate imediato. Este release não inclui poder de confisco, correção por movimentação automática ou atualização do bytecode. Uma migração futura exigiria novo consentimento e tratamento específico para os direitos vigentes.

Não houve auditoria profissional externa. A interface, os artefatos locais e os dados públicos da rede devem sempre identificar separadamente o que foi apenas ensaiado e o que foi confirmado por recibo.
