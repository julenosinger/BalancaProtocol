# Regressão e rastreabilidade · 2.3.7B

Execução integral sobre os artefatos publicados em [Actions 51952918344](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918344), commit `e0a323146c66433a9ec9d0aa48d60de07f2ffc8d`. Os dez jobs passaram sem reduzir o conjunto de testes financeiros. Os testes de domínio, interface pública, latência e integridade do pacote são informados separadamente.

| Grupo | Mínimo informado | Base B recuperada | Aplicação publicada | Evidência |
|---|---:|---:|---:|---|
| Node | 1.090 | 1.147 | 1.159 | 905 de automação e 254 de aplicação e replay. Zero falha, cancelamento ou skip. |
| Foundry | 62 | 62 | 88 | 76 V5 e 12 de participação. Zero falha ou skip. |
| Fuzzing | 1.792 | 1.792 | 1.792 | Sete propriedades com 256 execuções cada |
| Invariantes | 2.048 | 2.048 | 2.048 | 64 sequências, 2.048 chamadas, zero reversões |
| Navegador | 10 | 10 | 10 | environments, execution, hardening, live, multi, reserve, review, unified, verify e position |
| Comparações históricas | 128 | 128 | 128 | 112 iguais, 16 alterações intencionais verificadas à parte, zero divergência fora do escopo |
| UX | 60 | 60 | 60 | 15 casos por largura em 390, 768, 1440 e 1920 px |

A contagem Node inclui os testes de 2.3.7A e 12 novos testes B. Os 26 testes adicionais Foundry verificam o mandato, os tempos de carteira e a arquitetura experimental. Fuzzing e invariantes são execuções dentro das suítes. Não se somam novamente ao total. Os runners padrão não publicaram um total de assertions individuais. Entre as verificações explícitas estão a identidade e a cadeia, limites inclusivos e exclusivos, nonce independente, quatro assinaturas, saída, alteração de preço, gas, autorização por token, saldo, reserva, ausência de reenvio, identidade após refresh e validade da sessão.

## Verificações separadas

- [Actions 51946403922](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403922) documenta a base. O [build dirigido](https://github.com/julenosinger/BalancaProtocol/actions/runs/51950864006) passou em 168 testes que também fazem parte do conjunto completo. Não são 168 casos exclusivos adicionais.
- [Actions 51950863981](https://github.com/julenosinger/BalancaProtocol/actions/runs/51950863981) inclui validação sintática dos JavaScript selecionados, ESLint com seis regras de correção e checagem TypeScript do módulo novo de Activity com allowJs, além das suítes contratuais e do runtime. O repositório não tem um typecheck global equivalente para todos os módulos. A comparação visual bruta dessa execução falhou com as 16 diferenças documentadas.
- A [auditoria de interface](PROMMX-2.3.7B-UI-AUDIT.md) descreve por que a comparação bruta falhou e a verificação adicional de cada pixel. [Actions 51952433775](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952433775) isolou exclusivamente os três blocos removidos e o título autorizado sem alterar o gerador ou os arquivos históricos.
- Os seis ensaios locais Chromium e Anvil cobrem as duas redes em modos legacy, typed e alternate. As verificações de Workerd incluem política pública, recusa de reuso, rotação da sessão e erros de RPC. Os caminhos públicos de teste sempre interceptam a chamada financeira. As execuções locais não são comprovantes de pagamento.
- A navegação publicada e as capturas estão em [Actions 51952862643](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862643) e [Actions 51952862512](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862512). A verificação financeira com dois RPCs está em [Actions 51952918371](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918371). O job published de [Actions 51952918344](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918344) comparou 13 rotas distintas do Preview com o runtime gerado, incluindo CSS, scripts e leitor. As seis abas de cada rede passaram.
- [Actions 51953635512](https://github.com/julenosinger/BalancaProtocol/actions/runs/51953635512) exercita isoladamente o transporte da janela de revisão com dados de chamada de duas execuções locais do V5. [Actions 51952862524](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862524) mede a latência no Preview e [Actions 51952918332](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332) verifica os fluxos de elegibilidade e carteira. Nas vinte combinações de transporte local houve uma solicitação por ensaio. O bloqueio de duplicidade e a recusa voluntária foram verificados. A execução pública repetida passou em todos os passos, com os resultados da tentativa anterior preservados.
- O [ensaio do limite do minuto](https://github.com/julenosinger/BalancaProtocol/actions/runs/51955241719) exigiu duas recusas para o par de erros HTTP observados, com apenas uma repetição de coleta. Em seis consultas independentes à fonte pública, obteve seis séries atuais completas. Não se somam estas leituras à contagem Node.
- Realizamos outra [execução integral](https://github.com/julenosinger/BalancaProtocol/actions/runs/51955241649) após o commit 738c43da. Os dez jobs passaram novamente. Os testes comuns às execuções são contados uma única vez.

## Falhas encontradas e tratamento

1. O lint apontou retornos no finally da preparação. A versão publicada preserva a retomada sem suprimir exceções.
2. Uma verificação legada exigia o resumo visível em Activity e esperava voltar ao Overview ao mudar a rede. A suíte agora exige Activity isolada, confirma a persistência e escolhe explicitamente Overview para medir o painel.
3. Uma conexão inicial em português encontrou zero botões na caixa de pagamento. A aplicação passou a vincular a caixa ao campo visível. Os testes validam as duas inversões em cada largura.
4. Na execução [Actions 51952862496](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862496), o teste de margem Testnet excedeu 80 s aguardando a fonte HyperEVM, como ocorreu também antes da promoção. O teste idêntico passou em [Actions 51952918344](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918344) com o mesmo SHA-256 do Worker. A indisponibilidade intermitente é um risco operacional. A causa externa exata não foi provada.
5. O teste de pixels inicialmente misturava alterações de fundo com o conteúdo do modal. O controle independente eliminou a diferença de fundo. Restou apenas o título, verificado textualmente e por pixels no ensaio final. O resultado histórico permanece disponível.
6. Uma [execução no Preview](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160632370737) falhou ao esperar a aprovação de compra. As duas tentativas de cotação receberam HTTP 409 por STALE_CANDLES. O aplicativo preservou o bloqueio. As duas vendas, a cotação pública independente e as duas simulações passaram no mesmo job. Na [repetição do job sem alteração de código](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160634918915), os três testes com carteira e as demais etapas passaram. Esses resultados não garantem disponibilidade de cada fonte a cada minuto.

Não se certificam execução de extensão física, liquidação em produção, tempo contínuo de disponibilidade ou conclusão da observação de 72 horas com estes testes.
