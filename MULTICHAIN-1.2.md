# Fase 1.2 · Validação de 20/12/2026

Base acdd94ee0afcdb6f02393d0c81fad860f1502987. Código 2731cac4dfb1206117a0f8065254dc48c017fbf8. [Amostras históricas, hashes e simulação sem assinatura](automation/evidence/phase12.json). Estes dados nunca entram no caminho de autorização.

## Preview de leitura

Rede | ID | Bloco de rede | Tempo total da coleta | Fonte adicional
---|---:|---:|---:|---
Elysium Testnet | 99801 | 37350490 | 15186 ms | V4 em bloco próprio, pausado
HyperEVM Testnet | 998 | 72797073 | 23460 ms | L1Read HYPE 135
Arc Testnet | 5042002 | 78402893 | 8835 ms | token
Elysium Mainnet | 99901 | 28607508 | 7426 ms | tokens
HyperEVM Mainnet | 999 | 54444677 | 23272 ms | L1Read HYPE 159
Arc Mainnet | 5042 | 37432433 | 8844 ms | token

A duração total inclui várias consultas. Cada leitura tem bloco e validade próprios. A coleta inteira é histórica e não constitui evidência assinável. A HyperEVM é externa à Elysium. Mark/oracle de HYPE em USD foram 66,742/131,50 em Testnet e 66,749/66,7785 em Mainnet. A primeira amostra ultrapassa 1%. Nenhum crédito de hedge decorre da leitura. Reservas próprias zeradas, desvio de -1 WHYPE contra o alvo, posição atestada expirada e residual indeterminado. A conta dedicada apresentou posição e margem zero na consulta externa. A margem mínima continua 10 USDC.

