# Revisão e encaminhamento à carteira

Base b83638d em fix/position-reconciliation-resilience. [Preview isolado](https://balanca-wallet-review-preview.julenosinger.workers.dev/) com D1 novo e vazio. Para rollback, voltar ao [preview anterior](https://balanca-position-preview.julenosinger.workers.dev/). O armazenamento local é por origem. Nunca usar a troca de URL para repetir um envio incerto. Conferir antes a carteira, o recibo canônico e o estado do contrato.

## Diagnóstico e escopo

No replay Chromium da base, com manifesto original e provider controlado, a confirmação síncrona encerrava o diálogo antes de guard(true). No Witness ainda faltavam a releitura de época, papéis, observação, sequência, bloco, simulação e conta Hyperliquid, seguidas da checagem de signatário e validade. Avançar o relógio 17 s na confirmação produziu Review expired e zero envios. Com evidência vigente e rejeição controlada, o provider recebeu exatamente um pedido 1.309 s após a resposta, com erro no app em 1.318 s. O tempo de interação foi automatizado. Não há um log da extensão do proprietário. Não é possível atribuir o segundo incidente a perda de ativação, extensão, RPC ou vencimento.

A revisão agora usa dialog.showModal não bloqueante, texto sem HTML de origem externa, foco inicial seguro, Escape antes do envio e validação de vencimento no clique. A revisão V4 usa o menor prazo do bloco e das fontes aplicáveis. Reconciler também respeita o limite inclusivo em segundos do contrato. A ação Refresh evidence solta a trava da intenção anterior e prepara outra proposta V4, sem repetir confirmação. O nonce pendente é uma referência para recuperação, lido em paralelo à simulação. A carteira continua escolhendo o nonce nas operações comuns. Se ele mudar, a recuperação estrita pode exigir investigação manual.

A interface distingue a checagem final, a chamada ao provider, a resposta e a verificação do recibo. Um provider que recebeu o pedido pode não ter aberto a extensão. O alerta após 45 s não abandona a promessa nem autoriza reenvio. Uma resposta tardia ainda é acompanhada. Um pedido indefinidamente pendente pode exigir reconexão após conferir o histórico. A validade local é checada antes do encaminhamento. O app não controla o tempo de decisão dentro de uma extensão. Em caso de latência persistente, medir o custo por fonte e otimizar as leituras em paralelo sem estender 15 s ou 300 s.

## Operações

- Vault e Risk usam a mesma revisão para aprovações, swaps, observações de preço, suspensão de crédito, posição, margem, proposta, IOC, falha e fills. A publicação de metadados usa confirmação simples.
- Trading legado mantém a prévia e revê a calldata final de aprovação, venda, compra e cancelamento. Seu histórico acompanha inclusão. Circle mantém o journal e a verificação de liquidação para aprovações, depósitos e autorização de burn. O login de journal mostra a mensagem. A mudança de rede informa também a possível adição. As confirmações de automação em Simulation continuam exclusivamente de papel.
- Os fluxos fora do Vault conservam seus prazos e históricos específicos. A renovação integrada é do Vault. Para Gateway e Trading, gerar outra prévia se expirar. Não foram criadas operações administrativas, saques ou autorizações novas.
- Em V4, uma intenção bloqueada sem hash pode pedir o hash do histórico. A recuperação compara rede, nonce, origem, destino, valor e calldata antes da consulta do recibo. Não libera transação desconhecida. Para ordens legadas sem hash, o bloqueio requer verificação manual. Se o Witness já estiver registrado, usar Compare sources em vez de repetir o envio. O hash isolado não comprova reconciliação.

## Roteiro

1. Escolher Elysium Testnet, abrir Protocol Settings → ContractForge, selecionar o manifesto original e usar Verify & refresh. Confirmar mercado pausado, endereços e conta dedicada.
2. Com Guardian/Witness, abrir Risk → Absolute position and margin → Compare sources. Conferir conta, posição, margem e ordens. Abrir Witness · observe position. A primeira fonte é Hyperliquid Info. Conferir o destino HedgeMandate, signatário, rede e parâmetros. Usar Refresh evidence se necessário. Cancel encerra sem assinar.
3. Somente se autorizado, usar Confirm in wallet e conferir os dados na extensão. Se não abrir, ler o estado, conferir solicitações pendentes e histórico. Não repetir se o resultado for incerto.
4. Após inclusão canônica e leitura de first, mudar para o Reconciler distinto. Compare sources recupera o registro. Usar Reconciler · confirm position dentro dos 300 s da observação inicial, conferindo posição coincidente, bloco posterior HyperEVM externo e menor margem. Revisar e autorizar separadamente. Conferir evento, sequência, margem e validade com nova leitura. Manter o mercado pausado.

## Reprodução

Executar com dependências do diretório vault instaladas, Chromium e Playwright. Definir BALANCA_MANIFEST e RPC_CAPTURE para o export e a captura privada de replay. Esses arquivos não estão no Git.

- node --test *.test.cjs vault/replay.test.cjs
- node worker/local-check.cjs
- Executar cada *.browser.py com Python e CHROME apontando para Chromium.
- node vault/reconciliation-local.cjs com Anvil descartável, chain 99801, loopback 18674. Para trading.browser.js usar outra instância na porta 18547, runtime validado, ethers 5, solc e Playwright.
- node vault/bundle-reader.cjs e node worker/build.cjs. Verificar o SHA-256 do stdout do build.
- LIVE_READ=1 PREVIEW=https://balanca-wallet-review-preview.julenosinger.workers.dev/ python vault/position-public.py

## Evidências em 20/12/2026

- Base 251/251 e 9 suítes de navegador. Depois 254/254 e 10 suítes, com D1 local, sintaxe JS/Python, build e diff check. Um teste inicialmente tentou clicar atrás do novo alerta crítico de manifesto inválido. A suíte passou após fechar o alerta e verificar o retorno à página. O diagnóstico público também passou a esperar um seletor em vez de usar avaliação de string bloqueada pela CSP. Política CSP preservada.
- Provider injetado controlado. Replay verificou zero pedidos em expiração e renovação cancelada, um pedido rejeitado e mais um com resultado desconhecido. Total permaneceu dois após nova tentativa bloqueada e recibo atrasado. A suíte da revisão testou 4001, -32002, erro de saldo, hash ausente, atraso após timeout controlado, clique repetido, troca de provider, Escape e cópia nos temas claro e escuro em 375, 768 e 1440 px.
- Anvil com dois signatários e fontes sintéticas. attestPosition no bloco 8, reconcilePosition no 11. Margem e posição zero, marginFresh, marginDeficit e riskBreach verdadeiros, mercado pausado. Trading com provider controlado ligado ao Anvil passou com cinco envios locais, incluindo taxas, execução parcial e devolução.
- Testnet 99801, export SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d. Verificação no bloco 37269131 às 12h55m30s UTC em 32,41 s. Mercado pausado e vínculos conferidos. Compare sources em 17,84 s, com coleta posterior das evidências. Info e L1Read externo concordaram em 0 HYPE e 0 USD livres. Witness em 10,63 s incluindo capturas e cancelamento. Gas estimado 251890. Revisão exibida com 10 s restantes. As imagens [Dark](evidence/dark.png) e [Light](evidence/light.png) mostram a mesma operação. Chromium de laboratório usou exceção TLS no teste público atrás do proxy, sem alteração na aplicação. A carteira simulada só devolvia identidade e rede. Sem teste de extensão real ou assinatura pública.
- Build Worker 2544345 bytes, SHA-256 9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20, comparado com o módulo recuperado da Cloudflare. Main, Solidity e bancos anteriores preservados.
