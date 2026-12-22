// Converte o documento do editor no modelo neutro que alimenta o PDF (Typst)
// e o DOCX: blocos simples com trechos formatados.
import type { JSONContent } from "@tiptap/core";
import { kindById, LIST_ORDER } from "../abnt/illustrations";
import { disambiguate, formatCitation, formatReference, sortReferences, type Run } from "../abnt/references";
import { isArticle } from "../abnt/templates";
import type { NormaDoc } from "../types";

export type Block =
  | { t: "h"; level: number; number: string; runs: Run[]; post?: "apendice" | "anexo" }
  | { t: "p"; runs: Run[] }
  | { t: "quote"; paras: Run[][] }
  | { t: "list"; ordered: boolean; items: Run[][] }
  | { t: "figure"; kind: string; label: string; img: string; width: number; natW: number; natH: number; caption: Run[]; source: Run[] }
  | { t: "table"; kind: string; label: string; header: boolean; rows: Run[][][]; caption: Run[]; source: Run[] }
  | { t: "break" };

export interface Abstract {
  title: string;
  paras: Run[][];
  keywordsLabel: string;
  keywords: string;
}

export interface ExportModel {
  layout: "academic" | "article";
  settings: { font: string; size: number; small: number; indent: number };
  meta: {
    institution: string;
    course: string;
    author: string;
    title: string;
    subtitle: string;
    titleEn: string;
    authorNote: string;
    city: string;
    year: string;
    advisor: string;
    coadvisor: string;
    nature: string;
  };
  pre: {
    cover: boolean;
    approval: { date: string; examiners: { name: string; institution: string }[] } | null;
    dedication: string | null;
    acknowledgments: Run[][] | null;
    epigraph: { text: string; author: string } | null;
    abstracts: Abstract[];
    lists: { title: string; kind: string }[];
    toc: boolean;
  };
  body: Block[];
  references: Run[][];
  /** Apêndices e anexos, depois das referências. */
  post: Block[];
  /** Imagens em base64, por nome de arquivo (img1.png…). */
  images: Record<string, string>;
}

const upper = (s: string) => s.toLocaleUpperCase("pt-BR");
const or = (v: string, hole: string) => (v.trim() ? v.trim() : hole);
const paras = (s: string): Run[][] =>
  s
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => [{ s: p }]);
const textRuns = (s: string): Run[] => (s.trim() ? [{ s: s.trim() }] : []);
const letter = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : `${String.fromCharCode(65 + Math.floor(n / 26) - 1)}${String.fromCharCode(65 + (n % 26))}`);

function inlineRuns(nodes: JSONContent[] | undefined, doc: NormaDoc): Run[] {
  const runs: Run[] = [];
  for (const n of nodes ?? []) {
    if (n.type === "text") {
      const marks = new Set((n.marks ?? []).map((m) => m.type));
      runs.push({
        s: n.text ?? "",
        ...(marks.has("bold") && { b: true }),
        ...(marks.has("italic") && { i: true }),
        ...(marks.has("underline") && { u: true }),
        ...(marks.has("superscript") && { sup: true }),
        ...(marks.has("subscript") && { sub: true }),
      });
    } else if (n.type === "hardBreak") {
      runs.push({ s: "", br: true });
    } else if (n.type === "citation") {
      const ref = doc.references.find((r) => r.id === n.attrs?.refId);
      runs.push({ s: formatCitation(ref, n.attrs?.mode ?? "paren", n.attrs?.page ?? "", doc.settings.citationStyle) });
    } else if (n.type === "footnote") {
      const text = String(n.attrs?.text ?? "").trim();
      if (text) runs.push({ s: "", fn: text });
    }
  }
  return runs;
}

const textOf = (runs: Run[]) => runs.map((r) => r.s).join("");

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/webp": "webp",
};

interface Built {
  body: Block[];
  post: Block[];
  images: Record<string, string>;
}

