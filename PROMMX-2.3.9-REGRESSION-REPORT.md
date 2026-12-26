# PROMMX 2.3.9 · Regressões, ensaios e limites

O [workflow completo](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897710) do commit 6cc18d111d14d56e4c686575b2fdde2adb8e6467 concluiu 10 de 10 jobs. [Outra execução integral](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198292) verificou a implementação com cálculo econômico. Os relatórios, capturas e pacote são conferidos à parte. Contagens abaixo por execução, sem multiplicar por reexecuções.

| Conjunto | Base | Conferido | Resultado |
|---|---:|---:|---|
| Node | 1.196 | 1.222 | 968 de automação e 254 de aplicação e V4. 26 novos. Zero falhas |
| Foundry | 112 | 134 | 122 de V5 e 12 de participação. 22 novos. Zero falhas |
| Fuzzing | 1.792 | 2.048 | Oito testes com 256 execuções cada |
| Invariantes | 2.048 | 4.096 | Duas propriedades com 64 sequências de 32 chamadas, zero reverts do manipulador |
| Navegador histórico | 10 | 10 | Oito suítes gerais, mais duas de V4 |
| Imagens históricas | 128 | 128 | 16 diferenças submetidas ao controle de Activity e diálogo. Zero mudanças não autorizadas |
| UX | 60 | 60 | 15 cenários para cada largura 390, 768, 1440 e 1920 |
| Casos adicionais de interface | 72 | 72 | 36 por idioma no Preview publicado |
| Jobs do fluxo histórico | 10 | 10 | Receipt, contratos, navegador, publicação e seis combinações de rede e wallet |

A suíte financeira não foi recortada. Os testes por fuzzing e invariantes estão dentro do total Foundry. O relatório não soma as iterações aos testes. Os logs de Node e Forge registram testes e execuções. Não há contador global de assertions individuais. Não foi inventado um. O build padrão reproduziu o SHA-256 histórico 826cb5dcc3ad0037adeb27def9ccc4b6015432659bb45585bb008d2d4c89b231. Nenhum arquivo de referência visual foi substituído.

## Evidência específica de 2.3.9

- [Build do candidato](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003320263) e [validação HTTPS](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003632742). Scripts da revisão e cliente conferidos byte a byte. Abrir a revisão de cada rede exigiu valores reais de saída e taxa e botão de confirmação oculto. As seis abas foram visitadas sem envio. Nenhum erro de página detectado no roteiro.
- O teste de idioma e de foco combinou inglês e português, Mainnet e Testnet, com e sem carteira, 1440, 820 e 390 px e três temas. O painel de 1440 px sem carteira mediu 76 e 73 px nos cards, com contorno externo de 1 px. A medição completa está em [public-preview.json](evidence/prommx239/public-preview.json). O campo permaneceu com outline e sombra ausentes e borda de 0 px. As 128 comparações históricas são do build de referência. A validação do novo candidato foi executada separadamente.
- [Integração Chromium, HTTP, Workers e V5](https://github.com/julenosinger/BalancaProtocol/actions/runs/52002198288). Vinte execuções locais com recibos e reconciliação, duas direções e ambos os perfis. O segundo pedido HTTP do mesmo pacote retornou o mesmo digest. O teste quer uma única assinatura e verifica exatamente se deve haver uma aprovação.
- [Perda de resposta, retomada e cancelamento](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897696). Quatro preenchimentos locais, incluindo duas respostas perdidas e recuperação de histórico, mais dois cancelamentos locais. [Recusas](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897691) em 13 condições por perfil, com zero assinaturas de gas. A separação por tipo de falha está em [local-executor.json](evidence/prommx239/local-executor.json).
- [Fork com quatro signatários públicos](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003897680). Dois casos adicionais fora dos 134 testes de base ampliada. Uma venda local depois de 120 s e uma recusa econômica. Não somar recusas às operações liquidadas.

## Falhas observadas durante o ciclo

1. A nova branch inicialmente caiu no caminho genérico de comparação histórica. Foi incluída no caminho já utilizado pela 2.3.8, com a mesma comparação de Activity e os mesmos arquivos originais. O resultado final foi “Unapproved changes []”.
2. Na primeira instrumentação os signatários imutáveis recusaram o teste. A medição passou a envolver uma cópia no processo do laboratório. O relógio e a âncora do fork foram corrigidos no ambiente de ensaio. O hash do pai foi verificado em duas fontes. O prazo V5 não foi ampliado.
3. [Antes](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003036839) o encaminhamento HTTP falhou em 4 de 4 leituras. [Depois](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003632758) foram lidos quatro livros válidos. Ainda foram observadas falhas parciais de RPC. Não extrapolar a disponibilidade desse intervalo.
4. Houve indisponibilidade de RPC de hedge, falha temporária de verificação da conta, timeout de 80 s na margem Testnet e divergência de taxa histórica entre provedores. As execuções intermediárias [52003241939](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003241939) e [52003320559](https://github.com/julenosinger/BalancaProtocol/actions/runs/52003320559) registraram esses últimos sintomas. Uma nova leitura independente passou em 52003897710 sem desabilitar a verificação de taxas. O risco de intermitência permanece.
5. Houve correção de indentação da rotina de comparação de livros antes da execução válida. O primeiro fork não tinha âncora Elysium correta. O segundo exigiu registrar a fábrica descartável no ambiente de testes. Ambos os erros e as correções ficaram no histórico.

## Limite da conclusão

Não foram observadas regressões críticas nos ensaios finais citados. A suíte não certifica disponibilidade futura, extensão real, gas patrocinado, resistência a indisponibilidade prolongada nem liquidação financeira em rede pública. Não houve transmissão de fundos do proprietário. Não foi alterada a infraestrutura financeira.
