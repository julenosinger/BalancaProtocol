# Fase 1.3 · Monitor de RPC e inventário

20 de dezembro de 2026. Base 78d73c2, código 9d00a8e0eee9066b8e50f8e7b076e6de106d939a. [Monitor JSON](https://balanca-automation-testnet.julenosinger.workers.dev/multichain) · [Coordenador](https://balanca-automation-testnet.julenosinger.workers.dev/status) · [Evidências](automation/evidence/phase13.json).

## Operação

O coordenador de Testnet é o único Worker atualizado. O agendamento existente de cinco minutos prioriza o ciclo de segurança e despacha coletas independentes por rede em instâncias isoladas da classe MarketCycle existente. Não houve nova classe, migração, rota de assinatura, mudança de contrato, frontend, signatário ou autorização. A coleta respeita o controle D1 de emergência antes de iniciar. O GET público lê resultados históricos, sem acionar o provedor. Não use o conteúdo para assinar. A resposta tem cache de 30 s. Conferir at, error, failures e next. Uma rede com falha não invalida as demais.

O Secret existente foi herdado por referência. Somente a comparação Testnet o utiliza. O perfil Mainnet aceita exclusivamente ALCHEMY_MAINNET_API_KEY e continua público sem essa configuração. Não copiar a chave Testnet. Os quatro outros perfis consultam os endpoints públicos cadastrados. HyperEVM L1Read é uma observação externa à Elysium. Não existe deployment V4 atribuído à Mainnet. A consulta de metadados HyperCore identifica o índice de HYPE em cada ambiente. Nenhuma posição de terceiros é importada.

A Alchemy é o primário candidato do monitor paralelo. O ciclo de simulação dos signatários mantém o caminho anterior. A ferramenta exige rede, estado e bytecode compatíveis no mesmo bloco, reconfirma os cabeçalhos e verifica a âncora comum de finalidade. O bloco do estado recente pode ainda não estar finalizado. Em 408, 502, 503 ou 504 após admissão, o fallback refaz a leitura inteira no RPC público. Falha de admissão, 429, divergência ou reorg não permitem promoção silenciosa. Sem reenvio financeiro. Janela externa inferior a 15 s, adiantamento máximo de 1,5 s e validade contratual máxima de 300 s.

A fila agrega leituras, deduplica chamadas simultâneas e limita os envelopes concorrentes da Alchemy a um. O cache de código fica restrito ao provedor, método, parâmetros, bloco e execução. Nenhum cache de autorização. Reserva conservadora antes da consulta, teto de 1200 CU estimadas e 24 envelopes HTTP por amostra, 600000 CU estimadas por dia UTC por perfil autenticado. Em falha, respeita Retry-After e aplica espera progressiva entre coletas. O [WebSocket Testnet](https://www.alchemy.com/rpc/elysium-testnet) aguarda um newHeads na primeira amostra do dia e fecha. O evento só antecipa a validação HTTP. O tempo de espera é limitado mesmo se o canal falhar.

Estimativa pela [tabela padrão EVM da Alchemy](https://www.alchemy.com/docs/reference/compute-unit-costs). Contagem por método tentado incluindo membros de lote, eth_chainId 0, eth_call 26, demais métodos HTTP usados 20. Não inclui tráfego do WebSocket, outros clientes do app ou ajustes específicos de rede. O faturamento efetivo deve ser conferido no painel Alchemy. Na primeira amostra, 622 CU × 288 coletas/dia × 30 dias resultariam em 5.374.080 CU HTTP se o padrão se mantivesse. O teto interno não representa a franquia da conta.

## Validação e recuperação

- 413 testes Node passaram, 254 do aplicativo e 159 da automação. Executar com Node 24 e dependências do vault instaladas usando `node --test *.test.cjs vault/replay.test.cjs automation/test/*.test.cjs`. Onze novos testes sobre escopo, cache, orçamento, cooldown, falhas, controle de agenda, transporte, WebSocket e isolamento. Dez scripts *.browser.py concluídos com código zero. Comparação visual com referência c93fac8 e fixtures congeladas, 128 imagens sem diferenças. Não houve teste com extensão real.
- Os builds padrão e pós-rotação passaram em workerd local com D1 temporário, três módulos, alarme, proteção contra duplicação e parada de emergência. Em Anvil isolado nos IDs 99801 e 99901 o ciclo único levou 140 segundos de cadeia cada, uma submissão por papel e sequência 2 para 3. Fontes sintéticas. O teste inclui reinício, resposta perdida, recibo atrasado e ausência de reenvio após expiração. A renovação contínua de observações permanece em preparação. Nenhum executor público ativado.
- A primeira amostra remota em 23:50 UTC registrou MATCH no bloco 37352992, âncora 37352655, 17/17 envelopes HTTP 2xx, WebSocket NEW_HEAD e 622 CU estimadas. A leitura do mesmo estado V4 levou 619 ms pela Alchemy e 9853 ms no RPC oficial, incluindo filas e verificações. A coleta completa durou 16318 ms. Não equivale à idade de cada evidência. Elysium Mainnet teve limitação RPC. Arc e HyperEVM falharam no transporte. Reproduzimos em Miniflare a rejeição de redirect error antes do fetch e substituímos a opção somente no backend por manual com rejeição explícita de redirecionamentos. A coleta independente por CLI passou nas seis redes.
- Versão inicial de ensaio e4177585-7181-486b-9231-f5bb91dae8a5. Versão corrigida 74646a26-7f8c-422e-9161-4428bbf62ee3. O conteúdo remoto contém o módulo compilado SHA-256 f685dc5223803effa29deb027521917acbf91db9798b462c3973baa5019ad2ee. Para reproduzir, executar `node automation/build.cjs ../build13check` e conferir coordinator.mjs. O D1 permaneceu stopped=1, emergency_stop=0, geração 1. Os dois signatários continuam sem workers.dev ou previews de versão. A auditoria administrativa permanece parcial.
- Rollback pelo Dashboard Cloudflare, Workers & Pages, balanca-automation-testnet, Deployments. Confirmar que não houve alteração posterior, verificar bindings e Secret por nome e restaurar d31acf84-c1a9-481c-bd9f-e5f930ea81fc, versão anterior que já possuía o Secret. Conferir controles de escrita, cron, D1 e /status. Não alterar os dois signatários, não apagar dados. Para reverter o Git usar git revert dos commits desta fase em ordem inversa.

## Rotação pendente

Simulação somente leitura via RPC público após a validação autenticada. Bloco 37353081 em 20/12/2026 20:50:55 BRT. Nonce confirmado e pendente 10, gas 110221, preço 100000000 wei, custo estimado 0,0000110221 HYPE. Retorno 0x sem reversão. Sem ordens abertas. Mercado pausado, posição e margem zero, mínimo 10 USDC, sem crédito. Calldata completa no campo rotation.transaction.data das evidências.

Antes de qualquer assinatura manual, renovar com `node automation/rotation.cjs --simulate-testnet > review.json` e seguir a [ficha de revisão](MULTICHAIN-1.2.md). Aprovação exclusiva da Treasury para rotateObserver com Reconciler primeiro e novo Witness depois. Valor zero. Preservar Guardian e limites, revogar Operator, sequência 1 para 2, revisão 6 para 7, epochs 1, primeira observação limpa e pausa mantida. Conferir recibo, eventos, finalidade e getters com `node automation/controlled/profile.cjs review.json HASH_DA_ROTACAO`. O ciclo automático precisa de autorização independente.

## Segunda coleta real · 23:55 UTC

Perfil | Resultado no Worker | Bloco de referência
---|---|---:
Elysium Testnet | MATCH, Alchemy e RPC oficial | 37353635
HyperEVM Testnet | Rede e L1Read HYPE | 72798654
Arc Testnet | Rede e contratos | 78405999
Elysium Mainnet | RPC_THROTTLED | indisponível
HyperEVM Mainnet | Rede e contratos, L1Read limitado | 54446258
Arc Mainnet | Rede e contratos | 37435540

Na versão corrigida houve quatro coletas completas, uma parcial e uma indisponível. As falhas seletivas não impediram a recuperação das demais. O backoff persiste na instância de cada rede. A consulta Node independente das seis redes está separada no JSON. Não usamos essas leituras para preencher lacunas do Worker.

A segunda comparação de estado levou 266 ms na Alchemy e 9768 ms no RPC público. A coleta levou 15878 ms e a âncora comum continuou em 37352655. Em duas amostras, 2/2 comparações V4 passaram e 34/34 envelopes HTTP autenticados retornaram 2xx. Foram 1244 CU HTTP estimadas. As latências incluem agrupamento e espera local de cada provedor. Não representam o tempo de uma requisição isolada nem uma garantia de disponibilidade. O fallback foi testado por injeção local, sem provocar falhas públicas. Nenhuma capacidade de escrita foi promovida. Falta credencial independente para o candidato Elysium Mainnet.