function buildBlocks(doc: NormaDoc): Built {
  const body: Block[] = [];
  const post: Block[] = [];
  const images: Record<string, string> = {};
  const counters = [0, 0, 0, 0, 0];
  const postCount = { apendice: 0, anexo: 0 };
  let out = body;

  const cellRuns = (cell: JSONContent): Run[] => {
    const runs: Run[] = [];
    (cell.content ?? []).forEach((p, i) => {
      if (i > 0) runs.push({ s: "", br: true });
      runs.push(...inlineRuns(p.content, doc));
    });
    return runs;
  };
  const tableBlock = (table: JSONContent | undefined, attrs: Record<string, string>): Block => {
    const rows = (table?.content ?? []).map((row) => (row.content ?? []).map(cellRuns));
    const first = table?.content?.[0]?.content ?? [];
    const kind = attrs.kind === "quadro" ? "quadro" : "tabela";
    return {
      t: "table",
      kind,
      label: kindById(kind).label,
      header: first.length > 0 && first.every((c) => c.type === "tableHeader"),
      rows: rows.length ? rows : [[[]]],
      caption: textRuns(attrs.caption ?? ""),
      source: textRuns(attrs.source ?? ""),
    };
  };
  const listItems = (node: JSONContent): Run[][] => {
    const items: Run[][] = [];
    for (const li of node.content ?? []) {
      for (const child of li.content ?? []) {
        if (child.type === "paragraph") items.push(inlineRuns(child.content, doc));
        else if (child.type === "bulletList" || child.type === "orderedList") items.push(...listItems(child));
      }
    }
    return items;
  };

  for (const node of doc.body.content ?? []) {
    switch (node.type) {
      case "heading": {
        const level = Math.min(5, Math.max(1, Number(node.attrs?.level ?? 1)));
        let runs = inlineRuns(node.content, doc);
        const postKind = level === 1 ? (node.attrs?.post as "apendice" | "anexo" | null) : null;
        if (postKind === "apendice" || postKind === "anexo") {
          // A partir do primeiro apêndice ou anexo, tudo vai depois das referências.
          out = post;
          const n = postCount[postKind]++;
          const label = `${postKind === "apendice" ? "APÊNDICE" : "ANEXO"} ${letter(n)}`;
          const title = upper(textOf(runs).trim());
          out.push({ t: "h", level: 1, number: "", post: postKind, runs: [{ s: title ? `${label} – ${title}` : label }] });
          break;
        }
        if (!textOf(runs).trim()) break;
        // Seções primárias e secundárias vão em maiúsculas (NBR 6024).
        if (level <= 2) runs = runs.map((r) => ({ ...r, s: upper(r.s) }));
        if (out === post) {
          // Subdivisões dentro de apêndices e anexos não recebem indicativo numérico.
          out.push({ t: "h", level, number: "", post: "apendice", runs });
          break;
        }
        counters[level - 1]++;
        for (let i = level; i < 5; i++) counters[i] = 0;
        out.push({ t: "h", level, number: counters.slice(0, level).join("."), runs });
        break;
      }
      case "paragraph":
        out.push({ t: "p", runs: inlineRuns(node.content, doc) });
        break;
      case "blockquote":
        out.push({
          t: "quote",
          paras: (node.content ?? []).filter((c) => c.type === "paragraph").map((c) => inlineRuns(c.content, doc)),
        });
        break;
      case "bulletList":
      case "orderedList":
        out.push({ t: "list", ordered: node.type === "orderedList", items: listItems(node) });
        break;
      case "figure": {
        const a = node.attrs ?? {};
        const m = /^data:([^;]+);base64,(.*)$/s.exec(String(a.src ?? ""));
        if (!m) break;
        const name = `img${Object.keys(images).length + 1}.${MIME_EXT[m[1]] ?? "png"}`;
        images[name] = m[2];
        out.push({
          t: "figure",
          kind: kindById(a.kind ?? "figura").id,
          label: kindById(a.kind ?? "figura").label,
          img: name,
          width: Number(a.width) || 75,
          natW: Number(a.natW) || 0,
          natH: Number(a.natH) || 0,
          caption: textRuns(a.caption ?? ""),
          source: textRuns(a.source ?? ""),
        });
        break;
      }
      case "tableBlock":
        out.push(tableBlock(node.content?.[0], (node.attrs ?? {}) as Record<string, string>));
        break;
      case "table":
        out.push(tableBlock(node, {}));
        break;
      case "horizontalRule":
      case "pageBreak":
        out.push({ t: "break" });
        break;
    }
  }
  // Parágrafos vazios no fim não viram uma página a mais.
  for (const list of [body, post])
    while (list.length && list[list.length - 1].t === "p" && !textOf((list[list.length - 1] as { runs: Run[] }).runs).trim())
      list.pop();
  return { body, post, images };
}

export function toExportModel(source: NormaDoc): ExportModel {
  const doc = { ...source, references: disambiguate(source.references) };
  const m = doc.meta;
  const s = doc.sections;
  const article = isArticle(doc);
  const abstracts: Abstract[] = [];
  if (s.abstractPt)
    abstracts.push({
      title: "Resumo",
      paras: paras(or(m.abstractPt, "Escreva aqui o resumo do trabalho.")),
      keywordsLabel: "Palavras-chave",
      keywords: or(m.keywordsPt, "palavra 1; palavra 2; palavra 3."),
    });
  if (s.abstractEn)
    abstracts.push({
      title: "Abstract",
      paras: paras(or(m.abstractEn, "Write the abstract here.")),
      keywordsLabel: "Keywords",
      keywords: or(m.keywordsEn, "keyword 1; keyword 2; keyword 3."),
    });

  const { body, post, images } = buildBlocks(doc);
  const kinds = new Set([...body, ...post].flatMap((b) => (b.t === "figure" || b.t === "table" ? [b.kind] : [])));
  const lists =
    !article && s.lists ? LIST_ORDER.filter((k) => kinds.has(k)).map((k) => ({ title: kindById(k).list, kind: k })) : [];

  return {
    layout: article ? "article" : "academic",
    settings: { font: doc.settings.font, size: doc.settings.size, small: doc.settings.small, indent: doc.settings.indent },
    meta: {
      institution: or(m.institution, "Nome da instituição"),
      course: m.course.trim(),
      author: or(m.author, "Nome do autor"),
      title: or(m.title, "Título do trabalho"),
      subtitle: m.subtitle.trim(),
      titleEn: m.titleEn.trim(),
      authorNote: m.authorNote.trim(),
      city: or(m.city, "Cidade"),
      year: or(m.year, String(new Date().getFullYear())),
      advisor: m.advisor.trim(),
      coadvisor: m.coadvisor.trim(),
      nature: m.nature.trim(),
    },
    pre: {
      cover: !article && s.cover,
      approval:
        !article && s.approval
          ? {
              date: m.approvalDate.trim(),
              examiners: m.examiners
                .filter((e) => e.name.trim() || e.institution.trim())
                .concat(m.examiners.every((e) => !e.name.trim()) ? [{ name: "Nome do examinador", institution: "" }] : []),
            }
          : null,
      dedication: !article && s.dedication ? or(m.dedication, "Dedicatória.") : null,
      acknowledgments: !article && s.acknowledgments ? paras(or(m.acknowledgments, "Agradecimentos.")) : null,
      epigraph: !article && s.epigraph ? { text: or(m.epigraph, "Epígrafe."), author: m.epigraphAuthor.trim() } : null,
      abstracts,
      lists,
      toc: !article && s.toc,
    },
    body,
    references: sortReferences(doc.references).map(formatReference),
    post,
    images,
  };
}
