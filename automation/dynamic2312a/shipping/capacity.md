# PROMMX 2.3.12A · Leituras públicas e histórico

## Montagem reproduzível

A partir da raiz do checkout, usar Node 22 atualizado, o lock de `vault` e um diretório vazio. Os dois construtores usam criação exclusiva e recusam sobrescritas. A configuração de teste do workerd utiliza o mesmo diretório de laboratório autenticado de `history-native.cjs`.

```sh
npm ci --prefix vault --ignore-scripts
src=automation/dynamic2312a/shipping
out=$(mktemp -d)
node "$src/capacity-build.cjs" "$out"
node "$src/capacity-provider.cjs" "$out"
node --test "$src/capacity.test.cjs" "$src/capacity-provider.test.cjs"
node "$src/capacity-native.cjs" "$lab"
(cd "$out" && sha256sum * | LC_ALL=C sort -k 2)
```

O ensaio nativo isola a saída de rede e usa registros de teste. A aprovação desse ensaio comprova apenas o comportamento do software. A aferição pública, a segregação física de cota e a ativação privada permanecem verificações independentes.

## Ligações internas

| Módulo gerado | Destino | Escopo |
| --- | --- | --- |
| `capacity.mjs` | Serviço comum `RPC_CAPACITY` | Classe `ReadBudget`, namespace SQLite `READ_BUDGET`, variável JSON `READ_LIMITS` do perfil comum |
| `archive-capacity.mjs` | Serviço `ARCHIVE_CAPACITY` | Mesma classe em **outro** namespace SQLite, perfil exclusivo de histórico |
| `history-reader.mjs` | Serviço `PUBLIC_READ` | Classe `PublicWindows`, namespace `PUBLIC_WINDOWS`, ligações `RPC_CAPACITY` e `LEGACY_READ` |
| `history-archive.mjs` | Serviço privado `ARCHIVE_EGRESS` | Confere certificado, plano, janela, método e conta. Encaminha à ligação privada `ARCHIVE_UPSTREAM` |
| `history-provider.mjs` | Processo Node do provedor independente | Adaptador com método `fetch` e sem servidor HTTP. O host privado integra o transporte autenticado da ligação |
| `capacity.json` | Manifesto | Perfis, versões, identidades e hashes do código de referência |

Manter o encaminhamento de `LEGACY_READ` para o serviço original em ligação separada, sem realimentar `PUBLIC_READ`. Preservar os controles do consumidor e as ligações opcionais de monitoria `MAINNET_STATUS` e `TESTNET_STATUS`. Não criar rotas públicas para os módulos. O serviço `PUBLIC_READ` recebe somente GET anônimo na origem fixa do Preview e remove credenciais no encaminhamento. As respostas de mercado são informativas. A flag `executable` permanece falsa, inclusive com livro bilateral.

O controlador comum agrupa as duas redes por origem física, preserva 688 unidades por minuto para R0 e 130 para R1, sob o teto conjunto de 1200. O custo de 520 excede a folga residual de 382. O caminho de histórico exige recusa local `NO_HEADROOM` e confirmação de cancelamento antes de usar o controlador independente. A página de execuções de peso 120 usa o arquivo quando há segregação comprovada, ou o controlador comum em R3. Qualquer resposta ambígua, recusa HTTP, falha de confirmação ou prazo vencido impede reenvio automático após autorização de saída.

O provedor de arquivo dispõe de 1200 unidades **próprias**, uma vaga de saída e até dois inícios por segundo para ambas as redes. A cota comporta duas páginas de 520 e uma de 120 em um minuto. Excedentes são limitados. Não instalar controladores duplicados para contornar o teto. Preservar o namespace, débitos, circuitos e o relógio em uma atualização autorizada.

## Evidência independente de capacidade

O operador precisa verificar o contrato do provedor e a independência dos IPs e das cotas externas em ambas as redes, incluindo qualquer NAT, proxy ou tráfego concorrente. A entidade revisora deve administrar uma chave distinta da chave operacional do provedor. A aprovação da infraestrutura exige retenção das evidências externas do contrato e do tráfego. Um endereço local distinto sozinho é insuficiente.

