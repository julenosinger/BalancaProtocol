# Fase 1.1 · revisão da rotação manual do Witness

**Operação ainda não autorizada.** Este é o procedimento único para revisão. Não há transação transmitida, autorização para gastar ou ativação de signatários. A decisão sobre a rotação cabe exclusivamente ao proprietário. A revisão de custódia da conta e das rotas em [AUTOMATION-CLOUDFLARE-AUDIT.md](AUTOMATION-CLOUDFLARE-AUDIT.md) ainda está incompleta.

## Revalidação de 20/12/2026 às 17:40:29 BRT

**Ficha histórica, sem assinatura.** Bloco 37.329.747, hash `0x3d1ceee41b54f7e05b3bb44031fb9778fee58a8f1ae8aa27886eb39beda732b0`. Simulação atualizada com o código 2257481 e os [limites verificados](AUTOMATION-HANDOVER.md). Conferidos os endereços, bytecodes, vínculos e argumentos da tabela abaixo. Mercado pausado. Guardian ainda é o Witness. Operator ainda configurado. Sequência 1, revisão 6, ambas as epochs 1, posição e margem zero, sem ordens abertas ou primeira observação pendente.

Retorno eth_call `0x`, estimativa de 110.200 unidades a 100.000.000 wei, custo estimado 0,00001102 HYPE, nonce 10 tanto confirmado quanto pendente. Sem envio. Repetir a simulação quando a auditoria e a autorização forem concluídas. Não fixar nonce, preço ou gas. Usar um arquivo novo e preservar a ficha usada na eventual assinatura.

## Conferência anterior de 20/12/2026

Simulação por leitura no bloco 37.322.873 da Elysium Testnet, 16:49:01 BRT. O bloco tinha hash `0x9dffabc4873d9edeeaf4f74af0e7dbfd76fb09310fddf59af2a5a06e5f53a212`. A ABI decodificou os dois endereços na ordem abaixo. O bytecode e os getters recíprocos conferiram.

| Campo | Valor esperado |
|---|---|
| Rede | Elysium Testnet, 99801 |
| Remetente Treasury | `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` |
| Destinatário HedgeMandate V4 | `0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC` |
| AMM vinculado | `0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8` |
| Valor enviado | 0 HYPE |
| Função | `rotateObserver(address,address)` |
| Seletor | `0x7ac45a13` |
| 1. observer, Reconciler mantido | `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383` |
| 2. second, Witness dedicado | `0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4` |
| Resultado eth_call | `0x`, sem reversão |
| Gas estimado | 110.200 unidades a 100.000.000 wei por unidade, estimativa de 0,00001102 HYPE |
| Treasury | 0,01309589025119 HYPE, nonce confirmado e pendente 10 |
| Witness dedicado | 0,001 HYPE, nonce 0 e código vazio |
| Reconciler | 0,0004811422 HYPE na consulta do mandato |
| Estado | Pausado, posição e margem zero. Sem first, active, pending, attestation ou ordem aberta. Piso de 10 USDC preservado. |

O calldata deve corresponder a este valor, com Keccak-256 `0x033cc25e00f0392712b1e77db53c051e14a121a484a8999421c4c9a39bc26eca`.

```text
0x7ac45a130000000000000000000000001f10cc82f0007430d6c9dddfabad0cab54cde383000000000000000000000000ca54803244eb16ad50e5c1dbeeef5bad2ec8f8c4
```

## Procedimento condicionado à autorização do proprietário

