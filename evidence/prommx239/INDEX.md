# Evidências de 2.3.9

**Histórico anterior à inclusão de ERC-1271.** A implantação na rede 99901 usa os artefatos de [automation/activation239](../../automation/activation239/MAINNET.md). Os antigos arquivos de criação nesta pasta não correspondem ao contrato implantado.

Os dez relatórios estão na raiz. A pasta evidence/prommx239 contém as medições e os arquivos abaixo. Os arquivos de código e workflows reproduzem os componentes alterados e dependem do restante do repositório na branch de entrega.

| Arquivo ou grupo | Conteúdo |
|---|---|
| commits.json | Histórico incremental da implementação anterior ao empacotamento |
| public-state.json e public-recheck.json | Leituras em dois momentos, identidades, autorizações para o AMM, saldos, quórum e margem |
| signers.json | Versões e SHA-256 dos dez módulos privados e dos builds candidatos. Nenhum segredo |
| creation-99801.json e creation-99901.json | Artefatos de criação sem assinatura. Não transmitir |
| pinned-fork.json | Provas públicas e resultados locais da VM. Nenhum recibo Mainnet |
| public-preview.json | Hashes Cloudflare, consultas antes e depois, diálogos, amostras de interface e idiomas |
| local-browser.json | 20 operações locais, tempos individuais e percentis. gas é custo em wei, não unidades |
| local-executor.json | Taxas, recibos locais, recuperação por hash e 26 ensaios adversos |
| regression.json | Resultados selecionados de duas execuções completas e identificadores dos jobs |
| preview-*.jpg | Capturas do aplicativo publicado por HTTPS. Não são confirmações financeiras |
| local-*.jpg | Revisão econômica local com adaptadores EIP-1193. Não são capturas de extensões instaladas |

Para verificar, executar sha256sum -c PROMMX-2.3.9-Evidencias.zip.sha256 junto ao ZIP publicado no GitHub. Extrair em diretório vazio e executar sha256sum -c SHA256SUMS na raiz extraída. O workflow de entrega também confere todos os bytes do conteúdo e as imagens com Pillow. Os horários dos eventos estão nos logs, nos documentos e nos blocos. O ZIP usa data fixa para reprodutibilidade.
