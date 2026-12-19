# Balança · Integração de mercado e segurança

Revisão de 19 de dezembro de 2026. Ambiente de Preview para validação pelo proprietário.

[Aplicativo](https://balanca-propamm-integration-preview.julenosinger.workers.dev/) · [Saúde do índice](https://balanca-propamm-integration-preview.julenosinger.workers.dev/api/protocol/health) · [ContractForge](https://feature-live-propamm-integra.contractv4.pages.dev/swap#workspace) · [Contratos fixados](https://github.com/julenosinger/BalancaProtocol/commit/9aaba131267ef8c6dd2ab2a25eb0438cf19d53c8)

Base `2b6f53719d6533bd2c023fb80f26ef45874732df`. Branch `feature/live-propamm-integration`. O segundo commit mantém os arquivos Solidity de `9aaba131`. O navegador e o Worker aceitam a compilação anterior e a atual por identidade, com comparação de ABI, fonte, configurações, argumentos, transação, recibo, endereço derivado, imutáveis e runtime. Nenhuma migração de saldo. Nenhum depósito ou swap público feito nesta entrega.

## Operação no Preview

1. Em Testnet ou Mainnet, selecione a mesma rede do assistente. Na engrenagem do cabeçalho, em **Protocol Settings → ContractForge · Verify deployed reserves**, importe o JSON exportado pelo passo 14 e pressione **Verify & refresh**. Os endereços da carteira pessoal e do Gateway não entram nas reservas.
2. Para recuperação em outro dispositivo, escolha **Register public market**. O manifesto inteiro contém dados públicos e é verificado pelo Worker no bloco finalizado antes da gravação. Em outro navegador use **Discover deployments**, escolha o endereço e pressione **Recover & verify**. O endereço permite recuperar mesmo fora dos 100 mais recentes. **Sync history** solicita mais uma página de backfill. A interface revalida a cadeia e os cursores. Não adicione chaves, dados de clientes ou credenciais ao arquivo.
3. O contrato inicia pausado. Revise papéis e limites, configure o mandato, retome o mercado e capitalize as reservas no assistente. Cada ação requer confirmação independente. O verificador deve fornecer uma referência independente. O reporter precisa de preço, profundidade, spread, volatilidade, slippage e funding atuais. **Market observations** permite preparar as duas transações. A validade de 30 segundos pode exigir nova observação após um atraso. Preços informados não constituem uma prova da exchange.
4. Em Trading, preencha direção, tamanho humano e trader. Revise o input máximo e o output mínimo. Se necessário, aprove apenas o input cotado. Uma autorização anterior insuficiente precisa ser zerada primeiro. A revisão de swap atualiza a cotação, simula os dados e exibe a chamada antes de abrir a carteira. Em cada operação confira rede, endereço e dados na própria carteira.
5. Após inclusão e finalidade, atualize o inventário. Em **Hyperliquid · Market, hedge and fills** use o operador para propor a quantidade. O mandato e a conta dedicada são distintos. Um IOC usa os lotes, os limites de preço, a posição e as ordens abertas observados. Na HyperEVM a carteira da conta dedicada pode revisar a chamada de CoreWriter. A representação Exchange API fica sem assinatura. Nenhum daemon possui autoridade para negociar.
6. **Reconcile fills** consulta o estado do cloid, o oid e os trades correspondentes. O painel só calcula residual e hedge ratio a partir da posição retornada pela Hyperliquid. A testemunha e o reconciliador precisam conferir os mesmos IDs, tamanho, taxas, funding e margem para atestar e reportar um IOC encerrado, inclusive com execução parcial. A UI recusa divergência entre a variação de posição e a quantidade executada. Um recibo EVM de CoreWriter não comprova execução no livro. Um caso ambíguo exige revisão antes de reenviar.

## Matriz de dados

| Área | Fonte real | Sem evidência |
| --- | --- | --- |
| Overview | Saldo contabilizado dos tokens, referência vigente, desvio do alvo e exposição absoluta | Estado de mercado sem preço ou sem implantação |
| Unified Balance | Custódia, reservas livres, comprometidas e alocadas separadas dos saldos pessoais | Sem soma dos mesmos fundos entre carteira, Vault, Gateway e HyperCore |
| Liquidity | Ledger, taxas em custódia e séries de snapshots finalizados | Sem interpolar séries sintéticas |
| Trading | ABI verificada, cotação, allowance, simulação, revisão em carteira | Uma simulação não envia transação |
| Risk | Limites contratuais, conta de hedge, margem e posição da Info API, relatórios segregados | Sem hedge ratio estimado por ordem enviada |
| Activity | Logs recentes, páginas do D1, ordens e fills retornados pela exchange | Ausência de histórico identificada |
| Simulation | Estratégia, P&L artificial, rotas em papel, snapshots e Hedge Center | Laboratório separado, sem inclusão financeira |

Os gráficos reais medem NAV das reservas sem taxas, desvio de inventário e saldo de taxas em custódia. O NAV inclui aportes e retiradas. O P&L realizado mostrado é a soma dos fechamentos devolvidos pela janela de fills, excluindo taxas e funding. O não realizado vem da posição aberta. O histórico da exchange tem limites de retenção e paginação. Não foi reconstruído um P&L líquido vitalício ou ajustado por aportes. Cada leitura do painel exibe a hora da observação. Após o refresh, a carteira precisa validar a operação novamente.

| Redes | Par e capacidades |
| --- | --- |
| Elysium 99801 e 99901 | WHYPE e USDC registrados. Consulta Hyperliquid externa e rotulada. EL1Read e ElysiumCoreWriter continuam sem ABI e endereço oficiais confirmados nesta revisão. |
| HyperEVM 998 e 999 | WHYPE canônico e USDC. L1Read de marca e oráculo, Info API, revisão de CoreWriter e fills. Conta habilitada, margem e mercado são necessários. |
| Arc 5042002 e 5042 | USDC de seis decimais e base configurada pelo proprietário. Não há mapeamento automático de qualquer token-base para um perp da Hyperliquid. |

Referências oficiais [WHYPE](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/wrapped-hype), [HyperCore e CoreWriter](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore), [Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) e [perpétuos](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals).

## Indexação e diário

O Worker separado `balanca-propamm-integration-preview` usa o banco `balanca-propamm-index-preview`, binding DB. A cada cinco minutos o processo escolhe um mercado por ordem de atualização. A frequência por mercado diminui com o número de registros. Registro e atualização manual usam POST da mesma origem. A descoberta pública usa GET /api/protocol?network=hyperevm-testnet e o parâmetro address. A verificação operacional inicial retornou zero mercados nas seis redes.

O índice usa um cursor por rede, mercado e contrato. Cada lote tem até 2.000 blocos e encolhe diante de limites do provedor. A chave de evento usa mercado, contrato, hash e logIndex. Escritas condicionais por versão evitam que duas leituras concorrentes avancem o cursor. Um hash órfão descarta a série afetada e inicia replay desde a implantação. Antes do snapshot, o Worker relê a criação canônica, o código e a solvência. Os eventos incluem Capital, Swap, Observation, HedgeRequested, Mandate, Proposed, Report, Settlement e alterações de permissões. Os gráficos usam snapshots coletados a partir da indexação. Logs anteriores são recuperados pelo backfill. É necessário RPC que sirva blocos históricos e finalidade. Não há fallback temporal para fundos.

O diário autenticado guarda âncora obtida pelo servidor, identidade, versão e histórico por proprietário e rede. Finalização ou falha definitiva precisa de recibos finalizados posteriores à âncora e das respectivas provas de transferência. Uma rejeição alegada pelo cliente conserva a exclusão de duplicidade. Se não houver hash verificável a indisponibilidade pode persistir. Recuperar evidência antes de iniciar outra operação. O bloqueio de revisão do navegador é local. Nunca considere múltiplas abas, provedores de carteira ou dispositivos uma transação atômica.

## Segurança e validação executada

- Vault verifica as duas pontas das transferências e mantém saldo livre, comprometido, margem reservada, taxas e doações excedentes separados. Rotação protegida por pausa e atraso de dois dias, ou sete dias com administrador de recuperação e aprovação do guardian. Alteração de papel invalida a época do operador.
- AMM usa limite bruto do mercado, faixa de inventário, desvio ante o alvo e volume diário. Não há limite on-chain agregado entre implantações independentes. O mandato aplica limites de posição, residual, margem e volume diário. Um relatório exige consenso de duas identidades, sequência, evidência única e validade de cinco minutos. Colusão ou comprometimento dos dois observadores continua sendo risco. O contrato não valida uma prova criptográfica da Hyperliquid.
- Slither com solc 0.8.30, Paris, via IR. Em BalancaAMM e dependências foram 46 achados. Um alto de XOR em Math.mulDiv e nove médios de divisão em Math.mulDiv e invMod são aritmética intencional do OpenZeppelin. Três médios de igualdade exata verificam a janela diária e a transferência integral. Dois médios em quote exigem atenção à precisão de preço inteiro e ao arredondamento pró-reserva. Os seis baixos de tempo e dois de eventos ficam para revisão operacional. HedgeMandate teve três baixos de timestamp. Os achados não equivalem a certificação externa.
- Antes, 184 testes Node aprovados. Depois, 188. Os seis scripts Python existentes, trading.browser.js no Anvil, vault/verify.cjs e vault/local.cjs passaram. O novo teste de navegador percorreu 36 combinações públicas de rede e aba, manifesto inválido, tela móvel e retorno à simulação. Em Anvil, 32 sequências de swaps, callbacks, divergência de cotações, limites, relatórios, rotações e isolamento. Em SQLite, concorrência, claims falsos, reorg, idempotência e replay. A integração com o ContractForge verificou 49 unidades de estoque depois da venda de uma das 50 unidades.
- O provisionamento remoto usou o Worker de Preview e o D1 isolado. Nenhum mercado artificial foi gravado. Não foi executado um hedge real. A aceitação do hackathon e a operação com capital permanecem pendentes de interfaces Elysium verificáveis, assinaturas e ensaio financeiro autorizado.

## Reprodução sem credenciais

Com Node 24, Python com Playwright e Chromium, Foundry e as dependências fixadas em vault, execute na raiz.

```sh
npm ci --prefix vault
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-preview.mjs
node --test *.test.cjs
node worker/local-check.cjs
node vault/verify.cjs
python live.browser.py
PREVIEW=https://balanca-propamm-integration-preview.julenosinger.workers.dev python live.browser.py
for suite in environments execution hardening multi reserve unified
do
  python "$suite.browser.py"
done
```

Use um Anvil local com chain ID 99801 na porta 18914 para `node vault/local.cjs`. O teste de trading requer instância separada na porta 18547, Playwright Node e a captura de código do livro de testes original. O teste do diário em SQLite usa assinaturas efêmeras apenas no laboratório local. O esquema reproduzível do banco está em `worker/schema.sql`. Não apontar testes para o diário de produção.