1. **Antes de assinar**, concluir a conferência administrativa e de rotas. Preservar os dois Secrets e os quatro bloqueios. Confirmar que o proprietário autorizou exclusivamente a rotação. Não prosseguir com autorização genérica, falha de RPC, divergência de endereço ou operação incerta.
2. **Atualizar a simulação** imediatamente antes da assinatura usando o comando de leitura abaixo em uma cópia confiável do commit entregue, com Node 24 e dependências do lock de vault. Guardar o JSON localmente. Conferir rede 99801, papéis, pausa, ausência de ordens e observações, nonce pendente igual ao confirmado, sequência 1, revisão 6, epochs 1 e os limites. Os custos e o nonce da tabela são medições históricas. Não os fixar na carteira. Se o estado mudou, interromper e revisar.
3. **Conectar apenas a Treasury** na rede Elysium Testnet. O aplicativo manual não oferece essa função. Abrir o [Remix oficial](https://remix.ethereum.org/), criar um arquivo chamado rotateObserver.abi e copiar o conteúdo integral da [ABI mínima](automation/controlled/rotateObserver.abi), derivada da [ABI V4](vault/HedgeMandate.abi.json). Manter o arquivo ativo. Em Deploy & Run, escolher Browser Extension e conferir a rede e a conta na carteira. Não importar nenhuma chave no Remix.
4. **Carregar o contrato existente** em Deployed Contracts → Add Contract, anteriormente At Address. Colar somente o HedgeMandate da tabela. Não clicar em Deploy. Conferir o endereço carregado. Abrir rotateObserver. Colar primeiro o Reconciler em observer e depois o novo Witness em second. Deixar Value em 0.
5. **Conferir a prévia da carteira** antes de qualquer confirmação. A operação deve ser uma chamada única àquele mandato, com valor zero, seletor e dois parâmetros idênticos à ficha. Comparar os dados hexadecimais se a extensão não decodificar a função. Se não for possível conferir, rejeitar. Não aprovar outros métodos. Só com todas as condições satisfeitas, o proprietário poderá confirmar a rotação uma única vez. Há custo de gas. Guardar o hash público. Se o resultado for incerto, consultar esse hash e o nonce antes de qualquer nova decisão.
6. **Exigir finalidade e estado.** Verificar no [explorador](https://testnet.elysium.kinetiq.xyz/) e no segundo comando abaixo. Conferir os eventos, o bloco canônico e os getters. Aguardar FINALIZED. Se o provedor não servir o histórico, manter tudo suspenso. Não assinar novamente.
7. **Manter a pausa e o Operator revogado.** Só depois da verificação, preparar a revisão do monitor pós-rotação em modo de leitura. O monitor atual deve bloquear a troca inesperada de papéis. A rotação não autoriza publicação de uma versão com assinatura, nenhum ciclo público ou restauração do Operator.

Antes da assinatura, apenas simulação e gravação local da ficha de revisão.

```sh
node automation/rotation.cjs --simulate-testnet > review.json
```

Após eventual inclusão, usar a ficha gerada imediatamente antes da operação e substituir o marcador pelo hash público efetivo.

```sh
node automation/controlled/profile.cjs review.json 0xHASH_DA_ROTACAO
```

## Efeitos e critérios de parada

- [HedgeMandate V4](vault/HedgeMandate.sol#L189-L197) mantém o Reconciler e muda o Witness. O Guardian continua `0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12`. A Treasury, a conta dedicada, o Backup, o Reporter e o Verifier permanecem iguais.
- Exigir PositionInvalidated com Treasury e sequência anterior 1, e Mandate com endereço e valores nulos. Não existe evento com o novo Witness. Conferir os getters no bloco do recibo e na leitura atual.
- Sequência 1 → 2, revisão do AMM 6 → 7, epoch e roleEpoch continuam 1. A rotação zera positionAt, marginAt e attestation, apaga first, atualiza changedAt e elimina o crédito das observações. Os valores contábeis anteriores não são apagados.
- O endereço do Operator passa a zero. maxOrder e expiry conservam 0,5 HYPE e 06/02/2027 às 00:00 UTC sem autorização efetiva. Não executar configure. O limite de posição é 2 HYPE, o residual é 0,2 HYPE e o diário é 10 HYPE. O mercado fica pausado.
- Divergência, reversão ou reorganização exigem interrupção e revisão do mesmo hash. [Rollback](AUTOMATION-ROLLBACK.md) do software não desfaz uma rotação. Uma eventual correção administrativa exige outra autorização expressa, outra simulação e assinatura manual separada. Nunca automatizar a chave Guardian.

Referência da interface externa em [Remix, Deploy & Run](https://remix-ide.readthedocs.io/en/latest/run.html). A carteira real não foi conectada neste ensaio.
