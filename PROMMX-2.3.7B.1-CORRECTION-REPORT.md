# PROMMX 2.3.7B.1 — Idioma e foco do Swap

26 de dezembro de 2026 · [feature/prommx-2.3.7b-hackathon-readiness](https://github.com/julenosinger/BalancaProtocol/tree/feature/prommx-2.3.7b-hackathon-readiness) · Preview isolado

A entrega abrange o idioma do aplicativo e o aspecto do campo de quantidade. O fluxo financeiro da fase anterior permanece fora da certificação. A validação da compra e da venda em uma extensão real continua pendente.

## Links para a banca

| Rede | Inglês explícito | Preferência salva ou padrão | Tradução temporária |
| --- | --- | --- | --- |
| Elysium Mainnet 99901 | [English](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) | [Abrir](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) | [Português](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/overview) |
| Elysium Testnet 99801 | [English](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview) | [Abrir](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) | [Português](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=pt#testnet/overview) |

Para confirmar o padrão, abra o link sem parâmetro de idioma em um perfil novo. Em **Protocol Settings → Language**, escolha **Português**. Recarregue a página e depois abra o link English. Ao retornar ao link sem idioma, a preferência deve continuar em português. **Configurações do protocolo → Idioma → English** volta a salvar o inglês, inclusive quando a página já está em inglês por meio do link.

## Por que a página abriu em português

Na base [021361d8a](https://github.com/julenosinger/BalancaProtocol/commit/021361d8a14b51a65dbb98e26f29b9374ab03b25), a tradução lia `lang=pt` diretamente da URL. Os atalhos anteriores com esse parâmetro abriam a versão portuguesa. O aplicativo não tinha uma escolha persistente em Settings. O teste [Actions 51957561166](https://github.com/julenosinger/BalancaProtocol/actions/runs/51957561166) registrou inglês em um navegador pt-BR sem parâmetro e português em um navegador en-US com parâmetro. A captura do proprietário, sozinha, não permite determinar a URL usada naquele acesso. Não foi encontrada seleção por país, localização ou IP.

A interface publicada resolve o idioma antes de montar o painel. Uma URL válida com `lang=en` ou `lang=pt` tem precedência durante a visita. Em seguida vale a escolha explícita salva em `prommx-language` na origem do Preview. O padrão é inglês. Um valor desconhecido não vira uma opção. A aplicação não consulta o idioma do navegador para essa decisão. O documento recebe `en` ou `pt-BR`.

Apenas os botões de idioma gravam a preferência. Ao escolher, o aplicativo retira a substituição temporária da URL, preserva a rede e a rota e recarrega a página se o idioma mudou. A troca pode limpar texto ainda não enviado em um formulário. Ela não repete ações de carteira. Com armazenamento bloqueado, a opção vale pelo parâmetro da página e não há garantia de persistência após navegar para um link sem idioma.

O painel, as seis abas, os saldos, as configurações, a margem e as mensagens de revisão consomem a mesma escolha. A tradução cobre rótulos e mensagens dinâmicas conhecidos, incluindo atributos acessíveis. Endereços, números, nomes de arquivo, códigos técnicos de provedores, nomes de métodos, respostas JSON e dados de transações permanecem originais. Textos externos desconhecidos e as janelas nativas da extensão ou do sistema continuam sob controle do fornecedor.

O seletor do manifesto exibia o idioma do navegador. A versão 19 mantém o campo de arquivo nativo e seu filtro JSON. Uma legenda localizada exibe o nome selecionado sem interpretar o conteúdo. O teste abriu o seletor por Enter sem selecionar ou enviar arquivo.

## Origem e remoção da linha

A regra `#deskWorkspace[data-atomic] #deskAmount:focus` aplicava `box-shadow: inset 0 -2px var(--accent)`. O navegador registrou a sombra interna com 2 px no Preview 17. Uma regra de cores forçadas também acrescentava um contorno. O ajuste ficou restrito à área de quantidade do Swap V5 e ao rótulo de pagamento.

O campo tem fundo transparente, borda de 0 px, sem sombra, contorno, sublinhado ou imagem de fundo. O cursor herda a cor do texto. O rótulo existente **You pay** ou **Você paga** ganha ênfase de cor e peso 700 em foco visível, inclusive após inverter a direção. O card conserva sua borda de 1 px. A tipografia do valor, os botões, os ícones, os saldos, a disposição e o gráfico permanecem no desenho anterior.

| Digitação com o cursor ativo | Preview 17 | Preview 19 |
| --- | --- | --- |
| Desktop, escuro, inglês | [Antes](automation/evidence/phase237b1/before-1440-Dark-en.jpg) | [Depois](automation/evidence/phase237b1/after-1440-Dark-en.jpg) |
| Celular, claro, português | [Antes](automation/evidence/phase237b1/before-390-Light-pt.jpg) | [Depois](automation/evidence/phase237b1/after-390-Light-pt.jpg) |

[Tablet no tema automático](automation/evidence/phase237b1/after-820-System-en.jpg) · [Settings em inglês](automation/evidence/phase237b1/after-settings-en.jpg) · [Relatório de regressão](PROMMX-2.3.7B.1-REGRESSION-REPORT.md)

Os arquivos acima estão na árvore do GitHub. No ZIP as imagens correspondentes ficam em `capturas/`. Preços, leituras, blocos e estimativas mudam entre capturas. Nenhuma imagem representa um recibo de swap.

## Arquivos e rastreabilidade

- `vault/language236.cjs` e `vault/pt237b1.cjs` resolvem a preferência e traduzem textos de interface.
- `index.html` inclui os controles de idioma e a legenda do manifesto. `dashboard.css` contém os estilos locais do campo, foco do rótulo e seletor de arquivo.
- `vault/forge-ui.cjs` inicializa o idioma. Em `vault/dashboard.cjs`, `vault/liquidity-ui.cjs`, `vault/swap-wallet.cjs` e `review.js` mudaram somente cinco consultas de idioma. O bundle `vault/forge-reader.js` foi regenerado.
- `README.md` indica os dois links oficiais com inglês explícito. Os testes e os fluxos de CI estão listados no relatório de regressão. A [comparação integral do código](https://github.com/julenosinger/BalancaProtocol/compare/021361d8a14b51a65dbb98e26f29b9374ab03b25...b647770bf63fc1e560a77e08a3e7e01eb58fd94f) e `dados/git.json` registram os 20 caminhos até a versão publicada.

| Marco | Identificador |
| --- | --- |
| Origem | `021361d8a14b51a65dbb98e26f29b9374ab03b25` |
| Instrumentação inicial | [58ab54ecd](https://github.com/julenosinger/BalancaProtocol/commit/58ab54ecdb24a429e346c20e3cce73ec3493d90a) |
| Primeira correção e publicação, v18 | [314796717](https://github.com/julenosinger/BalancaProtocol/commit/314796717286149bc921a7324738d08b9ee54ad1) |
| CI e conferência de SHA-256 | [ae4ff4791](https://github.com/julenosinger/BalancaProtocol/commit/ae4ff4791d24cf429a754423c0264823ccd5ad53) |
| Teste do seletor nativo | [771fcee81](https://github.com/julenosinger/BalancaProtocol/commit/771fcee815afe3d63be7015f3df24ebdc5deb9d0) |
| Código publicado, v19 | [`b647770bf63fc1e560a77e08a3e7e01eb58fd94f`](https://github.com/julenosinger/BalancaProtocol/commit/b647770bf63fc1e560a77e08a3e7e01eb58fd94f) |
| Worker do Preview | `prommx-237-preview` |
| Versão Cloudflare | `c15b00c7-9930-4401-991f-baa6883d8a1a` |
| Implantação a 100% do Preview | `1d7bf9fc-4ebc-4bc7-8b76-601ba0df9ac2` |
| Horário UTC | `2026-12-26T14:26:13.825533Z` |
| SHA-256 do Worker | `e2692c4ffcff342789e521587e0ea4e82061bdd62e35960815b8eac6f12b7cd8` |
| SHA-256 de forge-reader.js | `32561b3aaab8d8a42cd568ebd89f841f5164709ace5281c2e2a3992f5b71f863` |

O conteúdo do Worker ativo foi lido na Cloudflare e comparado com a compilação. A automação também baixou o leitor do endereço público e comparou os bytes com o GitHub. [Testes publicados](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018738) · [Suíte principal](https://github.com/julenosinger/BalancaProtocol/actions/runs/51961018690). A entrega posterior de documentação e evidências tem hash próprio. A verificação do arquivo compara a árvore da aplicação ao commit publicado.

## Preservação e reversão

A branch `main` permaneceu em `c13b7aaad84aa97a4abfe9ce69c70b7058310cbc`. A publicação ocorreu só no Preview existente. Os 14 vínculos e as implantações ativas dos 11 serviços de destino coincidiram antes e depois. Nenhuma alteração em produção, contratos, limites, signatários, Operator, credenciais, bancos D1, Durable Objects, cron ou monitoramento. A validação não transmitiu transações em redes reais. Nenhuma aprovação ou transferência foi solicitada ao proprietário.

Para reverter, selecione somente o Worker de Preview e confira a versão corrente. A versão 18 (`1886d742-9129-4883-bcfa-75e33932b325`) conserva a correção do Swap e a escolha de idioma. Para desfazer toda a B.1, restaure a versão 17 (`82da334f-2fb0-4368-9bf4-81e41ea6b854`) e verifique o SHA-256 `b836cac611ce8ece774d3c1987928a7bab4307c7ded7bcba92350819bc19f9a2`. Confira o leitor anterior `ac9a96f16ce7c7367a84f694789531c192bc310e6e4f6e7ecf566e6c501e8b46` e navegue pelas duas redes. Registre a reversão em novo commit da branch, mantendo o histórico. Não altere os serviços associados nem execute operações financeiras.
