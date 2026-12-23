<p align="center">
  <img src="docs/assets/banner.png" alt="Norma: páginas de um trabalho acadêmico formatadas pelo app">
</p>

<p align="center"><a href="README.md">English</a> · <b>Português</b></p>

O Norma é um editor de texto para trabalhos acadêmicos, feito para o computador. A página já segue a ABNT, então você só escreve.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/editor-dark.png">
  <img src="docs/assets/editor-light.png" alt="Editor do Norma com seção numerada, citação, nota de rodapé e figura com legenda">
</picture>

## O problema

TCC, dissertação e tese quase sempre precisam seguir a ABNT. As regras tratam de margens, espaçamento, numeração de seções e páginas, citações, legendas e referências, e estão espalhadas por várias normas.

O Word não conhece essas regras. Cada estudante configura uma por uma, copia o arquivo antigo de alguém ou descobre perto da entrega que a numeração começa na página errada. O tempo que deveria ir para o texto vai para a formatação.

## O que o Norma resolve

As regras são o ponto de partida, não uma configuração. Você escolhe o tipo de trabalho, preenche um formulário e escreve.

| Na mão | No Norma |
|---|---|
| Configurar margens, espaçamentos e recuos | Fixos, conforme a NBR 14724 |
| Montar capa e folha de rosto | Saem de um formulário com os seus dados |
| Numerar seções e atualizar o sumário | Automático, com as páginas |
| Esconder o número das páginas até a introdução | Automático |
| Formatar cada referência | Você preenche os campos, e ela sai na NBR 6023 e em ordem alfabética |
| Manter citações e referências iguais | Mude a referência, e todas as citações acompanham |
| Numerar figuras, tabelas e notas | Automático, com listas de figuras e de tabelas |

Este é o PDF que o Norma gera:

![Capa, sumário, primeira página do texto e referências de um trabalho de exemplo](docs/assets/pages.png)

## Funcionalidades

**Escrita**
- Modelos de TCC, monografia de especialização, dissertação, tese, trabalho de disciplina e artigo científico (NBR 6022).
- Cinco níveis de seção (NBR 6024), citação longa, notas de rodapé, listas, apêndices e anexos.
- Ficha catalográfica da biblioteca, anexada como imagem após a folha de rosto e fora da contagem das páginas.
- Lista de siglas, com a ordem alfabética automática.
- Figura, gráfico, fotografia, mapa, esquema, fluxograma, tabela e quadro, cada tipo com numeração, título e fonte.
- As opções que a ABNT tolera: Times New Roman ou Arial, texto em 12 ou 11 pt e citações no estilo de 2023 ou de 2002.
- Localizar e substituir no texto, nas notas de rodapé, nas legendas e nas fontes.

**Citações e referências**
- Formulários para livro, capítulo, artigo de periódico, trabalho acadêmico e página da internet, e texto livre para o resto.
- Importação de BibTeX e RIS, por arquivo ou texto colado. Você confere a lista antes, e as repetidas são apontadas.
- Preenchimento por DOI ou ISBN, para você revisar antes de salvar.
- Referência cruzada a seções, figuras e tabelas. O número acompanha o item, com link no PDF e campo no Word.
- Histórico de versões no seu computador: elas são guardadas durante a edição, ou com um nome, e dá para ver e restaurar cada uma.
- Acesso para assistentes de IA, por MCP: vem desligado e só vale para os documentos que você liberar. Eles leem o trabalho e, se você permitir, sugerem mudanças, que só entram quando você aceita.
- Citações ligadas à lista de referências. Obras do mesmo autor no mesmo ano viram 2020a e 2020b.

**Arquivos**
- Prévia das páginas e PDF feitos pelo mesmo motor, então são iguais. Ao diminuir o zoom, as páginas ficam lado a lado.
- Exportação em DOCX com os títulos, o sumário, as legendas e as notas do próprio Word.
- Importação de DOCX, para continuar um trabalho já começado.
- Backup em um único arquivo `.norma`, com imagens e referências. Ele sempre abre como cópia, sem mexer nos outros documentos.
- Salvamento automático, com os documentos guardados só no seu computador.
- Atualização dentro do app: ele avisa quando há versão nova e instala quando você pedir.
- Limpeza dos arquivos temporários nas configurações, sem tocar nos documentos, no histórico nem nas preferências.

