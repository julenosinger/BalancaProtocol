# Preservação da interface · Fase 1.1

## Escopo verificado

O baseline é o commit `c93fac8f428b2539e6a7e2fc7c410a5156b3c2be`. A comparação começou antes da implementação. O [preview aprovado](https://balanca-wallet-review-preview.julenosinger.workers.dev/) e o [novo preview manual](https://balanca-automation-preview.julenosinger.workers.dev/) devolveram os mesmos 43 arquivos do build, verificados individualmente por conteúdo binário. Os módulos empacotados medem 2.544.345 bytes. O SHA-256 é `9fc086112bbd48f414306d790c46448a4a3429ad88128f6c73896982ec959c20`. Nenhum componente, estilo ou dependência do aplicativo manual foi editado.

## Componentes e estilos

O cabeçalho, o seletor de ambiente e o de tema ficam em index.html. Os seis destinos do deskNav são homeTab, balanceTab, readTab, tradeTab, riskTab e eventsTab. Protocol Settings usa settingsDialog. Os demais diálogos são swapDialog, ubDialog e txReview. O último é criado por review.js. A estrutura de mercado usa monitor.js, strategy.js e vault/forge-reader.js. Os estilos protegidos incluem o bloco inline, dashboard.css, strategy.css, balances/view.css e multi/view.css. O baseline inclui a geometria dos componentes visíveis, suas cores, fontes, sombras, bordas, padding e espaçamento.

O painel é uma rota isolada do coordenador, sem links a partir do app manual. O novo arquivo `automation/status.mjs` apresenta leituras e histórico em inglês. O novo `automation/build.cjs` extrai o SVG aprovado, o estilo base e os tokens dark e light do HTML original sem sobrescrevê-lo. A interface usa os tokens bg, card, line, ink, dim, green, red, blue e soft, tipografia Arial e os padrões row, grid, article, metrics e section. Os estilos adicionais existem somente no documento do painel. `automation/test/visual.py` e `automation/test/center.py` são instrumentos de teste. Nenhuma aba foi adicionada.

## Comparação de imagens

| Viewport | Referência | Depois da Fase 0 | Depois da Fase 1 | Diferenças finais |
|---|---:|---:|---:|---:|
| 1920 × 1080 | 32 | 32 | 32 | 0 |
| 1440 × 900 | 32 | 32 | 32 | 0 |
| 768 × 1024 | 32 | 32 | 32 | 0 |
| 390 × 844 | 32 | 32 | 32 | 0 |

Por tamanho foram capturados os seis destinos com o mercado importado, quatro diálogos, leitura em andamento, falha de provedor, mercado não verificado e carteira conectada, em Dark e Light. Também foram comparados Overview verificado e não verificado em System com os dois esquemas do sistema. A página inicial usa carteira desconectada e a carteira conectada é um provider descartável. A largura do documento não excedeu o viewport nos quatro tamanhos. As páginas usam screenshot de conteúdo completo e os modais usam a área visível. O painel novo passou pelos quatro tamanhos em Dark, Light e System, mais atualização e abertura do procedimento de emergência. Seu design está em preview e não foi incorporado ao produto.

Houve variações preliminares. Um diálogo com cantos arredondados apresentou diferenças de antialiasing de um nível de cor, inicialmente em 51 pixels. Uma captura móvel de Liquidity alternou entre erro de bloco expirado e erro de método RPC. O teste fixou o estado de erro após validar o mercado, desabilitou rasterização parcial, estabilizou a camada de diálogo e verificou duas imagens consecutivas. A referência foi novamente capturada no checkout original intacto. Os arquivos da aplicação permaneceram idênticos. Não foram aplicados máscaras, cortes de áreas divergentes ou tolerância de pixels. A comparação final considera cada pixel RGB e todos os registros de geometria.

## Como reproduzir e limites

Usar Chromium 143 com Playwright Python, Pillow, CHROME apontando ao executável, BALANCA_MANIFEST apontando para o export validado e RPC_CAPTURE para o replay gravado por verify.browser.py. Criar um checkout separado do commit original. Executar o mesmo script da branch nova em ambos os diretórios. No original, `python /caminho/da/branch/automation/test/visual.py /tmp/antes`. Na branch isolada, `python automation/test/visual.py /tmp/depois /tmp/antes`. Para o painel, executar `python automation/test/center.py /tmp/painel`. Os scripts falham se a renderização do modal não estabilizar.

O relógio virtual usa o bloco capturado. A fixture de rede local controla sucesso, carregamento e erro. As imagens exercitam a UI e não constituem evidência financeira. O teste de página usa Chromium, sem extensão real e sem Safari ou dispositivos físicos. Não houve comparação quadro a quadro de animações. O resultado sustenta a preservação das condições testadas, sem garantia sobre outros navegadores.

## Revalidação da Fase 1.1

O checkout original c93fac8 foi novamente executado com replay da leitura do preview aprovado no bloco 37298403. As versões 81b822a, 08f5406, b34d408 e 982f628 repetiram as 128 capturas e registros de geometria. As 256 imagens do arquivo comparativo foram confrontadas com o resultado de 982f628 e coincidiram byte a byte. Nos quatro tamanhos da tabela, cada grupo de 32 comparações retornou zero diferenças. Os 128 pares de PNG também coincidiram por SHA-256. O pacote de evidências contém comparar.html, diretórios antes e depois, duas geometrias e sha256.csv. A matriz cobre os estados informados acima. Não representa um produto cartesiano de todos os estados em todas as páginas.

Arquivos de frontend existentes modificados na Fase 1.1 | Motivo
---|---
Nenhum no app manual | O diff com a referência não contém index.html, CSS, componentes, contratos, módulos de carteira, revisão ou build manual.
automation/status.mjs, exclusivo do painel | Exibir a etapa da última leitura e remover a afirmação incorreta de que não existem Secrets cadastrados. A mensagem agora se limita ao bloqueio de assinatura e transmissão.
automation/build.cjs, empacotador isolado | Rejeitar código de verificação de Secret no coordenador. Não modifica tokens nem a origem manual.

A comparação binária via HTTPS verificou novamente 43 caminhos por origem. Os Workers manuais das duas origens possuem SHA-256 idêntico ao registrado acima. A revisão das telas e dos estados controlados foi local. O Chromium de laboratório aceitou o certificado do proxy nos ensaios públicos com LAB_IGNORE_TLS. As comparações dos assets e dos módulos na API ocorreram em verificações separadas. A interface de assinatura administrativa do Remix, de terceiros, não foi exercitada com uma carteira real.

## Revalidação de 20/12/2026 · correções após 2a3a151

Não houve alteração de frontend, painel, aplicação manual, estilos ou contratos neste incremento. A comparação de c93fac8 com 2a3a151 e depois com 49ffc5e obteve exatamente 128 capturas por versão. Em cada comparação, 32 imagens por tamanho e os arquivos geometry.json ficaram idênticos inclusive por conteúdo binário. Não houve tolerância nem máscaras. As dez suítes de navegador passaram nos dois marcos. O painel remoto isolado passou em mais doze combinações de tamanho e tema, incluindo System.

O laboratório usou Chromium 143, estados controlados, resposta de mercado capturada no bloco 37.316.912, relógio fixo e provider de carteira de teste. O teste do painel público encontrou um erro de confiança no certificado do proxy. A repetição aceitou esse certificado apenas no navegador de laboratório. As consultas HTTPS de status e a verificação de módulos na API foram independentes. As duas origens manuais seguem com os mesmos 2.544.345 bytes e SHA-256 indicado no início. Não se extrapola esta comparação para Safari, outras GPUs ou extensões reais.