Instalar o mesmo objeto JSON público `ARCHIVE_TRUST` no leitor e no gateway somente após a verificação externa. `authority` e `lease.provider` são chaves públicas P-256 SPKI em Base64 padrão. `liveQuota` e `lease.archiveQuota` são identificadores distintos de 32 bytes em hexadecimal minúsculo, sem credenciais. `lease.from` e `lease.until` são instantes inteiros UTC em milissegundos. A validade inclui o prazo original completo. As assinaturas usam ECDSA P-256, SHA-256, formato bruto de 64 bytes em Base64, sobre UTF-8 de `JSON.stringify` do vetor ordenado. Não colocar chave privada, token ou recibo no navegador, código, pacote ou log.

A autoridade assina três vetores. O primeiro fornece `ARCHIVE_TRUST.signature`. O segundo fornece `certificate` exclusivamente para a interface local certificada no provedor. O terceiro fornece `review.signature`, que vincula o certificado e a cota às evidências de saída e aos contratos independentes.

```js
['PROMMX2312A_HISTORY_V1', liveQuota, archiveQuota, provider,
 'HYPER_INFO', 'HYPER_INFO_TEST', 1200, from, until]

['PROMMX2312A_BIND_V1', liveQuota, archiveQuota, provider, localAddress,
 from, until, accountMainnet, accountTestnet]

['PROMMX2312A_EGRESS_V1', reviewerSha256, trust.signature, certificate,
 review.sharedContract, review.archiveContract, review.sharedEgress, review.archiveEgress, review.observed]
```

Obter `reviewerSha256`, o SHA-256 dos bytes DER da chave pública da autoridade, de uma referência aprovada fora do pacote. Os campos `review.sharedContract` e `review.archiveContract` contêm os resumos dos dois contratos de cota. Os três resumos usam hexadecimal minúsculo de 64 caracteres. Os campos `review.sharedEgress` e `review.archiveEgress` são os IPs de saída distintos observados e `review.observed` é o instante UTC da comprovação em milissegundos dentro da validade da cota. A revisão externa deve cobrir traduções de endereço, compartilhamento físico e todos os consumidores. O verificador depende dessa revisão para confirmar o estado da infraestrutura.

O processo independente provisiona uma `CryptoKey` P-256 privada, não exportável e restrita à operação de assinar. O host injeta a chave por referência, junto ao certificado, sem transmitir a chave ao gateway. As contas são as do plano público fixado em cada rede. A autoridade deve validar os dois operadores e os dois contratos de cota antes de assinar.

```js
import {enrollArchive, createProvider} from './history-provider.mjs'
const packet = {trust, localAddress, certificate, review}
const ARCHIVE_TRUST = await enrollArchive(packet, reviewerSha256)
const adapter = await createProvider({...packet, signingKey}, reviewerSha256)
```

Integrar `adapter.fetch` apenas ao transporte privado autenticado designado como `ARCHIVE_UPSTREAM`. Manter intactos URL oficial, método POST, JSON canônico, `X-Archive-Challenge`, `X-Archive-Deadline` e prazo da requisição. O adaptador envia ao Info somente conteúdo JSON e cabeçalhos de transporte, confere a interface local e a sessão TLS, verifica a forma dos registros e devolve os bytes da resposta com `X-Archive-Receipt`. O leitor verifica a assinatura do provedor sobre o vetor abaixo. Os dois resumos usam SHA-256 sobre os bytes exatos, em Base64 padrão.

```js
['PROMMX2312A_PAGE_V1', archiveQuota, network, nonce, deadline,
 requestSha256Base64, responseSha256Base64]
```

Uma página no limite de linhas mantém o estado `BOUNDARY`. Falta de cota, de infraestrutura ou de evidência mantém o histórico incompleto. O leitor informa `ledgerAvailable`, `fillsAvailable`, `historyStatus` e o intervalo efetivamente observado. Sem uma página confirmada, os valores indisponíveis de funding permanecem nulos. O circuito respeita `Retry-After`. A ausência verdadeira de liquidez só é classificada sobre livro válido e recente. Uma falha de transporte ou dado vencido mantém o caminho indisponível.

## Validação privada consolidada

Verificar os hashes do pacote, a identidade de cada ligação, a persistência dos namespaces, os dois contratos de cota, a interface externa observada, a autoridade e as datas dos certificados. Comparar as respostas reais das três consultas de histórico nas duas redes com amostras independentes de mesmos limites e contas. Confirmar a conservação dos débitos de R0 e R1 sob carga concorrente e durante reinício, a não repetição após erro e a renovação posterior à expiração de uma janela. Registrar resultados negativos e latências separadamente. Nenhum construtor ou teste deste conjunto publica, cria serviços ou autoriza operação financeira.
