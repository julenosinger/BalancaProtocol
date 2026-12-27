# Evidências técnicas da fase 2.3.11

## Integridade

O código parte de 8eeab8deebdcdbc98313e0864af6bb4fe9e04cf8 na branch feature/prommx-2.3.10-liquidity-swap-optimization. A última referência publicada informada foi 83dd983bc100b6064ded06291a7297933f27a78f. A reprodução do bundle a partir do código de referência confirmou o SHA-256 público da 2.3.10. A 2.3.9 continua em 291a4b11dbf1f0cf8f474b04deb93fc16c4eeb5f. O snapshot público está em [protected.json](protected.json). O procedimento [RECOVERY.md](RECOVERY.md) não exige nenhuma mudança administrativa nos serviços anteriores.

A [compilação independente](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166827225) e a [suíte integrada de código](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166827240/job/161312399213) produziram o mesmo módulo público. O ajuste em bd62734dad7a3ab1699ab17225c005e85dc6678b antecipa a estimativa de venda enquanto o livro externo é conferido. A estimativa não alimenta uma assinatura. A revisão 3c972dd82b8c3155b9f3e040afbe15910be6c8cf conserva o indicador provisório para vendas enquanto aguarda profundidade externa. Recalcula o valor somente dentro da validade da tarifa e remove os detalhes executáveis durante a espera. O SHA-256 de candidate.mjs é e260e30c169aa0982a396908b209b59e78b490daa16b976a9f7a9f36051998d0. O do ponto de entrada é 4daef27fc7cfbd8278174fa47753ab1b92ad879230436af6d4d0a314065170a3. A construção usa npm ci, Node 24, Foundry v1.11.0 e Solidity 0.8.30. Os arquivos de workflow versionam a sequência exata.

## Resultados

| Critério | Referência | Suíte integrada |
|---|---:|---:|
| Node | 1.299 | 1.345 aprovados, 0 ignorados |
| Foundry | 147 | 153 V5 e 12 de participação |
| Exemplos de fuzz | 2.048 | 2.560 |
| Chamadas de invariantes | 4.096 | 6.144 |
| Comparação binária das capturas históricas | 60 | 60 idênticas |

