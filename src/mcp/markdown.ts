// O Markdown que um assistente de IA envia vira blocos do Norma. Só entra o que o
// editor também sabe fazer; o resto é recusado, para nada sumir sem aviso.
import type { JSONContent } from "@tiptap/core";

export interface Resolver {
  /** Id da referência bibliográfica de uma chave de list_references; null se ela não existe. */
  reference: (key: string) => string | null;
  /** Identificador do título, da ilustração ou da tabela que uma referência cruzada cita. */
  target: (name: string) => { id: string; label: string };
}

type Mark = "bold" | "italic";

const ESCAPE = /^\\([\\*_[\]^|#>@`~.+-])/;
const STRONG_EM = /^\*\*\*(\S|\S[^]*?\S)\*\*\*/;
const STRONG = /^\*\*(\S|\S[^]*?\S)\*\*(?!\*)/;
const EM = /^\*(?!\*)(\S|\S[^]*?[^\s\\])\*(?!\*)/;
const CROSSREF = /^\[\[([^\]]+)\]\]/;
const CITATION = /^\[@([^\]]+)\]/;
const NARRATIVE = /^@([\w-]{4,})(?: \[([^\]]*)\])?/;

const locator = (s: string) => s.trim().replace(/^p(?:p|ágs?)?\.\s*(?=\d)/, "");

export function parseInline(source: string, resolve: Resolver): JSONContent[] {
  const out: JSONContent[] = [];
  const walk = (s: string, marks: Mark[]) => {
    let text = "";
    const flush = () => {
      if (text) out.push({ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
      text = "";
    };
    const node = (type: string, attrs: Record<string, unknown>) => {
      flush();
      out.push({ type, attrs });
    };
    let i = 0;
    while (i < s.length) {
      const rest = s.slice(i);
      let m: RegExpExecArray | null;
      if ((m = ESCAPE.exec(rest))) {
        text += m[1];
      } else if ((m = STRONG_EM.exec(rest)) || (m = STRONG.exec(rest)) || (m = EM.exec(rest))) {
        flush();
        const add: Mark[] = m[0].startsWith("***") ? ["bold", "italic"] : m[0].startsWith("**") ? ["bold"] : ["italic"];
        walk(m[1], [...new Set([...marks, ...add])]);
      } else if (rest.startsWith("^[")) {
        // A nota pode ter colchetes dentro.
        let depth = 0;
        let end = 1;
        for (; end < rest.length; end++) {
          if (rest[end] === "[") depth++;
          else if (rest[end] === "]" && --depth === 0) break;
        }
        if (end >= rest.length) throw new Error("Nota de rodapé sem o colchete final.");
        const note = rest.slice(2, end).trim();
        if (!note) throw new Error("Nota de rodapé vazia.");
        node("footnote", { text: note });
        i += end + 1;
        continue;
      } else if ((m = CROSSREF.exec(rest))) {
        const { id, label } = resolve.target(m[1].trim());
        node("crossref", { target: id, label });
      } else if ((m = CITATION.exec(rest))) {
        const [key, ...page] = m[1].split(",");
        if (m[1].includes(";")) throw new Error("Use uma citação em cada par de colchetes.");
        const refId = resolve.reference(key.trim());
        if (!refId) throw new Error(`Não há referência com a chave "${key.trim()}". Veja list_references ou use add_references.`);
        node("citation", { refId, mode: "paren", page: locator(page.join(",")) });
      } else if ((m = NARRATIVE.exec(rest)) && !/[\w.]$/.test(s.slice(0, i)) && resolve.reference(m[1])) {
        node("citation", { refId: resolve.reference(m[1]), mode: "narrative", page: locator(m[2] ?? "") });
      } else {
        text += s[i++];
        continue;
      }
      i += m[0].length;
    }
    flush();
  };
  walk(source, []);
  return out;
}

const ITEM = /^(\s*)([-*+]|\d{1,4}[.)])\s+(.*)$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const CAPTION = /^(tabela|quadro)\s*:\s*(.*)$/i;
const SOURCE = /^fonte\s*:\s*(.*)$/i;

const isTable = (lines: string[], i: number) => /^\s*\|/.test(lines[i] ?? "") && TABLE_RULE.test(lines[i + 1] ?? "");
const startsBlock = (lines: string[], i: number) => !lines[i].trim() || /^#{1,6}\s/.test(lines[i]) || /^\s*>/.test(lines[i]) || ITEM.test(lines[i]) || isTable(lines, i) || RULE.test(lines[i]);

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/(^|[^\\])\|$/, "$1")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