A interface é em português, com tema claro e escuro. Os dois também têm alto contraste, contraste suave e versões para daltonismo (protanopia, deuteranopia e tritanopia).

<table>
  <tr>
    <td><img src="docs/assets/data.png" alt="Formulário com instituição, autor, título e orientador"></td>
    <td><img src="docs/assets/references.png" alt="Lista de referências formatada pela NBR 6023"></td>
  </tr>
  <tr>
    <td align="center">O formulário que monta a capa e a folha de rosto</td>
    <td align="center">Referências formatadas e em ordem</td>
  </tr>
</table>

## Bom saber

- O Norma segue as regras gerais da ABNT. Sua universidade pode ter um manual próprio, então confira antes de entregar.
- Ao abrir um DOCX exportado, deixe o Word atualizar os campos. É isso que preenche o sumário, as listas e os números das legendas.
- O Word quebra as linhas do jeito dele, então o DOCX pode variar uma página ou outra em relação ao PDF.
- A importação de DOCX deixa de fora a capa e as demais páginas antes da introdução. O resumo é mantido, e as referências entram como texto livre.
- Até agora, o Norma só foi testado no Windows 10.
- Ao abrir, o Norma pergunta ao GitHub se há versão nova. Nenhum documento é enviado, e dá para desligar a verificação em "Atualizações", nas configurações, onde também dá para verificar quando quiser.
- A busca por DOI ou ISBN só acontece quando você clica em Buscar, ou quando um assistente com acesso pede. Só o código é enviado: o DOI, ao doi.org, à Crossref ou à DataCite; o ISBN, à BrasilAPI e, se ela não achar, à Open Library.
- O assistente de IA pode enviar o que lê ao serviço de IA que ele usa. Antes de liberar um documento, confira se a sua universidade permite.
- A versão 0.1.0 não tem atualizador: instale a próxima à mão, e as seguintes chegam pelo app.

## Como rodar

