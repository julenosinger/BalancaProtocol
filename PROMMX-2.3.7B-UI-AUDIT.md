# Auditoria da interface · PROMMX 2.3.7B

O navegador mediu as caixas com `getBoundingClientRect()` no mesmo endereço, antes e depois da publicação. A carteira é um adaptador de leitura e recusa. Os saldos são consultas públicas da conta informada. Os números da cotação nas imagens são pontuais e não constituem ofertas.

[Antes](automation/evidence/phase237b/before-mainnet-dashboard-1440-en.jpg) · [Depois](automation/evidence/phase237b/after-mainnet-dashboard-1440-en.jpg) · [Tablet](automation/evidence/phase237b/after-mainnet-dashboard-820-pt.jpg) · [Celular](automation/evidence/phase237b/after-mainnet-dashboard-390-pt.jpg) · [Venda](automation/evidence/phase237b/inline-1440-en.jpg) · [Compra](automation/evidence/phase237b/inline-390-pt.jpg)

## Alturas Mainnet em pixels CSS

Em cada par, o primeiro valor é da versão 14 e o segundo da versão 17. EN usa o tema escuro e PT o claro nesta matriz de medidas.

| Largura | Idioma | Painel Swap | Pagamento | Recebimento | Gráfico |
|---:|---|---:|---:|---:|---:|
| 1440 | EN | 779,31 → 580,94 | 125,00 → 105,00 | 115,00 → 92,19 | 273,59 → 273,59 |
| 820 | EN | 753,19 → 572,16 | 125,00 → 102,00 | 115,00 → 92,19 | 240,00 → 240,00 |
| 390 | EN | 766,38 → 579,48 | 123,00 → 108,00 | 109,00 → 91,52 | 215,00 → 215,00 |
| 1440 | PT | 779,31 → 580,94 | 125,00 → 105,00 | 115,00 → 92,19 | 273,59 → 273,59 |
| 820 | PT | 753,19 → 572,16 | 125,00 → 102,00 | 115,00 → 92,19 | 240,00 → 240,00 |
| 390 | PT | 784,38 → 595,00 | 123,00 → 108,00 | 109,00 → 91,52 | 215,00 → 215,00 |

No desktop, a coluna de Strategy Performance e Hedge Decision ficou com 655,69 px. O painel reduziu 198,38 px, cerca de 25,5%. O espaço até Protocol Overview passou de 137,63 para 14,00 px. Em 820 e 390 px, a distância inclui o próprio Swap, que passa para baixo do gráfico. Por isso ela não mede um espaço em branco. O gráfico permaneceu com a mesma altura em todas as medições.

## Verificações

- As regras de `dashboard.css` têm escopo no painel atômico. Aumentar o gráfico não foi necessário. O saldo é uma linha de 12 px ou 11,5 px no celular. O rótulo, o valor e o ticker pertencem à mesma linha. O título acessível oferece o valor integral quando o texto é longo. Os atalhos respeitam o saldo e os limites do mercado.
- A entrada transparente usa sublinhado de 2 px na cor de destaque, com contorno de sistema em modo de cores forçadas. A automação digitou ponto e vírgula decimal em sessões distintas, selecionou, apagou e inverteu os ativos. Não há interceptação de colagem no campo. O teste não certifica todas as combinações de leitor de tela e sistema operacional.
- Na versão 14, a aba Activity expunha componentes de Overview. Na 17 o teste exige que somente a seção de atividades e o histórico permaneçam visíveis entre os componentes inspecionados. A navegação direta, recarregamento, voltar, avançar, seleção das seis abas e troca de rede foram exercitados no Preview. O teste também exige que nenhuma prova ou transação seja solicitada durante a navegação.
- [Activity desktop](automation/evidence/phase237b/after-mainnet-activity-en.jpg) e [Activity mobile](automation/evidence/phase237b/after-mainnet-activity-pt.jpg) mostram os eventos públicos. O histórico local é filtrado pela carteira e pela rede. As colunas adicionais usam rolagem horizontal no celular. Siglas e alguns nomes de eventos e controles legados permanecem em inglês. Um traço indica dado ausente. O aplicativo não inventa taxa nem trata um log sem finalidade como finalizado.

## Estados com carteira

Na [verificação pública repetida](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952918332/job/160634918915), o Swap ocupou 565,42 px na entrada e 580,94 px com indicação no desktop. A recusa deixou o painel com 650,64 px, ainda abaixo dos 655,69 px da coluna esquerda. A altura do gráfico ficou em 273,59 px. Na compra em tela de 390 px o painel passou de 563,97 para 702,56 px ao detalhar a recusa de aprovação, mantendo o gráfico em 215 px e a página com 390 px de largura. A recusa ocupa mais espaço em celular. O estado final de um swap realmente liquidado não foi fotografado. As capturas de aprovação são da interface com provedor interceptado.

## Comparação histórica

Foram mantidos o commit histórico `41bc9c5f689b762ea7753ab20651925eba644c85`, o gerador `automation/test/visual.py`, os dados e os arquivos de referência. Na comparação direta, 112 de 128 imagens foram idênticas. As 16 diferenças ocorreram nas quatro larguras históricas, em claro e escuro, na página de Activity e no modal aberto sobre ela. O fundo da página também muda quando sua altura muda.

Em uma captura adicional, independente da referência bruta, `automation/test/activity-control.py` oculta somente estratégia, resumo de mercado e operações na aba correspondente e troca o título histórico por “Protocol activity”. Sem essa mudança de título, o único retângulo divergente correspondia ao texto do título. O comparador exige a lista exata dos 16 casos, igualdade de pixels e geometria com esse controle, e igualdade completa dos outros 112 com a referência original. A imagem do modal é comparada por inteiro. Qualquer outra mudança falha.

Evidências em [Actions 51949162138](https://github.com/julenosinger/BalancaProtocol/actions/runs/51949162138), [Actions 51950863981](https://github.com/julenosinger/BalancaProtocol/actions/runs/51950863981), [Actions 51952057425](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952057425), [Actions 51952433775](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952433775), [Actions 51952862643](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862643) e [Actions 51952862512](https://github.com/julenosinger/BalancaProtocol/actions/runs/51952862512).
