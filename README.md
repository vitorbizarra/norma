<p align="center">
  <img src="docs/assets/banner.png" alt="Norma: pages of an academic work formatted by the app">
</p>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a></p>

Norma is a desktop text editor for Brazilian academic work. The page already follows ABNT, the Brazilian standard for theses, papers and reports, so you only write.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/editor-dark.png">
  <img src="docs/assets/editor-light.png" alt="Norma's editor with a numbered section, a citation, a footnote and a captioned figure">
</picture>

## The problem

In Brazil, a final paper, dissertation or thesis usually has to follow ABNT. The rules cover margins, spacing, section numbers, page numbers, citations, captions and the reference list, and they are spread across several standards.

Word does not know these rules. Students set up each one by hand, copy an old file from a friend, or find out near the deadline that the page numbers start in the wrong place. Time that should go into the text goes into the layout.

## What Norma does

The rules are the starting point, not a setting. You choose the type of work, fill in a form and write.

| By hand | In Norma |
|---|---|
| Set margins, spacing and indents | Fixed, following NBR 14724 |
| Build the cover and title page | Made from a form with your data |
| Number sections and update the table of contents | Automatic, with page numbers |
| Hide page numbers until the introduction | Automatic |
| Format each reference | Fill in the fields, and NBR 6023 formatting is applied and sorted |
| Keep citations and references in sync | Change the reference, and every citation follows |
| Number figures, tables and footnotes | Automatic, with lists of figures and tables |

This is the PDF Norma produces:

![Cover, table of contents, first text page and reference list of a sample work](docs/assets/pages.png)

## Features

**Writing**
- Templates for undergraduate final papers, specialization monographs, master's dissertations, doctoral theses, course assignments and scientific articles (NBR 6022).
- Five section levels (NBR 6024), long quotations, footnotes, lists, appendices and annexes.
- Library catalog card (ficha catalográfica), attached as an image after the title page and left out of the page count.
- List of abbreviations, put in alphabetical order for you.
- Figures, charts, photos, maps, diagrams, flowcharts, tables and *quadros* (text tables), each kind with its own numbering, caption and source.
- The choices ABNT tolerates: Times New Roman or Arial, 12 or 11 pt text, and the 2023 or 2002 citation style.
- Find and replace in the text, footnotes, captions and sources.

**Citations and references**
- Forms for books, chapters, journal articles, theses and web pages, plus free text for anything else.
- BibTeX and RIS import, from a file or pasted text. You check the list first, and duplicates are pointed out.
- Fill in a reference from its DOI or ISBN, then review it before saving.
- Cross-references to sections, figures and tables. The number follows its target, with links in the PDF and fields in Word.
- Version history on your computer: versions are saved as you edit, or by name, and you can preview and restore them.
- Access for AI assistants through MCP, off until you turn it on and limited to the documents you allow. They read the work and, if you let them, suggest changes that only go in when you accept them.
- Citations linked to the reference list. Works by the same author in the same year become 2020a and 2020b.

**Files**
- Page preview and PDF from the same engine, so they match. Zoom out and the pages sit side by side.
- DOCX export with Word's own heading styles, table of contents, captions and footnotes.
- DOCX import, so you can continue a work you have already started.
- Backup to a single `.norma` file, images and references included. It always opens as a copy and leaves your other documents alone.
- Autosave, with documents stored only on your computer.
- Updates from inside the app: it tells you about a new version and installs it when you ask.
- Temporary file cleanup in the settings, without touching your documents, history or preferences.

The interface is in Portuguese, with light and dark themes. Both also come in high contrast, soft contrast and versions for color blindness (protanopia, deuteranopia and tritanopia).

<table>
  <tr>
    <td><img src="docs/assets/data.png" alt="Form with institution, author, title and advisor"></td>
    <td><img src="docs/assets/references.png" alt="Reference list formatted under NBR 6023"></td>
  </tr>
  <tr>
    <td align="center">The form that builds the cover and title page</td>
    <td align="center">References, formatted and sorted</td>
  </tr>
</table>

## Good to know

- Norma follows the general ABNT rules. Your university may have its own guide, so check it before you submit.
- When you open an exported DOCX, let Word update the fields. That fills in the table of contents, the lists and the caption numbers.
- Word breaks lines in its own way, so the DOCX can differ from the PDF by a page or so.
- DOCX import skips the cover and the other pages before the introduction. The abstract is kept, and references come in as free text.
- So far, Norma has been tested only on Windows 10.
- When it opens, Norma asks GitHub whether there is a new version. No document is sent, and you can turn the check off under "Atualizações" in the settings, where you can also check by hand.
- The DOI and ISBN lookup only runs when you click "Buscar", or when an assistant you allowed asks for it. Only the code is sent: a DOI goes to doi.org, Crossref or DataCite; an ISBN goes to BrasilAPI and, if it has no match, to Open Library.
- An AI assistant can send what it reads to the AI service it uses. Check whether your university allows it before you give it access to a document.
- Version 0.1.0 has no updater: install the next version by hand, and the following ones will come through the app.

## Running it

