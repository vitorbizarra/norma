// Converte o documento do editor no modelo neutro que alimenta o PDF (Typst)
// e o DOCX: blocos simples com trechos formatados.
import type { JSONContent } from "@tiptap/core";
import { formatCitation, formatReference, sortReferences, type Run } from "../abnt/references";
import type { NormaDoc } from "../types";

export type Block =
  | { t: "h"; level: number; number: string; runs: Run[] }
  | { t: "p"; runs: Run[] }
  | { t: "quote"; paras: Run[][] }
  | { t: "list"; ordered: boolean; items: Run[][] }
  | { t: "break" };

export interface Abstract {
  title: string;
  paras: Run[][];
  keywordsLabel: string;
  keywords: string;
}

export interface ExportModel {
  settings: { font: string; size: number; small: number; indent: number };
  meta: {
    institution: string;
    course: string;
    author: string;
    title: string;
    subtitle: string;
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
    toc: boolean;
  };
  body: Block[];
  references: Run[][];
}

const upper = (s: string) => s.toLocaleUpperCase("pt-BR");
const or = (v: string, hole: string) => (v.trim() ? v.trim() : hole);
const paras = (s: string): Run[][] =>
  s
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => [{ s: p }]);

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
    }
  }
  return runs;
}

const textOf = (runs: Run[]) => runs.map((r) => r.s).join("");

function bodyBlocks(doc: NormaDoc): Block[] {
  const blocks: Block[] = [];
  const counters = [0, 0, 0, 0, 0];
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
        counters[level - 1]++;
        for (let i = level; i < 5; i++) counters[i] = 0;
        let runs = inlineRuns(node.content, doc);
        // Seções primárias e secundárias vão em maiúsculas (NBR 6024).
        if (level <= 2) runs = runs.map((r) => ({ ...r, s: upper(r.s) }));
        if (!textOf(runs).trim()) continue;
        blocks.push({ t: "h", level, number: counters.slice(0, level).join("."), runs });
        break;
      }
      case "paragraph":
        blocks.push({ t: "p", runs: inlineRuns(node.content, doc) });
        break;
      case "blockquote":
        blocks.push({
          t: "quote",
          paras: (node.content ?? []).filter((c) => c.type === "paragraph").map((c) => inlineRuns(c.content, doc)),
        });
        break;
      case "bulletList":
      case "orderedList":
        blocks.push({ t: "list", ordered: node.type === "orderedList", items: listItems(node) });
        break;
      case "horizontalRule":
      case "pageBreak":
        blocks.push({ t: "break" });
        break;
    }
  }
  // Parágrafos vazios no fim não viram uma página a mais.
  while (blocks.length && blocks[blocks.length - 1].t === "p" && !textOf((blocks[blocks.length - 1] as { runs: Run[] }).runs).trim())
    blocks.pop();
  return blocks;
}

export function toExportModel(doc: NormaDoc): ExportModel {
  const m = doc.meta;
  const s = doc.sections;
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

  return {
    settings: { font: doc.settings.font, size: doc.settings.size, small: doc.settings.small, indent: doc.settings.indent },
    meta: {
      institution: or(m.institution, "Nome da instituição"),
      course: m.course.trim(),
      author: or(m.author, "Nome do autor"),
      title: or(m.title, "Título do trabalho"),
      subtitle: m.subtitle.trim(),
      city: or(m.city, "Cidade"),
      year: or(m.year, String(new Date().getFullYear())),
      advisor: m.advisor.trim(),
      coadvisor: m.coadvisor.trim(),
      nature: m.nature.trim(),
    },
    pre: {
      cover: s.cover,
      approval: s.approval
        ? {
            date: m.approvalDate.trim(),
            examiners: m.examiners
              .filter((e) => e.name.trim() || e.institution.trim())
              .concat(m.examiners.every((e) => !e.name.trim()) ? [{ name: "Nome do examinador", institution: "" }] : []),
          }
        : null,
      dedication: s.dedication ? or(m.dedication, "Dedicatória.") : null,
      acknowledgments: s.acknowledgments ? paras(or(m.acknowledgments, "Agradecimentos.")) : null,
      epigraph: s.epigraph ? { text: or(m.epigraph, "Epígrafe."), author: m.epigraphAuthor.trim() } : null,
      abstracts,
      toc: s.toc,
    },
    body: bodyBlocks(doc),
    references: sortReferences(doc.references).map(formatReference),
  };
}
