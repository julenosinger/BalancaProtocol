# PROMMX 2.3.9 · Plano de implantação e reversão

**Nenhum contrato novo foi implantado em rede pública. Não transmitir os artefatos de teste.**

Uma criação por rede de [IntentSettlement239](automation/v5/src/IntentSettlement239.sol), com valor nativo zero e apenas o endereço do AtomicAMM da rede como parâmetro, cria também a implementação Trader239. Factory e verificador são o mesmo contrato. Não há proprietário administrativo, função de migração, upgrade, saque, ativação do Operator ou privilégio sobre reservas. O verificador não recebe allowance. O titular autoriza somente seu próprio clone. Criar o clone no primeiro preenchimento integra o gas da execução.

O endereço futuro depende da conta e do nonce do implantador, ainda não definidos. A implementação será o CREATE do verificador com nonce 1. Prever o clone com traderFor(owner), comparar com o cálculo CREATE2 e conferir código e parâmetros imutáveis antes de qualquer autorização. Nunca usar os endereços descartáveis do laboratório.

## Artefatos e estimativa

O [job de construção e leitura](https://github.com/julenosinger/BalancaProtocol/actions/runs/52001183926) verificou os três runtimes V5, compilou com solc 0.8.30, via IR, otimizador 200 e alvo Paris. Keccak-256 do bytecode de criação sem argumentos 0xafe687084b86fb958d584bb773e0b55af41ef0c4a1c6bc00bda963c66e98c016. Os arquivos creation-99801.json e creation-99901.json em evidence/prommx239 e no pacote contêm o bytecode, o construtor, as ABIs, hashes e as estimativas. O campo adapterCreation é informativo. Não fazer uma segunda implantação manual.

### Testnet · 99801

| Campo | Valor observado |
|---|---|
| AtomicAMM e argumento único | 0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC |
| AtomicProofs | 0x24CDa32933878143D7D9cE55C4084E724fe27889 |
| AtomicMandate | 0x495345867327EDC68116497b1e2fF46C788364B0 |
| WHYPE / 18 | 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234 |
| USDC / 6 | 0x7D29d8047B905000459c0E80c34a26CeedcB47b2 |
| Argumento codificado | 0x000000000000000000000000f68265ee107d6abfc9f03bf1e6268be0edf1c3ac |
| Keccak-256 da criação completa | 0xa30cee490b9b12a709b4f6e10934be933baec568991f81b761e0f975dcc84c21 |
| Bloco para a estimativa | 38438416 |
| Gas estimado / teto com folga de 15% | 3263728 / 3753288 |
| Max fee / prioridade em wei por gas | 200020000 / 0 |
| Custo máximo indicativo no bloco | 0.00075073266576 HYPE |

### Mainnet · 99901

| Campo | Valor observado |
|---|---|
| AtomicAMM e argumento único | 0xC80648b76312C2F0D8867811e0a4488F6CA001F6 |
| AtomicProofs | 0x80f295C45c05010b5AB7756827F47CFFd01e8743 |
| AtomicMandate | 0xaD83788CcAE7A419D91CF4D3b76073641f0E571E |
| WHYPE / 18 | 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 |
| USDC / 6 | 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65 |
| Argumento codificado | 0x000000000000000000000000c80648b76312c2f0d8867811e0a4488f6ca001f6 |
| Keccak-256 da criação completa | 0x9af9c030bef42022f1026897b939c8758f6ead504b128343ba1e758f974a7b60 |
| Bloco para a estimativa | 32022476 |
| Gas estimado / teto com folga de 15% | 3259829 / 3748804 |
| Max fee / prioridade em wei por gas | 1000000000 / 0 |
| Custo máximo indicativo no bloco | 0.003748804 HYPE |

O custo é uma simulação de criação sem remetente financeiro escolhido. O limite em HYPE vale apenas para os parâmetros exibidos naquele bloco. O máximo real exige repetir a estimativa no momento da autorização, incluindo restrições de gas locais, política do implantador e eventuais custos adicionais da rede. Não somar fundos ou custos entre redes.

## Sequência de autorização

1. Obter revisão de segurança independente e reproduzir o build a partir do lockfile. Conferir as redes, planos e bytecodes por dois RPCs. Exigir hashes idênticos do código compilado e do anexo.
2. Resolver a prontidão da Testnet em autorizações distintas. Confirmar registro e modo da conta dedicada no HyperCore de teste, margem compatível com o mínimo, fontes, seis candles fechados, divergência de preços, contatos de emergência e limites. Revalidar papéis, simular a retomada e planejar liquidez V5 conforme as regras do mercado. A retomada e os depósitos são operações independentes. Não utilizar recursos Mainnet.
3. Solicitar antes de qualquer criação a rede 99801, o hash da criação, o pagador, nonce, endereço previsto, teto atualizado, riscos e finalidade. Depois de confirmação do titular, verificar recibo, finalidade, código e imutáveis em duas fontes. Repetir a bateria com carteiras independentes, compra, venda e cancelamento. Um mercado pausado não cumpre o requisito.
4. Configurar o executor com conta própria, cotação de custo, tarifa por ativo, origem permitida, dois RPCs e monitoramento. Validar proteção de chaves, estado persistente e exposição TLS. Liberar apenas a rede aprovada no registro de versões do cliente e conferir CSP. O Preview atual bloqueia POST e não faz parte desse canal de escrita.
5. Submeter a Mainnet a outra autorização, com orçamento atualizado, auditoria, dados de estabilidade e recibos Testnet. Nunca reutilizar autorização de teste. O desenho não exige migração do AMM, das reservas ou da margem. A allowance anterior do AMM não autoriza o clone.

## Rollback

Desativar a oferta da versão no cliente e a admissão do executor. Preservar o acompanhamento dos hashes já reservados. No Preview isolado, reverter o Worker prommx-239-preview a uma versão verificada ou desabilitar exclusivamente o seu subdomínio. Manter prommx-237-preview e suas observações intactos. Uma reversão do aplicativo não cancela uma autorização assinada. O titular pode cancelar o nonce ainda não consumido on-chain, aguardar a finalidade e revogar aprovações residuais do clone. A primeira transação incluída vence a corrida. Um contrato imutável já criado não é apagado pelo rollback. Em incidente, seguir o processo de emergência existente sem conceder privilégios adicionais.
