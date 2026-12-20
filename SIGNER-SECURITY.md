# Segurança dos papéis · Testnet 99801

## Decisão desta entrega

A autorização para assinar é **zero**. Nenhuma chave ou conta de assinatura faz parte dos três módulos implantados. Os Workers privados expõem somente `inspect({role, fingerprint})` via Service Binding e devolvem 404 por HTTP. O coordenador não possui uma API de envio. Os contratos aceitam ações humanas fora desse motor, portanto o monitor não controla a extensão ou o journal manual.

Cada Worker valida novamente ambiente, rede, código, vínculos, ativos, papéis, conta dedicada, estado, ordens e prazo. Ele deriva localmente o calldata ABI de uma única função e o remetente público. O Worker Witness está limitado a `attestPosition` (0xa68bc61c). O Worker Reconciler está limitado a `reconcilePosition` (0x6739b8c6). A simulação usa somente `eth_call` com valor zero e bloco numérico, mais estimativa de gas. Nunca se envia uma solicitação de carteira. Um resultado bem-sucedido não materializa first, posição, margem nem finalidade. A resposta da política é conferida contra a proposta do coordenador.

A lista de métodos está em `multi/reads.js`. O motor aceita exclusivamente os URLs testnet fixos. Redirecionamento HTTP é proibido. As respostas são limitadas a 512 KiB. Os motivos persistidos são códigos de uma lista restrita. Erros de origem, credenciais, calldata e pilhas não são repassados. Um binding de chave inesperado bloqueia o ambiente. O empacotador limita os imports de ethers a ABI e codificação e rejeita transportes de assinatura ou envio. Os testes e o módulo de pré-validação de chaves ficam fora do bundle. Os logs de ciclo só contêm o mercado, o resultado e o próximo horário.

## Witness dedicado

O runtime conferido de `HedgeMandate` V4 contém `rotateObserver(address observer,address second)` (0x7ac45a13). O primeiro argumento é o Reconciler e o segundo é o Witness. Pelo código em `vault/HedgeMandate.sol`, a Treasury só pode chamar a função com o AMM pausado. Ambos devem ser não nulos e diferentes da Treasury, da conta dedicada, do Operator atual e entre si. Os controles locais também devem excluir Guardian, Backup, Reporter e Verifier. Hoje o Witness continua sendo o Guardian. Não foi usada a chave do Guardian.

A função permite separar o Witness sem redeploy. O papel dedicado ainda pode invalidar a posição, atestar margem e endossar relatórios de fills. Restrição a uma única função exigiria a política externa do signatário ou mudança contratual. O código não impõe que o novo Witness seja diferente do Guardian. A proteção operacional deve impor essa separação.

**Efeito da rotação**. O contrato limpa operator, invalida posição, margem, attestation e first, avança sequence, atualiza changedAt e, com vínculo ativo, atualiza a revisão do AMM. A função não resolve uma ordem aberta. Antes de uma eventual rotação, conferir active, pending, nonce e histórico manual, identificar uma carteira dedicada independente, obter autorização específica e preparar uma revisão separada das permissões do Operator. A restauração de operator exige outra decisão explícita da Treasury. Não há autorização para rotacionar, reconfigurar ou retomar o mercado nesta entrega. Uma rotação sem revisão dos pins faz o monitor recusar os novos dados.

## Barreiras e limites

- O ciclo recusa configuração incompleta, divergência de rede, endereço, hash, unidade, conta, marketId, papel, vínculo ou janela. Um mercado não pausado bloqueia esta versão. A mudança de papel ou do estado no novo bloco invalida a proposta.
- A Info API e o L1Read da HyperEVM 998 são fontes técnicas distintas do mesmo ecossistema Hyperliquid. Não oferecem garantia independente de consenso. O contrato na Elysium não executa esse L1Read. A política exige coincidência da posição e da margem atual das duas fontes, instrumentos HYPE e duas casas de lote. Esta exigência é conservadora. A margem aplicada pelo V4 ainda é o menor valor entre a observação inicial e a confirmação. Margem abaixo de 10 USDC não concede crédito adicional. Um fato de risco pode ser simulado mesmo com margem insuficiente.
- O orçamento para simulação é de 500.000 unidades de gas. A checagem usa preço e saldo observados. A divergência de nonce pending e latest ou gas insuficiente classifica o resultado como bloqueado. A cota de escritas é zero. Não há autorização para reservar nonce nem para financiar gas.
- A função offline `key-preflight.cjs` deriva somente o endereço público com ethers, compara o endereço com o pin, o papel atual e as exclusões. Testada com chaves efêmeras. Não é um serviço de assinatura e não foi implantada. Não se deve inserir qualquer Secret nesta versão.
- O stop no D1 bloqueia novas observações e o uso de resultados após troca de geração. Não cancela transações já transmitidas. Serviços de políticas não têm acesso ao D1 e não possuem a capacidade de assinar, mesmo se um coordenador pedir. Desabilitar apenas o cron não cancela o alarme já persistido.
- Acompanhamento de recibos de referência lê hash, nonce quando conhecido, bloco, identidade, evento e estado. A ausência de recibo é incerta. Uma reorganização invalida o checkpoint. O journal manual permanece independente.

## Antes de qualquer versão com assinatura

Faltam aprovação expressa, Witness independente, provisionamento segregado, políticas em cada signatário com controle independente de stop, reservas persistentes por remetente e nonce, teto financeiro aprovado e registro imutável pré-envio. Simular quedas após assinatura e transmissão com uma implementação ativa autorizada antes de considerá-la utilizável. Nunca inferir sucesso de um hash ou repetir envio desconhecido. A Fase 1 não armazena nem produz payloads assinados. Nenhuma conclusão sobre fills públicos, liquidação ou execução de ordens pode ser extraída dos testes de posição.