/** Títulos, parágrafos, listas, citações longas e tabelas. */
export function parseBlocks(source: string, resolve: Resolver): JSONContent[] {
  const lines = source.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
  if (/^\s*(?:```|~~~)/m.test(source)) throw new Error("Blocos de código não são aceitos.");
  if (/!\[[^\]]*\]\(/.test(source)) throw new Error("Imagens não são aceitas. A pessoa insere as ilustrações no Norma.");
  const paragraph = (text: string): JSONContent => {
    const content = parseInline(text, resolve);
    return { type: "paragraph", ...(content.length ? { content } : {}) };
  };
  const out: JSONContent[] = [];
  let i = 0;
  const skipBlank = (from: number) => {
    while (from < lines.length && !lines[from].trim()) from++;
    return from;
  };

  const list = (indent: number): JSONContent => {
    const ordered = /\d/.test(ITEM.exec(lines[i])![2]);
    const start = Number.parseInt(ITEM.exec(lines[i])![2], 10);
    const items: JSONContent[] = [];
    while (i < lines.length) {
      const m = ITEM.exec(lines[i]);
      if (!m || m[1].length < indent || /\d/.test(m[2]) !== ordered) break;
      if (m[1].length > indent + 1 && items.length) {
        items[items.length - 1].content!.push(list(m[1].length));
        continue;
      }
      let text = m[3];
      i++;
      while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) text += ` ${lines[i++].trim()}`;
      items.push({ type: "listItem", content: [paragraph(text.trim())] });
      // Uma linha em branco entre itens não termina a lista.
      const next = skipBlank(i);
      if (next > i && ITEM.test(lines[next] ?? "") && ITEM.exec(lines[next])![1].length >= indent) i = next;
    }
    return ordered ? { type: "orderedList", attrs: { start }, content: items } : { type: "bulletList", content: items };
  };

  const table = (kind: string, caption: string): JSONContent => {
    const head = cells(lines[i]);
    i += 2;
    const rows: string[][] = [];
    while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
    if (rows.some((r) => r.length > head.length)) throw new Error("Uma linha da tabela tem mais colunas que o cabeçalho.");
    const row = (type: string, values: string[]): JSONContent => ({
      type: "tableRow",
      content: head.map((_, k) => ({ type, content: [paragraph(values[k] ?? "")] })),
    });
    const at = skipBlank(i);
    const source = SOURCE.exec(lines[at]?.trim() ?? "");
    if (source) i = at + 1;
    return {
      type: "tableBlock",
      attrs: { kind, caption, source: source?.[1].trim() ?? "" },
      content: [{ type: "table", content: [row("tableHeader", head), ...rows.map((r) => row("tableCell", r))] }],
    };
  };

  while ((i = skipBlank(i)) < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      if (heading[1].length > 5) throw new Error("Os títulos vão até o quinto nível (#####).");
      const content = parseInline(heading[2], resolve);
      if (!content.length) throw new Error("Título vazio.");
      out.push({ type: "heading", attrs: { level: heading[1].length }, content });
      i++;
    } else if (RULE.test(line)) {
      i++;
    } else if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      const parts = quote.join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
      if (parts.length) out.push({ type: "blockquote", content: parts.map(paragraph) });
    } else if (ITEM.test(line)) {
      out.push(list(ITEM.exec(line)![1].length));
    } else if (isTable(lines, i)) {
      out.push(table("tabela", ""));
    } else {
      const caption = CAPTION.exec(line.trim());
      if (caption && isTable(lines, skipBlank(i + 1))) {
        i = skipBlank(i + 1);
        out.push(table(caption[1].toLowerCase(), caption[2].trim()));
        continue;
      }
      let text = line.trim();
      i++;
      while (i < lines.length && !startsBlock(lines, i)) text += ` ${lines[i++].trim()}`;
      out.push(paragraph(text));
    }
  }
  if (!out.length) throw new Error("O conteúdo está vazio.");
  return out;
}
