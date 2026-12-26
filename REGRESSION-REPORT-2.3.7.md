# PROMMX · regressões, publicação e recuperação

## Escopo e origem

- Repositório [julenosinger/BalancaProtocol](https://github.com/julenosinger/BalancaProtocol), sem renomear.
- Base [e99db442c18eb60379fb02ca8fa8034f9a51dd53](https://github.com/julenosinger/BalancaProtocol/commit/e99db442c18eb60379fb02ca8fa8034f9a51dd53) na feature/hackathon-readiness-2.3.6.
- Branch [feature/prommx-2.3.7-financial-activation](https://github.com/julenosinger/BalancaProtocol/tree/feature/prommx-2.3.7-financial-activation).
- Implementação [959f84a](https://github.com/julenosinger/BalancaProtocol/commit/959f84ad24f95182470929e7aae0605bd016d7bb) e [1a7b56d](https://github.com/julenosinger/BalancaProtocol/commit/1a7b56dec24139dd853232f75ef56e8cb723b1c2). O commit posterior de documentação não modifica o runtime.
- [GitHub Actions 51866908351](https://github.com/julenosinger/BalancaProtocol/actions/runs/51866908351) aprovado no código publicado, 10 jobs. A [execução anterior](https://github.com/julenosinger/BalancaProtocol/actions/runs/51866386398) também passou.

| Verificação | Origem | Release |
|---|---:|---:|
| Node aplicativo | 254 | 254 |
| Node automação | 790 | 836 |
| Total Node | 1.044 | 1.090 |
| Foundry V5 e participações | 59 | 62 |
| Execuções de fuzz | 1.536 | 1.792 |
| Chamadas de invariantes | 2.048 | 2.048 |
| Suítes de navegador | 10 | 10 |
| Comparações históricas | 128 | 128 |
| Cenários UX | 60 | 60 |

O teste visual repete o simulador histórico nos mesmos navegadores, com 128 pares idênticos. O site hospedado tem mudanças intencionais de marca e margem. Os 128 pares não certificam igualdade de pixels do site novo. Houve navegação pública nas seis abas de cada rede, verificação da largura em 390, 768 e 1.440 px, capturas em português no tema claro e System com preferência clara, além do tema escuro em inglês. O pacote contém 50 capturas, incluindo duas com adaptador de endereço sem chave para observar a proteção ao abrir o modal. A interface de assinatura e os dados técnicos preservam o texto revisado em inglês. Os testes EIP-1193 de Rabby e MetaMask são adaptadores. Não ocorreu assinatura em extensões reais do proprietário.

## Cobertura e falhas encontradas

- As 46 novas verificações Node incluem planos, domínio, elegibilidade, precisão, carteira, token, nonce, aprovação, identidade e troca de rede, divergência, assinatura do Operator restrita, sessão duplicada, recuperação, finalidade, reorg e crédito posterior no ledger. Os três novos testes Foundry exercitam segregação, recuperação de perda e conservação no vault experimental. Não houve edição dos contratos de implantação.
- O ambiente inicial precisou de Chromium compatível, parâmetros de proxy e dependências locais. Os testes de origem foram repetidos até obter o resultado integral sem remover asserções. Os testes públicos agora escolhem o Preview isolado pela variável PROMMX_PREVIEW. As verificações de hashes anteriores continuam válidas nas suas branches.
- O cenário Testnet de compra indicativa aguardava um ask inexistente. A nova projeção oferece um valor de referência somente sob observações compatíveis e recentes, marca profundidade insuficiente e preserva os caminhos financeiros. O fluxo público de analytics voltou a completar os intervalos 1h, 6h e 24h.
- O RPC de eventos Mainnet falhou intermitentemente. O leitor usa PublicNode e pode reiniciar a janela no RPC da Kinetiq em falha de transporte. Escopo, finalidade, bloco e eventos continuam obrigatórios. Houve HTTP 503 e RPC indisponível na Testnet, com recuperação em leituras posteriores. Não se certifica disponibilidade ininterrupta. A amostra da Mainnet do CoinGecko não retornou referência válida.
- Os testes locais de risco financeiro foram feitos com dados explícitos de teste. Só o [registro da fase](automation/evidence/phase237.json) e as capturas do Preview representam observações públicas. Nenhuma liquidação ou autorização de movimentação foi inferida de dados de teste.

## Publicação com privilégio mínimo

O Preview de origem balanca-automation-preview permaneceu na versão 51, ID 52485073-819c-4bf2-834b-26fca846047a. A janela de observação segue de 25/12/2026 01:05 UTC até 28/12/2026 01:05 UTC, sem certificação antecipada.

O Preview prommx-237-preview recebeu a versão 6, ID 2840f679-7446-4a6d-bd64-01ddfb719212. SHA-256 do bundle 9342a1c6a382edb6cca9628bcdf09fba48f3b819a9c1f7f5c11cb58799deeb53. Dez recursos conferidos byte a byte por SHA-256. O registro reúne os hashes, os blocos e os identificadores de serviço.

A revisão automática inicial recusou o acesso direto ao banco e aos serviços compartilhados do endereço original. Após autorização expressa do proprietário, o Preview publicado recebeu apenas 13 bindings de serviço e uma variável de escopo. São oito V5Read, dois V5Coordinator e três fontes de leitura. Não há acesso SQL direto, Secrets, executor financeiro ou cron próprio. A interface consulta o arquivo financeiro pelos serviços existentes e delega apenas o fluxo de provas públicas. Em testes reais os POSTs em /api/journal, /api/v5/permit e /api/protocol receberam HTTP 403. O POST de carteira serve para leitura de saldos. Não há mudança de política ou permissão nos serviços de origem.

## Reprodução

Usar Node 24, solc 0.8.30, Foundry, os lockfiles existentes, Playwright 1.57, Chromium, Pillow e a configuração do [workflow](.github/workflows/v5-fee-evidence.yml). Definir CHROME e NODE_PATH conforme o ambiente. A rotina pública de cotação usa o serviço de provas, sem assinar transações.

```sh
npm ci --prefix vault
export PROMMX_PREVIEW=1
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test --use 0.8.30)
(cd automation/participation235 && forge test --use 0.8.30)
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/prommx-preview.mjs
sha256sum /tmp/prommx-preview.mjs
node automation/test/route237.public.cjs
node automation/test/prommx237.public.cjs /tmp/prommx-read
node automation/test/margin237.browser.cjs /tmp/prommx-adapter
node automation/test/analytics236.public.cjs
node automation/test/continuous235a.public.cjs mainnet buy 1000000000000000 PublicNode
node automation/test/continuous235a.public.cjs mainnet sell 1000000000000000 PublicNode
node automation/v5/build237.cjs /tmp/prommx-private-build
```

Os testes de navegação refletem o estado observado. O teste de bloqueio por ausência de registro deve ser revisado quando houver registro real. A observação dinâmica pode mudar com outros traders, preços e disponibilidade de provedores.

## Rollback

1. Registrar a versão, os hashes e os envios locais em andamento. Não limpar o armazenamento do navegador.
2. No Cloudflare, em Workers & Pages → prommx-237-preview → Deployments, reverter somente esse serviço para a versão isolada 5, ID 67c3cd0c-3b85-4d8c-b32e-f27f9e90d95b, após verificar o conjunto de bindings e o escopo PUBLIC_PROOFS_ONLY. Para suspender totalmente a prévia, desabilitar somente o endereço isolado. A versão original 51 não requer republicação.
3. Confirmar que não há D1, Secrets ou cron no endereço novo. Repetir os três testes de recusa, as leituras de conta e a navegação. Manter a branch de origem, main, produção e observação de 72 horas intactas.
4. Se houver suspeita operacional, interromper novas ações e conferir hash, nonce, recibo e extrato antes de qualquer intervenção. Acionar a parada ou revogar permissões apenas pelo responsável autorizado. Uma reversão de código não desfaz uma transação finalizada nem revoga assinaturas válidas já emitidas.
