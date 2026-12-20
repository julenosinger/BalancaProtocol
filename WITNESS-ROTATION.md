# Revisão administrativa do Witness · Elysium Testnet

## Revisão de 20/12/2026 · operação suspensa

A simulação de atualização retornou 0x sem reversão no bloco 37.318.332, com estimativa de 110.204 unidades. A Treasury foi simulada, sem assinatura, transmissão ou alteração de papel. As consultas do AMM e mandato se confirmaram mutuamente. O diagnóstico de chaves já passou. A auditoria de permissões administrativas e das rotas por zona permanece incompleta. A ficha abaixo registra a simulação anterior e não libera assinatura.

## Estado da autorização anterior

**Aguardar a recuperação do monitor antes de assinar.** A rotação foi simulada. A Treasury ainda não a assinou por este procedimento. O código publicado não transmite transações. O roteiro operacional único está em [AUTOMATION-SETUP.md](AUTOMATION-SETUP.md). Esta ficha especifica a revisão dos passos administrativos. Uma simulação antiga não autoriza envio.

## Conferência de 20/12/2026

| Campo | Valor |
|---|---|
| Chain ID | 99801 |
| Bloco | 37306027 em 17h46min29s UTC, 14h46min29s em Brasília |
| Hash | `0xa936fd490a6c6fbb15a326fe459ff95f30549cf2878b8768696d7ff2b7f70679` |
| Treasury autorizada | `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` |
| Contrato de destino | HedgeMandate V4 `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC` |
| Contrato vinculado | BalancaAMM V4 `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8` |
| Método e seletor | `rotateObserver(address,address)` · `0x7ac45a13` |
| Primeiro argumento, observer | `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` |
| Segundo argumento, second | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` |
| Valor | 0 HYPE |
| Simulação | eth_call sem reversão, retorno `0x` |
| Estimativa | 110.214 unidades, preço observado 100.000.000 wei, produto 0,0000110214 HYPE |
| Nonce da Treasury | 10 confirmado e 10 pendente |
| Saldo da Treasury | 0,01309589025119 HYPE |
| Novo Witness | Saldo 0,001 HYPE, nonce 0, sem bytecode. O controle da carteira ainda precisa ser confirmado pelo proprietário. |
| Reconciler | Saldo 0,0004811422 HYPE |
| Posição e margem | 0 HYPE e 0 USDC, mínimo 10 USDC. Proteção expirada |
| Ordens e observações | active e pending zerados, first vazia, atestação vazia e openOrders vazio |
| Limites do mandato | 2 HYPE de posição, 0,2 HYPE residual, 10 HYPE diários, uso 0 |
| Keccak-256 do calldata | `0x033cc25e00f0392712b1e77db53c051e14a121a484a8999421c4c9a39bc26eca` |

Os ensaios anteriores com o mesmo destinatário retornaram 110.210 unidades no bloco 37292726, 110.205 no bloco 37299142, 110.208 nos blocos 37300478 e 37301681 e 110.209 no bloco 37302584. O custo é estimativo e varia com o bloco. Não fixar o nonce ou o preço de um ensaio na carteira. Usar exclusivamente os dois endereços decodificados e na ordem da ficha.

## Dados para comparação na carteira

```text
0x7ac45a130000000000000000000000001f10cc82f0007430d6c9dddfabad0cab54cde383000000000000000000000000ca54803244eb16ad50e5c1dbeeef5bad2ec8f8c4
```

A função aceita dois endereços. A ordem é Reconciler e depois Witness. O destinatário da transação é o contrato. Não enviar fundos para o novo Witness como parte desta operação.

## Efeitos exigidos após a inclusão

Conferir [HedgeMandate.sol](vault/HedgeMandate.sol#L189-L197), [a invalidação](vault/HedgeMandate.sol#L69-L73), [o vínculo do AMM](vault/BalancaAMM.sol#L41-L44) e [a ABI](vault/HedgeMandate.abi.json). O vínculo é permanente. Os hashes de runtime e os papéis estão fixados em [config.cjs](automation/config.cjs).

- Guardian permanece `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12`. O novo Witness não recebe o papel de Guardian. O Reconciler permanece inalterado. A conta dedicada, a Treasury e os demais administradores não mudam.
- O mandato emite PositionInvalidated com o remetente Treasury e sequência anterior 1. O evento Mandate tem endereço nulo, prazo 0 e limite 0. Não existe evento específico com o endereço do novo Witness. É imprescindível consultar os getters.
- A sequência vai de 1 para 2, a revisão do AMM de 6 para 7 e os dois epochs permanecem 1, se o estado anterior ainda for o mesmo. A rotação atualiza changedAt, zera positionAt, marginAt e attestation e apaga first. Os valores contábeis armazenados de position e margin não são apagados pela rotação. O crédito expira. O histórico lastObservation é conservado.
- operator passa a zero. Os getters expiry e maxOrder conservam os valores anteriores, apesar do evento de revogação. A ausência do endereço bloqueia a permissão. O mercado segue pausado e a rotação não liquida ordens.

## Evidência e interrupção

Na raiz da branch validada, usar Node 24 e `npm ci --prefix vault`. A preparação só usa leitura e simulação. Um operador técnico pode executar os comandos e entregar a saída ao proprietário.

```sh
node automation/rotation.cjs --simulate-testnet > /tmp/balanca-review.json
node automation/rotation.cjs --verify-testnet /tmp/balanca-review.json 0xHASH_DA_ROTACAO
```

Executar o segundo comando apenas após confirmação manual, com o hash real. Ele confere novamente o bloco anterior, remetente, destino, calldata, nonce, valor, recibo, inclusão, eventos, finalidade e estado no bloco e no momento da consulta. Um nó sem histórico suficiente ou sem finalidade impede a aprovação. Em dúvida, consultar o mesmo hash e nunca repetir a assinatura. Se ocorrer outra alteração antes da verificação, é necessária nova análise.

## Operator em procedimento separado

Só após um resultado FINALIZED da rotação, com outra autorização do proprietário, pode ser preparada a revisão de `configure(address,uint64,uint128)` com seletor `0x51d1ee34`.

```sh
node automation/rotation.cjs --operator-review /tmp/balanca-review.json 0xHASH_DA_ROTACAO
```

Os parâmetros exclusivos são `0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f`, `1801872000` e `500000000000000000`. Correspondem a 06/02/2027 às 00h UTC e 0,5 HYPE. Não prolongar a validade, aumentar o limite ou incluir a reautorização na rotação. A assinatura de configure não é necessária para observar uma posição. Uma autorização expirada requer nova decisão. Se uma restauração for aprovada e assinada em separado, conferir o evento Mandate, o Operator, o prazo, o limite, o epoch e a pausa. O ensaio desta restauração aconteceu somente no Anvil.

A recuperação de papéis exige outra transação manual autorizada, conforme [AUTOMATION-ROLLBACK.md](AUTOMATION-ROLLBACK.md).