Os instaladores para Windows, macOS e Linux estão na [página de releases](https://github.com/vitorbizarra/norma/releases/latest).

Para compilar, você precisa de [Node.js](https://nodejs.org), [Rust](https://rustup.rs) e dos [pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/) para o seu sistema.

```sh
git clone https://github.com/vitorbizarra/norma.git
cd norma
npm install
npm run tauri dev
```

Para gerar o instalador, use `npm run tauri build`. A primeira compilação demora, porque inclui o motor de diagramação.

### Assistentes de IA

O Norma tem um servidor [Model Context Protocol](https://modelcontextprotocol.io) para assistentes de IA. No menu lateral, abra "Configurações", vá em "Assistentes de IA", escolha os documentos e o assistente que você usa. Claude, LM Studio, VS Code e Cursor conectam com um clique. O ChatGPT para computador, o Gemini CLI, o Claude Code, o Codex e outros programas que aceitam servidores locais têm o passo a passo e os valores para copiar. Assistentes que só aceitam servidores na internet, como os sites do ChatGPT e do Gemini, não alcançam o Norma. O Norma precisa estar aberto.

| Tool | O que faz |
|---|---|
| `list_documents` | Lista os documentos liberados |
| `get_outline` | Mostra as seções, figuras e tabelas |
| `read_section` | Lê uma seção |
| `search_text` | Busca no texto, nas notas e nas legendas |
| `list_references` | Lista as referências formatadas e quantas vezes cada uma é citada |
| `check_document` | Aponta fontes que faltam, citações quebradas e campos vazios |
| `lookup_reference` | Busca por DOI ou ISBN |
| `render_pages` | Mostra até 4 páginas como imagem |
| `edit_text` | Sugere trocar um trecho |
| `insert_content` | Sugere parágrafos, títulos, listas, tabelas, citações e referências cruzadas |
| `update_metadata` | Sugere mudanças no resumo, nas palavras-chave, nas siglas e nos dados da capa |
| `add_references` | Sugere referências por campos, BibTeX, RIS, DOI ou ISBN |
| `list_suggestions` | Diz quais sugestões foram aceitas, recusadas ou ainda esperam |

As tools que sugerem mudanças dependem da opção "Pode sugerir mudanças", que vem desligada, e só funcionam no documento aberto na tela. Cada sugestão aparece ao lado do texto, para você aceitar ou recusar. O Norma guarda uma versão no histórico antes da primeira que você aceita, e `Ctrl+Z` também desfaz as mudanças no texto. As sugestões que ainda esperam são descartadas ao fechar o Norma.

### Atalhos

| Teclas | Ação |
|---|---|
| `Ctrl+F` / `Ctrl+H` | Localizar / localizar e substituir |
| `Ctrl+Shift+C` | Inserir citação |
| `Ctrl+Alt+F` | Inserir nota de rodapé |
| `Ctrl+Enter` | Quebra de página |
| `Ctrl+O` | Abrir um `.docx` ou um backup `.norma` |
| `Ctrl+\` | Mostrar ou esconder o menu lateral |
| `Ctrl` com `+`, `-`, `0` ou a roda do mouse | Zoom |

## Como funciona

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/flow-pt-BR-dark.svg">
  <img src="docs/assets/flow-pt-BR-light.svg" alt="O editor e os arquivos .docx importados formam um documento, que vira PDF pelo Typst ou .docx com estilos do Word">
</picture>

O Norma é feito com [Tauri 2](https://tauri.app), React, [TipTap](https://tiptap.dev) e Rust. O documento guarda só o conteúdo; o layout é aplicado quando ele vira página. O [Typst](https://typst.app) roda dentro do app, então não é preciso instalar mais nada.

| Caminho | O que faz |
|---|---|
| `src/editor/` | O editor e seus blocos: citações, notas, figuras, tabelas |
| `src/abnt/` | Modelos, referências e citações |
| `src/import/bibtex.ts`, `src/import/ris.ts` | Leem arquivos de referências |
| `src-tauri/src/history.rs` | Guarda o histórico de versões |
| `src-tauri/src/storage.rs` | Limpa os arquivos temporários |
| `src-tauri/src/mcp.rs` | Liga os assistentes de IA ao app aberto |
| `src/mcp/` | Responde aos pedidos dos assistentes |
| `src-tauri/src/lookup.rs` | Consulta os serviços de DOI e ISBN |
| `src/abnt/numbering.ts` | Numera seções, figuras e tabelas |
| `src/export/model.ts` | Converte o documento no modelo usado pelo PDF e pelo DOCX |
| `src/export/docx.ts` | Escreve o DOCX |
| `src/backup.ts` | Escreve e confere o backup `.norma` |
| `src/import/docx.ts` | Lê um DOCX existente |
| `src-tauri/src/abnt.typ` | O layout ABNT, em Typst. Ele lê o texto como dado, nunca como marcação |
| `src-tauri/src/typeset.rs` | Executa o Typst e devolve o PDF e as páginas da prévia |

Cada documento é um arquivo JSON na pasta de dados do app.

### Desenvolvimento

`npm run dev` abre só a interface, no navegador. Ali os documentos ficam no localStorage, e a prévia e o PDF não funcionam.

Os testes de diagramação compilam documentos de exemplo. Defina `NORMA_PREVIEW_DIR` com uma pasta que já exista para salvar cada página em PNG:

```sh
cd src-tauri
NORMA_PREVIEW_DIR=/alguma/pasta cargo test --lib
```

Se um assistente estiver conectado à versão de desenvolvimento, feche-o antes de compilar de novo. No Windows, ele mantém o `target/debug/norma.exe` em uso.

`python docs/assets/build.py` gera de novo o banner, a faixa de páginas e o diagrama deste README.

### Como lançar uma versão

1. Troque a `version` em `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e `package.json`, e rode `npm install` e `cargo check` para atualizar os arquivos de lock.
2. Escreva as notas em `.github/release-notes/vX.Y.Z.md`: primeiro em inglês, depois uma linha `---` e o português.
3. Leve para a `master`, crie a tag e envie: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. O workflow de release gera os instaladores para Windows, macOS e Linux e os anexa a um rascunho de GitHub Release. Revise o rascunho e publique.

O workflow para se a tag for diferente da versão do app ou se faltarem as notas ou as chaves de assinatura. Quem já instalou só vê a atualização depois que você publica o rascunho, então confira antes se o job `check-updater` passou.

#### Chave de assinatura

As atualizações são assinadas. A chave pública fica em `src-tauri/tauri.conf.json`, e a privada, nos secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` do repositório. Guarde uma cópia dos dois: sem eles, quem já instalou nunca mais recebe atualizações. Uma compilação sem chave pública funciona normalmente, mas não se atualiza.

## Licença

[GPL-3.0](LICENSE).
