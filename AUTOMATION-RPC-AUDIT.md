# Fase 1.1 · Verificação independente de RPC
> Histórico. Em 1.3 o coordenador isolado passou a usar o Secret da Alchemy Testnet por referência. Consulte [validação e limitações atuais](MULTICHAIN-1.3.md) antes de executar qualquer procedimento abaixo.


> Atualização 1.2 em [MULTICHAIN-1.2.md](MULTICHAIN-1.2.md). Usar aplicativos Alchemy separados. Na Mainnet o diagnóstico compara a rede e os tokens configurados. O perfil V4 continua exclusivo do deployment Testnet verificado.
Base d88a22a953edfd7d3ba2c136a5548731400c7fe1. Ferramenta de terminal isolada. Nenhum Worker importa o diagnóstico. Sem alteração de bindings, banco, mercado ou signatários.

## Evidências em 20/12/2026

O endereço da [Alchemy](https://www.alchemy.com/rpc/elysium-testnet) indicado no [guia da Elysium](https://elysium.kinetiq.xyz/docs/connecting-to-elysium.md) é https://elysium-testnet.g.alchemy.com/v2/{API_KEY}. A chamada eth_chainId sem chave retornou HTTP 401 e JSON-RPC -32600, exigindo autenticação. Acesso autenticado ainda não validado. Não foi localizada configuração da Alchemy nos três serviços. Não inspecionar nem reutilizar os Secrets de assinatura.

A mesma consulta no RPC público https://testnet-rpc.elysium.kinetiq.xyz retornou 0x185d9, rede 99801. O diagnóstico público passou no bloco 37.330.848, hash `0x256652dc023b2f583cb751b37921996bdbcbcc8082f7c404d99a8a919d21a260`, 17:48:30 BRT. Contratos e papéis do perfil anterior à rotação conferidos, mercado pausado. Esse resultado não valida a Alchemy.

## Como executar sem compartilhar a chave

1. No [Dashboard da Alchemy](https://dashboard.alchemy.com/), localizar o app dedicado ao Balança com Elysium Testnet. Confirmar o hostname. Limitar a rede, a quota e os métodos do app quando o plano permitir. Não usar chave administrativa. Não cadastrar nada no Cloudflare nesta etapa.
2. Em terminal local confiável com Node 24 e Python 3, na raiz da branch atualizada, executar os comandos abaixo. No Windows, usar py -3 no lugar de python3. A entrada oculta pede apenas a API key da Alchemy. Não colar URL, chave de carteira ou frase de recuperação. Não usar navegador, CI, terminal gravado ou depuração HTTP.
3. Guardar somente o resultado resumido. BLOCKED interrompe a avaliação. PUBLIC_ONLY comprova apenas o secundário. MATCH comprova uma comparação na hora da consulta. Conferir também source. Se houver fallback, a última leitura não veio da Alchemy.
4. Para avaliar estabilidade, registrar amostras espaçadas e verificar os códigos de erro e latência no painel do provedor. Não iniciar loops de consulta. A aprovação do transporte ainda depende de validar em separado o fluxo de simulação, estimativas, nonces, recibos e histórico, além da carga normal de monitoramento. Não liberar assinatura com base nessa ferramenta.

```sh
node automation/audit/rpc.cjs --public-only
python3 automation/audit/compare.py testnet
node automation/audit/rpc.cjs --public-only mainnet
python3 automation/audit/compare.py mainnet
```

## Política do ensaio

Primário candidato Alchemy. Reserva pública Elysium Testnet. Cada um mantém fila própria. O segredo é entregue ao Node pela entrada padrão e só entra na URL na camada HTTP para o host fixo. Sem redirecionamento ou impressão da resposta bruta. Não compartilhar URLs com chave. O programa utiliza apenas eth_chainId, eth_getBlockByNumber, eth_getCode, eth_getBalance, eth_call, eth_estimateGas, eth_getTransactionCount e eth_gasPrice. Mantém os controles de leitura do projeto, valida o código e os getters no mesmo bloco numérico e compara o estado completo, o hash canônico e a âncora finalizada comum. O bloco de estado não é declarado finalizado. A idade continua abaixo de 15 segundos e o adiantamento máximo é 1,5 segundo. O contrato mantém 300 segundos.

A comparação de admissão deve passar integralmente. Só depois, numa segunda consulta ao primário, HTTP 408, 502, 503 ou 504 após as tentativas do transporte permite uma leitura nova pelo secundário. Nunca completar partes da mesma evidência em outro provedor. Não alternar para contornar 429, falha de autenticação, cadeia errada, divergência ou expiração. Uma indisponibilidade antes da admissão mantém o diagnóstico bloqueado. Não há configuração persistente nem failover em produção. O monitor continua no endpoint público. Qualquer futura integração exige rever o allowlist de bindings, autenticação de cada serviço, retenção de URLs e isolamento das cotas. Não substituir os Secrets existentes.

## Auditoria no Cloudflare

Na nova consulta, os três módulos continuam desativados para escrita. Workers.dev e previews continuam desabilitados nos dois signatários. As oito consultas de rotas e as consultas de membros, tokens, auditoria e Logpush continuam com HTTP 403.

Seguir a [lista manual](AUTOMATION-CLOUDFLARE-AUDIT.md#como-conferir-sem-fornecer-credenciais). O painel pode apresentar Domains diretamente no Worker. Avaliar rotas em cada zona, inclusive curingas. Em Account settings → Access management, conferir Members e Account API tokens. Verificar acesso comum aos dois Workers por usuários, grupos, builds e tokens pessoais dos publicadores. Revisar Audit Logs e destinos de Logpush. Registrar somente contagem, escopo, período e exceções. Não exportar logs, chaves, valores ou emails.

## Testes específicos

`node --test automation/test/rpc-audit.test.cjs` passou em oito testes sintéticos, incluindo autenticação, restrição de métodos, bloqueio de rede incorreta, reorganização, idade, falhas simultâneas e troca de provedor. O ensaio não executa transações. Para voltar ao fluxo anterior basta não executar a ferramenta.