Installers for Windows, macOS and Linux are on the [releases page](https://github.com/vitorbizarra/norma/releases/latest).

To build it from source, you need [Node.js](https://nodejs.org), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

```sh
git clone https://github.com/vitorbizarra/norma.git
cd norma
npm install
npm run tauri dev
```

To create the installer, run `npm run tauri build`. The first build takes a while because it compiles the typesetting engine.

### AI assistants

Norma has a [Model Context Protocol](https://modelcontextprotocol.io) server for AI assistants. In the side menu, open "Configurações", go to "Assistentes de IA", choose the documents and pick your assistant. Claude, LM Studio, VS Code and Cursor connect with one click. The ChatGPT desktop app, Gemini CLI, Claude Code, Codex and other programs that accept local servers have the steps and the values to copy. Assistants that only accept servers on the internet, such as the ChatGPT and Gemini websites, cannot reach Norma. Norma has to be open.

| Tool | What it does |
|---|---|
| `list_documents` | Lists the documents you allowed |
| `get_outline` | Shows the sections, figures and tables |
| `read_section` | Reads one section |
| `search_text` | Searches the text, notes and captions |
| `list_references` | Lists the formatted references and how often each is cited |
| `check_document` | Points out missing sources, broken citations and empty fields |
| `lookup_reference` | Looks up a DOI or ISBN |
| `render_pages` | Shows up to 4 pages as images |
| `edit_text` | Suggests replacing an excerpt |
| `insert_content` | Suggests new paragraphs, headings, lists, tables, citations and cross-references |
| `update_metadata` | Suggests changes to the abstract, keywords, abbreviations and cover data |
| `add_references` | Suggests references by fields, BibTeX, RIS, DOI or ISBN |
| `list_suggestions` | Tells which suggestions were accepted, refused or still wait |

The tools that suggest changes need "Pode sugerir mudanças", which starts turned off, and only work on the document open on screen. Each suggestion shows up beside the text for you to accept or refuse. Norma saves a version in the history before the first one you accept, and `Ctrl+Z` also undoes changes to the text. Suggestions still waiting are dropped when you close Norma.

### Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+F` / `Ctrl+H` | Find / find and replace |
| `Ctrl+Shift+C` | Insert a citation |
| `Ctrl+Alt+F` | Insert a footnote |
| `Ctrl+Enter` | Page break |
| `Ctrl+O` | Open a `.docx` or a `.norma` backup |
| `Ctrl+\` | Show or hide the sidebar |
| `Ctrl` with `+`, `-`, `0` or the mouse wheel | Zoom |

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/flow-en-dark.svg">
  <img src="docs/assets/flow-en-light.svg" alt="The editor and imported .docx files feed one document, which becomes a PDF through Typst or a .docx through Word styles">
</picture>

Norma is built with [Tauri 2](https://tauri.app), React, [TipTap](https://tiptap.dev) and Rust. The document holds only content; the layout is applied when it becomes a page. [Typst](https://typst.app) runs inside the app, so nothing else needs to be installed.

| Path | What it does |
|---|---|
| `src/editor/` | The editor and its blocks: citations, footnotes, figures, tables |
| `src/abnt/` | Templates, references and citations |
| `src/import/bibtex.ts`, `src/import/ris.ts` | Read reference files |
| `src-tauri/src/history.rs` | Stores the version history |
| `src-tauri/src/storage.rs` | Clears temporary files |
| `src-tauri/src/mcp.rs` | Connects AI assistants to the open app |
| `src/mcp/` | Answers the assistants' requests |
| `src-tauri/src/lookup.rs` | Queries the DOI and ISBN services |
| `src/abnt/numbering.ts` | Numbers sections, figures and tables |
| `src/export/model.ts` | Turns the document into the model shared by PDF and DOCX |
| `src/export/docx.ts` | Writes the DOCX |
| `src/backup.ts` | Writes and checks the `.norma` backup |
| `src/import/docx.ts` | Reads an existing DOCX |
| `src-tauri/src/abnt.typ` | The ABNT layout, in Typst. It reads the text as data, never as markup |
| `src-tauri/src/typeset.rs` | Runs Typst and returns the PDF and preview pages |

Each document is a JSON file in the app's data folder.

### Development

`npm run dev` opens only the interface in the browser. Documents go to localStorage there, and the preview and PDF do not work.

The layout tests compile sample documents. Set `NORMA_PREVIEW_DIR` to an existing folder to save each page as a PNG:

```sh
cd src-tauri
NORMA_PREVIEW_DIR=/some/folder cargo test --lib
```

If an assistant is connected to the development build, close the assistant before you compile again. On Windows, it keeps `target/debug/norma.exe` in use.

`python docs/assets/build.py` regenerates the banner, the page strip and the diagram in this README.

### Releasing

1. Set the new `version` in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`, and run `npm install` and `cargo check` to update the lock files.
2. Write the notes in `.github/release-notes/vX.Y.Z.md`: English first, then a `---` line and Portuguese.
3. Merge into `master`, then tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The release workflow builds the Windows, macOS and Linux installers and attaches them to a draft GitHub Release. Review the draft and publish it.

The workflow stops if the tag does not match the app version, or if the notes or the signing keys are missing. Installed copies see the update only after you publish the draft, so check that the `check-updater` job passed first.

#### Update signing key

Updates are signed. The public key is in `src-tauri/tauri.conf.json`, and the private one is in the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets. Keep a backup of both: without them, installed copies can never be updated again. A build without a public key works normally, but does not update itself.

## License

[GPL-3.0](LICENSE).
