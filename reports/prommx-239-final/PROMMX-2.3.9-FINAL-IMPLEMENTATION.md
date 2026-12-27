# PROMMX 2.3.9 · Implementação

**Candidato em validação.** A rede de referência é a Elysium Mainnet, chain ID 99901. A entrega usa a branch `feature/prommx-2.3.9-live-mainnet`. A referência auditada é [f57c497](https://github.com/julenosinger/BalancaProtocol/commit/f57c497e27a02638d9fed9cc146960094445b98e). O arquivo COMMIT.txt no pacote identifica a revisão exata dos relatórios. A branch main foi preservada.

## Integração

Recuperei as alterações dos 11 arquivos do anexo e as apliquei sobre a referência. A interface e o modelo de preços ficam no projeto público. Os módulos privados foram reunidos e testados à parte, mantendo a custódia e a lógica operacional fora do repositório público. A revisão posterior acrescentou os controles para o histórico com duas recusas.

| Arquivos recuperados | Tratamento |
|---|---|
| engine.cjs e network.cjs | Controle da fila, recibos, limites, histórico e consultas aos dois RPCs |
| acceptance-wallet.mjs e acceptance-restart.test.cjs | Escopo da validação privada e continuidade em SQLite |
| policy.cjs e policy.test.cjs | Custos variáveis, ativos efetivamente recebidos, cobertura e validação de preços |
| intent239-ui.cjs, dashboard.cjs e intent-route239.cjs | Revisão, sessão, allowance, histórico e proteção do preço |
| live239.mjs e live239-package.yml | Filtragem dos dados públicos e empacotamento com comparação da referência |

A instalação dos contratos existentes, a administração das reservas e da margem e os mandatos permaneceram intactos. A integração de código e os testes isolados são verificações parciais. Falta demonstrar o percurso completo da carteira até a finalidade.

## Contratos

| Função | Endereço |
|---|---|
| IntentSettlement239 | `0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633` |
| Trader239 | `0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797` |
| AtomicAMM V5 | `0xC80648b76312C2F0D8867811e0a4488F6CA001F6` |

## Verificação

O ambiente de desenvolvimento original estava indisponível. A execução utilizou GitHub Actions, V8, SQLite em memória e inspeção dos serviços existentes. A suíte pública cobre os arquivos versionados. A validação privada utiliza outro conjunto de artefatos. A correspondência do conjunto integral com um serviço financeiro publicado permanece aberta.

Consulte os relatórios específicos para a evidência de preço, recusas, desempenho, segurança e estado da publicação.
