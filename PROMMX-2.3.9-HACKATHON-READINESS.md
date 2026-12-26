# PROMMX 2.3.9 · Avaliação para a banca

**HACKATHON READY — não concedida.** O produto pode demonstrar a consulta pública e a revisão econômica indicativa. Não convidar avaliadores a transferir fundos ou a autorizar um contrato novo.

## Acesso ao ambiente isolado

- [Mainnet em inglês](https://prommx-239-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) · [Português](https://prommx-239-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/overview)
- [Testnet em inglês](https://prommx-239-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview) · [Português](https://prommx-239-preview.julenosinger.workers.dev/?v5=99801&lang=pt#testnet/overview)
- [Estado da rota](https://prommx-239-preview.julenosinger.workers.dev/api/intent/status)

## Roteiro para avaliação

1. Abrir em navegador novo sem conectar a Treasury. Verificar o inglês padrão e as seis abas. Português fica em Settings. Conferir os dados da rede e os horários antes de interpretar os indicadores.
2. Na rede escolhida, abrir o painel Swap. Para consulta de saldos, conectar somente uma carteira de leitura ou a própria carteira na rede correta. Uma venda usa WHYPE, uma compra usa USDC. HYPE nativo seria necessário para aprovar ou cancelar em uma versão financeira ativa. Nenhuma dessas transações é necessária para consultar o Preview.
3. Informar uma quantidade, verificar o sentido, o livro e a taxa indicativa. Em Review, observar o destinatário e a identificação de revisão sem execução. Não deve surgir assinatura, aprovação ou envio pelo intent. Não enviar fundos para endereços do laboratório.
4. Conferir Activity na mesma rede. O teste de laboratório não cria atividade pública. Para demonstrar a liquidação isolada, usar os [resultados do navegador](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198288) e os [resultados do fork](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897680). Os resultados locais não podem ser apresentados a jurados como volume real.

## Critérios

| Classe | Situação | Evidência ou pendência |
|---|---|---|
| A · Structural implementation verified | Verificada no escopo isolado | Modal de revisão, carteira de teste, assinatura, HTTP, fila, coordenador, quatro papéis isolados, V5 e conferência contábil. Venda em fork com provas de produção. A variante financeira pública está bloqueada |
| B · Ready for authorized deployment | Pendente | Auditoria independente, configuração dos endereços, orçamento atualizado, operador de gas, fonte econômica, duas fontes RPC qualificadas, segurança operacional e prontidão Testnet |
| C · Financial execution verified | Pendente | Sem hashes de swaps públicos, finalidade ou reconciliação pública nas duas direções |
| D · Hackathon ready | Não concedida | Classes B e C, extensões reais, confiabilidade das fontes, estabilidade da nova infraestrutura, desempenho público e execução com carteira comum |

O uso permissionless decorre do verificador sem lista de traders e das provas públicas. Ainda não há serviço de execução financiado disponível para qualquer carteira. A interface preserva os dados e o painel de risco. A coleta de margem cruza Hyperliquid Info com HyperEVM L1Read. A validação de âncora do V5 usa ArbSys. No laboratório, a superfície de ArbSys é reproduzida por um contrato de teste. A execução nativa do precompile pela nova rota pública ainda depende de implantação.

## Estabilidade

A versão 239 foi medida em verificações pontuais, sem reivindicação de 24 ou 72 horas. O Worker 237 com a versão observada 7e9b4e8e-1484-4de9-b394-86c6a1ac13a0 não foi substituído. Não houve reinício das janelas anteriores nem alteração de D1, Cron, observadores, signatários ou contratos financeiros públicos. O regulamento e as notas anteriores foram preservados. Antes de avaliação financeira, medir uma janela própria por rede, com sucessos e recusas, falhas por papel, atraso do bloco, tempo restante, incidentes da fila, custo, confirmação e finalidade.
