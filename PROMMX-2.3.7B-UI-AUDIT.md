# PROMMX 2.3.7B · Auditoria da interface

A versão de origem 391c05a deixava o dashboard visível ao abrir Activity. O roteador só interpretava o fragmento da URL na carga inicial. O painel de operações e o resumo de mercado continuavam montados na visualização de eventos. A navegação agora associa o dashboard a Overview, remove os painéis operacionais de Activity e restaura rede e aba pelo histórico do navegador.

Na [medição inicial](https://github.com/julenosinger/BalancaProtocol/actions/runs/51946403891), o Swap com cotação media 779,31 px a 1.440 px de largura e 812,38 px a 390 px. A correção limita as mudanças visuais ao painel V5 e ao histórico, com foco sublinhado no valor e botões de percentual na linha de saldo. Os resultados da compilação e da validação do Preview serão registrados após a publicação.
