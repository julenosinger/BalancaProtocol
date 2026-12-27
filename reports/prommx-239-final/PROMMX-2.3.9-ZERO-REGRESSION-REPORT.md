# PROMMX 2.3.9 · Verificação de regressões

**Certificação pendente.** O [trabalho verify](https://github.com/julenosinger/BalancaProtocol/actions/runs/52113172580/job/161140640103) do commit 34cf624 foi aprovado. O trabalho separado [legacy-read](https://github.com/julenosinger/BalancaProtocol/actions/runs/52113172580/job/161140640360) teve duas falhas. A execução conjunta ficou vermelha.

| Verificação | Evidência |
|---|---|
| Node | 1.234 coletados, 1.233 passaram, nenhuma falha e uma omissão declarada |
| Foundry | 135 no V5 e 12 de participação, sem falhas |
| Fuzzing | 5 casos do V5 e 3 de participação com 256 entradas por caso |
| Invariantes | 2 séries de 2.048 chamadas sem reversões |
| Activity | Renovação do histórico, troca de conta e divergência de quantia verificadas no DOM |
| UX | 60 verificações com 4 larguras e 3 temas |
| Comparação visual | 60 pares sem diferença de pixels na execução estabilizada |
| Recuperação privada | SQLite 3.54.1 em memória com V8 e transporte inerte, 80 verificações |
| Limites do validador | 2 termos aceitos pelo adaptador inerte e 34 alterações rejeitadas |
| Transporte | 7 cenários inertes, uma chamada por cenário, sem retransmissão |

A omissão é o replay V4 que requer o manifesto e uma captura RPC histórica compatível. Nenhum registro artificial foi criado para preencher essa lacuna. As verificações privadas não são contabilizadas na contagem Node.

## Análise

As comparações iniciais indicaram três diferenças e, na segunda rodada, uma diferença em outro painel. Os dois lados passaram a exigir duas pinturas consecutivas iguais antes de cada captura. A [execução com a referência f57c497](https://github.com/julenosinger/BalancaProtocol/actions/runs/52112158283) passou com tolerância de zero pixels e completou o replay de sessão e aprovação, sem transmissão.

Nas aplicações anteriores passaram os cartões, recuperação de saldo, interface em inglês e português, visualização da versão 239 e oito leituras dos mercados. O teste de margem aguardou a mensagem de conta sem cadastro por 45 s. A conferência histórica das taxas recebeu HTTP 409 na etapa 6. Nenhuma asserção foi removida. Os testes que acessam versões antigas ajudam a diagnosticar o ambiente, mas não cobrem o novo serviço privado.

O núcleo privado foi integrado e exercitado separadamente. A elegibilidade do contrato para ECDSA e ERC-1271 não comprova a experiência de toda carteira. Ainda faltam a execução completa na versão efetivamente instalada, validação com as duas ordens e comprovação do comportamento público em navegador.

## Contraprova dos dois cenários

Na [nova execução](https://github.com/julenosinger/BalancaProtocol/actions/runs/52113844086), a conferência dos oito recibos históricos passou com os adaptadores Rabby e MetaMask, em duas revisões por adaptador, tanto no serviço publicado quanto no candidato. O 409 não se repetiu. A asserção original foi preservada.

O caso de margem falhou novamente na Mainnet. O texto observado foi “Verify registration and standard Perps account mode on Hyperliquid.” O teste exige “not registered”. Com o estado indeterminado, a revisão continuou desabilitada e o botão de reivindicação oculto. Não foi comprovada ausência de cadastro. O teste parou antes do cenário Testnet. É necessário identificar a resposta de cadastro e modo de conta no bloco da verificação e demonstrar separadamente conta não registrada e leitura inconclusiva. A divergência é reproduzível no serviço anterior. Não há confirmação de regressão introduzida pelo candidato.

A [consulta independente seguinte](https://github.com/julenosinger/BalancaProtocol/actions/runs/52114316475) retornou HTTP 200, rede 99901, verified=true, registered=true, userExists=true e infoRole=true. As duas fontes concordaram com o cadastro existente naquele instante. A premissa de conta não cadastrada não corresponde a essa leitura da Mainnet. A consulta não confirma o modo da conta na execução anterior e o teste histórico continua reprovado.
