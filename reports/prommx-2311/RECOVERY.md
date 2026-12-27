# Recuperação isolada

Os hashes públicos de referência constam em [protected.json](protected.json). Conferir cada revisão ativa e o SHA-256 dos dois módulos de cada aplicativo. Conferir a branch de origem em 8eeab8deebdcdbc98313e0864af6bb4fe9e04cf8. O [procedimento anterior](../prommx-2310/RECOVERY.md) continua válido para a 2.3.10.

Se houver incidente, fechar somente o endereço novo prommx-2311-preview. Preservar os serviços protegidos, o diário do executor, as assinaturas e as chaves. Usar os endereços protegidos para acompanhar ordens do V5. Reconciliar por contrato, conta, nonce, hash e bloco em dois RPCs antes de qualquer ação. Não reenviar operações ambíguas. Nunca tentar resgatar posições da nova pool no V5 original. Não confundir desligar a interface com cancelar uma autorização ou reverter um contrato imutável.