A execução ampliada [dos contratos LP](https://github.com/julenosinger/BalancaProtocol/actions/runs/52162286182) usou ainda dois testes de 512 exemplos e uma invariante de 128 × 48 chamadas sem reversão. Não somar como testes distintos dos já listados. A verificação estática passou para 52 arquivos, com análise de tipos de cinco módulos. O replay V4 consultou o bloco 37512000. As comparações históricas não certificam por si sós a nova tela.

O navegador de teste LP executou cancelamento, duas aprovações exatas, depósito, carência, retirada de 50%, crédito de taxas e Activity em ambiente simulado. As imagens sintéticas são identificadas no pacote. As provas do novo domínio ainda dependem de perfis reais. A validação de leituras e carteiras disponíveis no GitHub não substitui uma assinatura em extensão nem comprova liquidação.

A [baseline reexecutada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52159857377) teve um timeout de 70 segundos no teste histórico markets238 enquanto esperava o indicador de pausa da Testnet. O caso margin237 passou. Houve também uma divergência transitória do preço efetivo entre fontes na etapa seis de fee-proof em uma execução intermediária. O teste protege a validação de recibos e permanece intacto. Uma [execução anterior dos mesmos nove testes](https://github.com/julenosinger/BalancaProtocol/actions/runs/52160981561/job/161293605049) passou integralmente. Os erros de compilação do acumulador de invariantes, tipagem do modelo e ordem do script de revisão foram corrigidos sem remover asserções.

### Verificações de serviços históricos no mesmo commit

O job de código, contratos e comparação de imagens passou. O workflow combinado 52166827240 ficou vermelho devido à etapa de serviços históricos. Na [primeira tentativa](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166827240/job/161313444213), o preview239 retornou Unavailable na Mainnet e fee-proof recebeu HTTP 409 ao conferir o preço efetivo do sexto recibo da Testnet no adaptador MetaMask. Rabby já havia comprovado os oito. Na [segunda tentativa](https://github.com/julenosinger/BalancaProtocol/actions/runs/52166827240/job/161315718599), as duas conferências dos oito recibos passaram, mas o cadastro não retornou os campos exigidos, o preview continuou indisponível e o indicador de cotação do markets238 excedeu 70 segundos. A fixture de margin237 continuou válida.

A [execução separada](https://github.com/julenosinger/BalancaProtocol/actions/runs/52168535863) fixou o checkout em 3c972dd82b8c3155b9f3e040afbe15910be6c8cf e preservou os nove testes, timeouts e asserções. Foram espaçadas consultas de serviços e registrado o status de respostas HTTP do navegador sem modificar os retornos. Passaram 9 de 9 em conjunto. Mesmo nessa passagem ocorreram duas respostas 404 em /api/v5/pilot na 239-preview e três 503 em /api/v5/pool na 237-preview. Os resultados mostram intermitência. Eles não estabelecem a causa de cada recusa nem descartam risco de recorrência. Os dois serviços legados permaneceram sem alteração.

## Cotações e provas

A 2.3.10 classifica 409 BUSY quando o serviço relata limitação de leituras. UNAVAILABLE cobre outras recusas. As tentativas nos jobs 161296940984 e 161297789454 devolveram respectivamente três BUSY e três UNAVAILABLE. A mensagem pública não comprova uma causa única para ambos. Depois de espaçar a consulta de tarifa em relação à conferência de históricos, o [job econômico](https://github.com/julenosinger/BalancaProtocol/actions/runs/52162638413) obteve uma resposta válida na primeira leitura, ancorada no bloco 32463569. Isso não estabelece uma taxa de sucesso de 99%.

A 2.3.11 separa a descoberta pública das requisições de ordens. Conserva em memória por isolate somente um quadro público validado. Verifica rede, domínio, ativo, versão do plano, horário, bloco e identidade dos dados. Não há IP, assinatura, resposta financeira, histórico de carteira ou promessa de I/O no cache. O teste com 100 leitores simultâneos gerou uma consulta ao adaptador controlado. Em caso de escrita o quadro é invalidado e a transmissão não é repetida. Uma ordem em avaliação ainda depende de preço, livro externo, profundidade e limites verificados pelo cliente e pelo executor. A validade das provas permanece inalterada.

| Coleta e estado em 128 pares sintéticos | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|
| Política anterior | 3351 | 3674 | 3714 |
| Opção pipeline2311 | 2884 | 3300 | 3340 |

O opt-in no agregador inicia Witness imediatamente, Reporter em 450 ms, Verifier em 900 ms e Reconciler em 1550 ms, com leitura de estado paralela. Continua exigindo uma observação posterior do Reconciler, correspondência das fontes e quatro assinaturas para cada swap. Não foi ativado nos Workers protegidos. Estes tempos são virtuais e cobrem só observação e estado. Não medem geração real de assinaturas, transmissão, inclusão ou finalidade na 2.3.11.

## Estado financeiro e elegibilidade

O V5 existente permanece em 0xC80648b76312C2F0D8867811e0a4488F6CA001F6. IntentSettlement239 em 0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633 e Trader239 em 0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797 continuam vinculados a ele. O executor é 0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66. Kinetiq e dRPC confirmaram 10 bytecodes, saldos e vínculos. No bloco 32463428, as reservas eram 0,00991652186779752 WHYPE e 0,707633 USDC, com 0,000287 USDC em taxas separadas. A margem registrada de 11,8 USDC estava sem leitura fresca. Essa conta não pode servir de garantia para a nova pool.

A leitura de ArbSys em 0x64 conferiu a chain, altura e hash pai da Mainnet no bloco 32463573 e da Testnet em 38621285. Duas fontes foram usadas na primeira e uma na segunda. A verificação é de leitura. Ela não equivale a uma operação financeira com a nova pool.

Segundo o [guia oficial](https://storage.googleapis.com/taikai-storage/others/0d512cc0-01ec-11f2-bafd-c98fe7090a54hackathon.md) e a [página do evento](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon), o trabalho anterior deve ser identificado separadamente. Apenas a evolução durante a janela de 21 de janeiro a 4 de fevereiro de 2027 conta na avaliação principal. Verificar inscrição individual, termos e jurisdição, selecionar ao menos uma recompensa de patrocinador, documentar a decisão que usa precompile, implantação, código e commits da janela, vídeo e evidências exigidas. A elegibilidade do participante e a aceitação da submissão não foram comprovadas. A revisão técnica está documentada, sem auditoria profissional externa.
