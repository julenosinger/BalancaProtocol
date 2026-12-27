# PROMMX 2.3.9 · Validação integrada da Mainnet e recuperação

**Ponto de controle em 27/12/2026. Ordem de venda recusada antes da transmissão. Compra sem assinatura. Não liberar o Swap público com base neste registro.** Rede Elysium 99901. O endereço de destino prommx-swap.julenosinger.workers.dev não recebeu um deploy de demonstração.

## Código e serviços

Base [8bd1ac9](https://github.com/julenosinger/BalancaProtocol/commit/8bd1ac93adb85a3b0a97a8fa97085feab3ee7d0a). A [revisão 69f6c7c](https://github.com/julenosinger/BalancaProtocol/commit/69f6c7c3b1d209d68af9667dc124d819cbe8e0ba) inclui a distinção de leituras ausentes, cache anterior, falhas de contexto e identidade de conta e ordens. O [registro de finalidade](https://github.com/julenosinger/BalancaProtocol/commit/f5398f3cc71aeb875a0c0ecc5548bb24027257a7) também compara a expiração da última venda com o bloco canônico comum. O pacote de recuperação inclui a árvore pública inteira no SHA de COMMIT.txt. A lógica de custódia e os fontes do executor permanecem na área privada do titular.

O fluxo autenticado da Cloudflare utilizou Service Bindings e fila SQLite persistente. O código dos serviços instalados foi comparado módulo por módulo. O disparo limitado ocorreu uma vez. Sem Cron, sem chaves no navegador ou no GitHub. Os signatários e os contratos permaneceram nas versões existentes. A interface original foi reconstruída e o SHA-256 conferiu com a compilação candidata, `f6660ce6ed670bd9d453e81dfbc14c7a2bf2275dc127ba910bb08a62957c87ca`. Não houve publicação pública da rota.

| Serviço privado | Versão da execução | Função |
|---|---|---|
| Verificador | 31174daf-2956-4fa5-a55c-5c476095e3c5 | Validação da compra e passagem autenticada |
| Executor | b74b56c0-ef0b-4880-b287-934912071ffd | Execução limitada dos testes |
| Validação de venda | 9cfb434a-aee1-4c4f-9e33-a335b3635beb | Uma assinatura de intent |
| Validação de compra | 97aa07d2-3089-4f8d-802a-2ff100414a43 | Sem assinatura |
| Executor de medição | 79d7e2f1-a8a3-4c18-bc56-4cdc6e66d3e1 | Leitura restrita sem Secret da carteira |
| Verificador de medição | 084672c9-75a4-4ab5-b99f-e8988fe95e7f | Uma medição com o mesmo intent |

## Evidência financeira

A [verificação por dois provedores](https://github.com/julenosinger/BalancaProtocol/actions/runs/52120148629) registrou o bloco 32.364.127. O executor tinha 0,004 HYPE e nonce 0/0. A vendedora tinha 0,0028 WHYPE e a mesma allowance, nonce 2/2. A compradora tinha 0,24 USDC e a mesma allowance, nonce 1/1. Os nonces do Settlement eram zero. O bloco finalizado 32.360.884 ainda precedia a expiração do último intent de venda. Consulte mainnet.json para valores brutos, taxas, blocos e hashes dos comprovantes preparatórios.

| Preparação existente | Bloco | Recibo |
|---|---:|---|
| Gas do executor | 32123649 | [0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d](https://elysium.kinetiq.xyz/tx/0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d) |
| HYPE da vendedora | 32123788 | [0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6](https://elysium.kinetiq.xyz/tx/0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6) |
| Gas da compradora | 32123980 | [0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a](https://elysium.kinetiq.xyz/tx/0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a) |
| USDC da compradora | 32124142 | [0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec](https://elysium.kinetiq.xyz/tx/0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec) |
| Wrap | 32129791 | [0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2](https://elysium.kinetiq.xyz/tx/0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2) |
| Aprovação de venda | 32129814 | [0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1](https://elysium.kinetiq.xyz/tx/0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1) |
| Aprovação de compra | 32129802 | [0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896](https://elysium.kinetiq.xyz/tx/0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896) |

A liquidação de 0,002 WHYPE passou pela assinatura da vendedora e por quatro provas. A operação parou em GAS_CAP antes da assinatura de transação. Sem hash de swap, inclusão, finalidade, lançamento em Activity ou custo de gas. Nenhum débito para a compra. Nenhuma movimentação de reservas, margem ou Treasury por esta execução.

A medição adicional usou o mesmo intent ainda válido. PublicNode e dRPC estimaram 1.228.899 unidades. Nenhum retorno passou na chamada limitada a 1.200.000. A estimativa excedeu o limite em 28.899. A margem de segurança de 15% requer 1.413.234 unidades. Os dados identificam o bloqueio do orçamento de gas. Não determinam o consumo de um recibo futuro. O teto de unidades só pode mudar com autorização específica, mesmo que o custo em HYPE não aumente. A política dinâmica ainda não tem demonstração econômica por receitas liquidadas.

## Falhas de origem e latência

O fluxo registrou timeout em leitura concorrente, HTTP 429 da Kinetiq e rejeição de lote por dRPC. A integração limitou concorrência por fonte, usou PublicNode e dRPC e separou leituras sem lote. Nenhuma escrita tem failover. A consulta inicial de compra recebeu UNVERIFIED_ACCOUNT no Witness. A versão instalada usa um mesmo código para identificação divergente e observação ausente. A conferência adicional de conta, margem, ordens e leituras independentes precedeu uma coleta bem-sucedida. As duas recusas mais antigas carecem de telemetria para atribuir origem exata. Não há garantia de eliminação da intermitência.

Percentis por posto mais próximo em ms. A amostra de saldo é de consulta sequencial por carteira no runner. O preço V5 frio exclui o tempo de interface. As duas coletas válidas do verificador não medem liquidação. Um dado isolado tem percentis iguais.

| Etapa | n | p50 | p95 | p99 | Falhas |
|---|---:|---:|---:|---:|---|
| Saldo e autorização | 3 | 879 | 1026 | 1026 | 0 |
| Preço indicativo V5 | 2 | 1722 | 1724 | 1724 | 0 |
| Provas prévias válidas | 2 | 7238 | 7355 | 7355 | 1 fora da amostra em 4039 ms |
| Provas no fluxo assinado | 1 | 6450 | 6450 | 6450 | Recusa de gas posterior |
| Admissão até provas da venda | 1 | 9495 | 9495 | 9495 | Sem envio |

Sem amostra financeira para cliques de revisão, resposta de extensão, transmissão, inclusão, finalidade, tempo total ou percentis de liquidação. A cotação fria e as provas excederam a meta.

## Regressões e restauração

[Suíte](https://github.com/julenosinger/BalancaProtocol/actions/runs/52118910716) com 1.261 testes Node aprovados, zero ignorados no job verify, 147 Foundry, 1.792 casos de fuzz e 4.096 chamadas de invariantes. O replay V4 recuperou 82 leituras do bloco 37.512.000. Os 60 controles locais de UX incluem quatro larguras. [Capturas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52118910716/artifacts/17979044234). Os testes privados de política e recuperação foram feitos em separado. Eles não certificam a liquidação.

O job legacy-read falhou em margin237, linha 27, que exige a mensagem de conta sem cadastro. O endpoint retornou registered=true, verified=true e mode=disabled. O teste complementar passou. O original foi preservado. Os cenários de cards, saldos, interface em dois idiomas, preview239, mercados e taxa passaram na última execução. O resultado agregado permanece vermelho.

Na recuperação, conferir a branch, o SHA e os arquivos do espaço privado. Usar Node 24, npm ci --prefix vault, node automation/v5/derive.cjs, Foundry com Solidity 0.8.30 e as etapas de .github/workflows/suite239.yml. Antes de qualquer uso financeiro, preservar os registros e a reserva da venda. Confirmar a expiração finalizada, os nonces, os códigos, saldos e allowances nos dois provedores. Impedir assinatura nova em qualquer estado incerto. Nunca retransmitir. Exigir simulação dupla com o limite assinado e verificar taxas e cobertura. Para interromper, fechar a entrada e conservar a reconciliação de hashes pendentes. Restaurar apenas versões privadas conhecidas sem alterar a base da fila e sem restaurar um disparo.

A auditoria profissional externa permanece pendente. O protocolo não está certificado para uso público ou para o evento por esta evidência.