Referências de rede e capacidade disponíveis em [Elysium](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md), [Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm), [Arc](https://docs.arc.io/) e [Circle](https://developers.circle.com/gateway/references/supported-blockchains). O domínio Gateway 19 corresponde à HyperEVM e 26 à Arc. Nenhuma rota Gateway direta para Elysium ou HyperCore foi adicionada.

## Paridade e limites

- O backend usa as chaves do seletor atual, com validação de rede, conta, mercado e provedor. Trocas de seleção descartam leituras antigas. O observador é independente da sessão do navegador. Nenhum botão ou arquivo do frontend mudou.
- O monitor lê bytecode, decimais e, quando existe perfil V4, concilia os saldos do cofre e os registros de reservas. Não soma saldos pessoais, margem ou USDC nativo e ERC-20 da Arc. O planejamento local usa o motor de inventário, estratégia e rotas existentes. Retorna propostas simuladas sem permissão de assinatura. Não há execução pública nova de hedge, liquidez, swaps, transferências ou rebalanceamento.
- Os fluxos existentes de carteira, Unified Balance, Gateway, trading e risco mantêm suas capacidades por rede. Não há perfil proprietário V4 validado fora da Elysium Testnet. Uma futura instalação exige manifesto, identidades, limites, credenciais, storage, bindings e autorização próprios. Não existe provisionamento Mainnet nesta entrega. Não há alegação de EL1Read ou ElysiumCoreWriter operacionais.
- O observador separa leases, pausa, geração, recuperação e circuit breaker por namespace. A CLI usa memória volátil. A persistência requer armazenamento de escritor único, como o Durable Object existente. Nenhum novo loop foi instalado na nuvem. O candidato limita a intenção a uma operação por papel, rede, mercado, época, sequência, identidade, métodos e orçamento. A recuperação após expiração só confere evidências e não reenvia. O laboratório usa Anvil descartável, sem autorização para rede pública. A renovação permanece uma decisão de agendamento. O ciclo único termina sem repetição.
- Revalidação da Cloudflare em leitura. Os cinco Workers existentes foram preservados. Coordenador sem chave de carteira, bindings dos dois signatários privados e respectivos nomes de Secrets presentes, sem leitura dos valores. Cron de cinco minutos, D1 stopped=1, emergency_stop=0, geração 1, AUTOMATION_ENABLED=false, DRY_RUN=true, MAX_DAILY_WRITES=0, AUTO_HEDGE_ENABLED=false, CHAIN_ID=99801 e teto de 500000. Entre os 30 ciclos consultados houve 17 simulações, 12 limitações RPC e uma observação expirada. Nenhum envio. O proprietário verificou oito zonas sem rotas, um Super Admin com 2FA, nenhum Account API Token e User API Tokens amplos. Auditoria parcial. Separar a administração dos signatários antes da Mainnet.
- Alchemy sem chave retornou HTTP 401 e -32600 nos dois ambientes. [Teste interativo](AUTOMATION-RPC-AUDIT.md) exige credencial independente por ambiente. Só admite fallback por falha transitória após comparação de bloco comum, âncora finalizada e estado aplicável. Não mistura fontes durante uma prova. Divergência bloqueia. O provedor autenticado ainda não foi aprovado nem instalado. Validar latência, quotas e recuperação com credencial antes de promover. Evidência externa inferior a 15 s, adiantamento máximo de 1,5 s, validade contratual de 300 s.

## Ficha administrativa histórica · não assinar esta captura

Em 20/12/2026 às 20:29:53 de Brasília, bloco 37350548 da Elysium 99801, eth_call retornou 0x sem reversão. Nonce confirmado e pendente 10, estimativa 110223 gas a 100010000 wei, custo estimado 0,00001102340223 HYPE. Nenhuma ordem aberta, nenhum hedge pendente. Mercado pausado. Witness vigente igual ao Guardian. Dados de assinatura devem ser renovados.

1. Antes de qualquer aprovação executar novamente `node automation/rotation.cjs --simulate-testnet > review.json`. Interromper se a consulta falhar ou divergir. Conferir código, papéis, limites, ordens, bloco, nonce, custo, saldos e conta dedicada no arquivo. Não reaproveitar o nonce histórico.
2. Somente após autorização separada, a Treasury `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` revisa manualmente no HedgeMandate `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC` a função rotateObserver(address,address), seletor 0x7ac45a13, valor zero. Primeiro Reconciler `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383`, segundo Witness `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4`. Comparar a calldata integral com a revisão nova. Sem assinatura nesta etapa.
3. Após eventual operação manual, rodar `node automation/controlled/profile.cjs review.json HASH_DA_ROTACAO`. Exigir recibo, eventos, bloco canônico, finalidade e getters. Guardian e Reconciler preservados, Witness novo, Operator nulo, sequência 2, revisão 7, epochs 1, limites iguais, observações invalidadas e pausa mantida. Em divergência manter bloqueado. Não reautorizar Operator nem iniciar ciclo sem nova autorização independente.

## Evidência e reprodução

Node 24, dependências travadas do vault. No laboratório executar cada cenário com Anvil recém-iniciado em 127.0.0.1 porta 18676, sem fork, usando apenas contas descartáveis.

```sh
npm ci --prefix vault
node --test automation/test/*.test.cjs
node automation/fleet.cjs
node automation/watch.cjs hyperevm-mainnet
# Anvil local 99801
node automation/test/automatic.cjs --once
# Reiniciar com chain ID 99901
node automation/test/automatic.cjs --once --mainnet-lab
```

Para observação local recorrente acrescentar --watch ao observador e encerrar com Ctrl+C. Para margem zero substituir --once por --zero-audit. O comando sem modo executa o cenário acelerado. Nunca utilizar chave de carteira pública.

- 254 testes Node do aplicativo, automação de 124 para 148 incluindo RPC, total 402 aprovados. Dez suítes de navegador. 128 imagens idênticas à referência c93fac8 em 1920×1080, 1440×900, 768×1024 e 390×844, claro e escuro.
- Anvil com fontes sintéticas nos dois IDs Elysium. Seis pares acelerados por ambiente. Ciclo controlado em 140 segundos de cadeia, uma submissão de cada papel e sequência 2 para 3. Reinício, recibo atrasado, autorização vencida sem reenvio, emergência e auditoria de margem zero em 161 segundos. Workers locais com D1 e Durable Object, perfis anterior e posterior, sem escrita pública. Testes de índice local e reorganização.
- Manifesto SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d no [preview preservado](https://balanca-automation-preview.julenosinger.workers.dev/) em 37350201. Mercado sem registro nesse índice. Navegador de laboratório com exceção TLS para o proxy local. Sem extensão real. Recibos manuais históricos finalizados nos blocos 37272613 e 37272927. Simulação pública de attestPosition com Witness atual. Sem primeira observação vigente para simular reconcilePosition em rede.
- Rollback local pelo encerramento do observador. No Git, reverter primeiro a documentação e depois 2731cac com git revert na branch de desenvolvimento após verificar mudanças posteriores. Não houve publicação de Worker, alteração de D1, Secret, contrato, main ou produção. Nenhuma restauração de infraestrutura necessária.
