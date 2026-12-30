# PROMMX 2.3.12A • verificação offline

O código deste diretório não contém módulos, topologia, configuração financeira, dados de carteira ou autorização de implantação. Não coloque entradas privadas neste repositório, inclusive em branches, logs e artefatos de CI. Use uma cópia conferida das ferramentas em uma VM descartável sem credenciais. Não execute os programas a partir de um checkout não revisado.

A suíte pública executa apenas os controles do instrumento com dados de teste. Esses resultados não certificam um único serviço. O programa não aceita relatórios importados e não emite autorização ou certificado. A correspondência de um vetor local depende de revisão independente dos seus argumentos, leituras e resultados esperados.

## Ordem privada

1. Na pasta isolada inicializada pelo handoff, antes de recuperar arquivos, use o modo `extract` com o caminho absoluto do clone. O programa lê os blobs fixados no manifesto mesmo quando a branch já avançou. Não altera o checkout.
2. O titular completa a recuperação pelo procedimento privado. Sem conectividade externa ou compartilhamentos, termina a montagem original. O novo instrumento não lê o token da Cloudflare.
3. `verify` confere duas cópias dos 17 originais, as entradas do montador, a biblioteca, os caminhos virtuais e os 14 hashes de composição. `preflight` conta incompatibilidades de data. `budget` testa o candidato com a biblioteca conferida, dois processos e o mesmo diretório SQLite.
4. `run` exige datas suportadas e um vetor local previamente revisado, com SHA-256 fornecido separadamente pelo operador. `diagnose-july` permite explicitamente um diagnóstico com datas limitadas pelo binário local. As opções não mudam o manifesto nem os serviços. Os testes de concorrência usam uma barreira nas admissões dos 14 consumidores. Se um consumidor não chegar a ela, o diagnóstico falha.
5. O modo de ensaio carrega bytes validados diretamente no runtime. Usa somente D1 e objetos locais vazios. Não há esquemas, gravadores de produção, chaves ou serviços remotos. O operador verifica se cada entrada financeira pode rodar sem preparação adicional. Um STOP ou erro de inicialização não permite concluir que um handler falhou em produção.

O resultado de um vetor positivo não avalia sozinho cenários de recusa, isolamento causal das provas, divergência de fontes, rotação de minuto, failover, cancelamento, idempotência financeira ou equivalência do ambiente. A confirmação externa de todos os requisitos continua obrigatória. Não use uma execução com datas alteradas como evidência de paridade. Descarte a VM depois de preservar apenas resultados sanitizados.
