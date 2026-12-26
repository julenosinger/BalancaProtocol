# Segurança e reversão · PROMMX 2.3.7B

## Alcance

A autorização de publicação abrange somente o Worker de Preview `prommx-237-preview`. O escopo continua em `PUBLIC_PROOFS_ONLY`. A criação de cada versão verifica a versão ativa anterior, os 14 bindings, o tipo, o destino e o escopo. A publicação exige correspondência do SHA-256 reconstruído com o build do Actions. O tráfego só muda na etapa de deployment. As versões 15 e 16 foram carregadas para verificação e ficaram sem tráfego.

| Artefato | Referência |
|---|---|
| Origem da branch | `37cdc2a6acb925fa34087f56c48c99f391b3f8c8` |
| Versão 14 anterior | `2b8c18ba-8e84-44ab-bbaf-a15afc8bc579` |
| SHA-256 anterior do Worker | `9e57fa0ef3bb0822b2c779afae231d9f9d0bb5d459516da2d1a84018ef723dd6` |
| Deployment do Preview | `a99d0f1e-edab-4dd6-954e-2a158f1c3867` com 100% de tráfego |
| Versão 17 ativa | `82da334f-2fb0-4368-9bf4-81e41ea6b854` |
| SHA-256 da versão 17 montada | `b836cac611ce8ece774d3c1987928a7bab4307c7ded7bcba92350819bc19f9a2` |
| SHA-256 do leitor | `ac9a96f16ce7c7367a84f694789531c192bc310e6e4f6e7ecf566e6c501e8b46` |

A API retornou o código do Worker ativo com o mesmo SHA-256 do build. A comparação com a versão anterior preservou a configuração das ligações de serviço e o escopo público. As 11 dependências distintas consultadas mantiveram seus deployments. O inventário está em [preview.json](automation/evidence/phase237b/preview.json). O pacote guarda os hashes das 13 rotas conferidas no Preview.

## Proteções e resposta a falhas

- Nenhum segredo, chave ou serviço de assinatura está no cliente. Os signatários permanecem privados. A carteira confirma cada operação. Aprovação exata e swap possuem intenções e recibos distintos. Os signatários off-chain não gastam gas para assinar.
- O caminho continua validando domínio, endereço, rede, revisão, nonce de mercado, sequência, posição, margem, liquidez, limites de preço e exposição, participantes, âncora, saldo, allowance, gas e resultado do contrato. Preservamos a leitura independente do nonce fora do lote de 64 no mesmo bloco. Observações e assinaturas não entram num cache de longa duração.
- O diário de operações guarda a tentativa por carteira, rede e nonce antes da chamada. Uma rejeição voluntária limpa a tentativa local. Em caso de hash desconhecido, timeout ou extensão ainda aberta, verificar a extensão e o explorador antes de recuperar pelo hash. Não repetir por tentativa e erro.
- Um pedido entregue à extensão pode permanecer aberto além do prazo. Fechar a aba não cancela a extensão nem impede uma inclusão tardia com perda de gas. Se o contador expirar antes da confirmação, rejeitar o pedido. Se já transmitiu, conferir o recibo antes de voltar a operar.
- Este trabalho não executou migração, alteração de contrato, ajuste de limites, ativação do Operator, nova autorização administrativa, movimentação de reservas, mudança de segredos, alteração de Cron ou escrita administrativa em D1 e Durable Objects. A emissão normal de evidências pode reservar nonces e produzir registros operacionais. O Preview 51 e a observação de 72 horas permanecem independentes desta entrega.

## Procedimento de rollback

1. Interromper novos testes no Preview e registrar versão, horário e requisições pendentes. Verificar se a versão ativa ainda é a desta entrega. Se houver uma publicação posterior, reconciliar o histórico antes de substituir tráfego.
2. No Cloudflare, abrir Workers & Pages, escolher exclusivamente `prommx-237-preview` e conferir o hostname. Em Deployments, selecionar a versão 14 pelo identificador da tabela. Direcionar 100% do tráfego a essa versão com rollback de código. Manter todos os bindings existentes. Não apagar versões nem usar a opção de exclusão do Worker.
3. Consultar o deployment ativo, testar as páginas das duas redes em janela nova e verificar o leitor anterior com SHA-256 `89c1f34c008919c42a8cfa67062668ee97d5da27f14f4c0a15c790868260c058`. Fazer nova leitura dos saldos e conferir os hashes da atividade pendente. Não confundir a última versão carregada com o deployment ativo.
4. Se também for preciso reverter o código da branch, preparar um commit que restaure os arquivos da aplicação e o leitor da base B, junto com a verificação da versão anterior. Manter o histórico de auditoria. Rodar novamente as suítes. Não realizar force push e não mudar main.
5. Rollback de interface não estorna operações, não revoga allowances e não repõe uma ordem vencida. A versão 14 volta a ter os problemas originais de Activity e tempo de prova. Usá-la apenas para contenção.
