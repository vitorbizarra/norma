// Converte o documento do editor no modelo neutro que alimenta o PDF (Typst)
// e o DOCX: blocos simples com trechos formatados.
import type { JSONContent } from "@tiptap/core";
import { kindById, LIST_ORDER } from "../abnt/illustrations";
import { disambiguate, formatCitation, formatReference, sortReferences, type Run } from "../abnt/references";
import { isArticle } from "../abnt/templates";
import { decodeImage, type PickedImage } from "../images";
import type { Abbreviation, NormaDoc } from "../types";

export type Block =
  | { t: "h"; level: number; number: string; runs: Run[]; post?: "apendice" | "anexo" }
  | { t: "p"; runs: Run[] }
  | { t: "quote"; paras: Run[][] }
  | { t: "list"; items: ListItem[] }
  | { t: "figure"; kind: string; label: string; img: string; width: number; natW: number; natH: number; caption: Run[]; source: Run[] }
  | { t: "table"; kind: string; label: string; header: boolean; rows: Cell[][]; caption: Run[]; source: Run[] }
  | { t: "break" };

/** Item de lista já com o marcador; vazio nos parágrafos que continuam o item. */
export interface ListItem {
  runs: Run[];
  level: number;
  marker: string;
}

/** Célula de tabela, com quantas colunas e linhas ela ocupa. */
export interface Cell {
  runs: Run[];
  cols: number;
  rows: number;
}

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
    /** Ficha catalográfica, com o tamanho em cm. */
    catalogCard: { img: string; width: number; height: number } | null;
    approval: { date: string; examiners: { name: string; institution: string }[] } | null;
    dedication: string | null;
    acknowledgments: Run[][] | null;
    epigraph: { text: string; author: string } | null;
    abstracts: Abstract[];
    lists: { title: string; kind: string }[];
    /** Lista de siglas, já em ordem alfabética. */
    abbreviations: { title: string; items: Abbreviation[] } | null;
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

/** Altura máxima de uma ilustração (19 cm), para caber na página com título e fonte. */
const MAX_FIGURE_RATIO = 19 / 16;

/** Largura em %, reduzida quando a imagem ficaria mais alta que a página. */
function figureWidth(width: number, natW: number, natH: number): number {
  if (!natW || !natH) return width;
  return Math.min(width, Math.floor((1000 * MAX_FIGURE_RATIO * natW) / natH) / 10);
}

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
  const article = isArticle(doc);

  // Uma célula é uma sequência de linhas: parágrafos, itens de lista e citações.
  const cellLines = (nodes: JSONContent[] | undefined): Run[][] =>
    (nodes ?? []).flatMap((n) => {
      if (n.type === "bulletList" || n.type === "orderedList")
        return listItems(n).map((it) => [{ s: `${"  ".repeat(it.level)}${it.marker ? `${it.marker} ` : ""}` }, ...it.runs]);
      if (n.type === "blockquote") return cellLines(n.content);
      return n.type === "paragraph" || n.type === "heading" ? [inlineRuns(n.content, doc)] : [];
    });
  const cellOf = (cell: JSONContent): Cell => ({
    runs: cellLines(cell.content).flatMap((l, i) => (i > 0 ? [{ s: "", br: true }, ...l] : l)),
    cols: Math.max(1, Number(cell.attrs?.colspan) || 1),
    rows: Math.max(1, Number(cell.attrs?.rowspan) || 1),
  });
  const tableBlock = (table: JSONContent | undefined, attrs: Record<string, string>): Block => {
    const rows = (table?.content ?? []).map((row) => (row.content ?? []).map(cellOf));
    const first = table?.content?.[0]?.content ?? [];
    const kind = attrs.kind === "quadro" ? "quadro" : "tabela";
    return {
      t: "table",
      kind,
      label: kindById(kind).label,
      header: first.length > 0 && first.every((c) => c.type === "tableHeader"),
      rows: rows.length ? rows : [[{ runs: [], cols: 1, rows: 1 }]],
      caption: textRuns(attrs.caption ?? ""),
      source: textRuns(attrs.source ?? ""),
    };
  };
  const listItems = (list: JSONContent, level = 0, onBlock?: (n: JSONContent) => void): ListItem[] => {
    const items: ListItem[] = [];
    const start = Number(list.attrs?.start ?? 1);
    (list.content ?? []).forEach((li, i) => {
      let marker = list.type === "orderedList" ? `${start + i}.` : "•";
      for (const child of li.content ?? []) {
        if (child.type === "paragraph") {
          items.push({ runs: inlineRuns(child.content, doc), level, marker });
          marker = "";
        } else if (child.type === "bulletList" || child.type === "orderedList") {
          items.push(...listItems(child, level + 1, onBlock));
        } else onBlock?.(child);
      }
    });
    return items;
  };
  const isEmptyPara = (b: Block | undefined) => b?.t === "p" && !b.runs.some((r) => r.s.trim() || r.fn);
  /** A seção primária já começa em página nova: uma quebra logo antes deixaria uma página em branco. */
  const dropBreakBefore = (list: Block[]) => {
    let i = list.length;
    while (i > 0 && (isEmptyPara(list[i - 1]) || list[i - 1].t === "break")) i--;
    if (list.slice(i).some((b) => b.t === "break")) list.length = i;
  };

  const emit = (node: JSONContent) => {
    switch (node.type) {
      case "heading": {
        const level = Math.min(5, Math.max(1, Number(node.attrs?.level ?? 1)));
        let runs = inlineRuns(node.content, doc);
        const postKind = level === 1 ? (node.attrs?.post as "apendice" | "anexo" | null) : null;
        if (postKind === "apendice" || postKind === "anexo") {
          // A partir do primeiro apêndice ou anexo, tudo vai depois das referências.
          out = post;
          if (!article) dropBreakBefore(out);
          const n = postCount[postKind]++;
          const label = `${postKind === "apendice" ? "APÊNDICE" : "ANEXO"} ${letter(n)}`;
          const title = runs.map((r) => ({ ...r, s: upper(r.s) }));
          out.push({ t: "h", level: 1, number: "", post: postKind, runs: textOf(title).trim() ? [{ s: `${label} – ` }, ...title] : [{ s: label }] });
          break;
        }
        if (!textOf(runs).trim()) break;
        if (level === 1 && !article) dropBreakBefore(out);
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
      case "blockquote": {
        // Só parágrafos seguem recuados; o resto (lista, figura…) sai como bloco próprio.
        let quote: Run[][] = [];
        const flush = () => {
          if (quote.length) out.push({ t: "quote", paras: quote });
          quote = [];
        };
        for (const c of node.content ?? []) {
          if (c.type === "paragraph") quote.push(inlineRuns(c.content, doc));
          else {
            flush();
            emit(c);
          }
        }
        flush();
        break;
      }
      case "bulletList":
      case "orderedList": {
        const after: JSONContent[] = [];
        out.push({ t: "list", items: listItems(node, 0, (n) => after.push(n)) });
        after.forEach(emit);
        break;
      }
      case "figure": {
        const a = node.attrs ?? {};
        const image = decodeImage(String(a.src ?? ""));
        if (!image) break;
        const name = `img${Object.keys(images).length + 1}.${image.ext}`;
        images[name] = image.b64;
        const natW = Number(a.natW) || 0;
        const natH = Number(a.natH) || 0;
        out.push({
          t: "figure",
          kind: kindById(a.kind ?? "figura").id,
          label: kindById(a.kind ?? "figura").label,
          img: name,
          width: figureWidth(Number(a.width) || 75, natW, natH),
          natW,
          natH,
          caption: textRuns(a.caption ?? ""),
          source: textRuns(a.source ?? ""),
        });
        break;
      }
      case "tableBlock":
      case "table": {
        const table = node.type === "table" ? node : node.content?.[0];
        out.push(tableBlock(table, node.type === "table" ? {} : ((node.attrs ?? {}) as Record<string, string>)));
        // Ilustrações dentro de células saem logo depois da tabela.
        const figures = (n: JSONContent): JSONContent[] => (n.type === "figure" ? [n] : (n.content ?? []).flatMap(figures));
        figures(table ?? {}).forEach(emit);
        break;
      }
      case "horizontalRule":
      case "pageBreak":
        out.push({ t: "break" });
        break;
    }
  };
  (doc.body.content ?? []).forEach(emit);
  if (!article) dropBreakBefore(body);
  // Parágrafos vazios no fim não viram uma página a mais.
  for (const list of [body, post]) while (isEmptyPara(list[list.length - 1])) list.pop();
  return { body, post, images };
}

/** Siglas preenchidas, em ordem alfabética; sem nenhuma, a lista não vira página. */
function abbreviationList(list: Abbreviation[]): ExportModel["pre"]["abbreviations"] {
  const items = list
    .map((a) => ({ term: a.term.trim(), meaning: a.meaning.trim() }))
    .filter((a) => a.term)
    .sort((a, b) => a.term.localeCompare(b.term, "pt-BR"));
  return items.length ? { title: "Lista de siglas", items } : null;
}

/**
 * Tamanho da ficha, em cm: 12,5 de largura, a medida usual das bibliotecas. A
 * imagem bem mais alta que larga é a página inteira, e ocupa a área útil.
 */
function cardSize({ natW, natH }: PickedImage): { width: number; height: number } {
  if (!natW || !natH) return { width: 12.5, height: 7.5 };
  const ratio = natH / natW;
  const width = ratio > 1.2 ? Math.min(16, 24 / ratio) : 12.5;
  return { width, height: width * ratio };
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
  const cardImage = !article && s.catalogCard && m.catalogCard ? decodeImage(m.catalogCard.src) : null;
  let catalogCard: ExportModel["pre"]["catalogCard"] = null;
  if (cardImage && m.catalogCard) {
    catalogCard = { img: `ficha.${cardImage.ext}`, ...cardSize(m.catalogCard) };
    images[catalogCard.img] = cardImage.b64;
  }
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
      catalogCard,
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
      abbreviations: !article && s.abbreviations ? abbreviationList(m.abbreviations) : null,
      toc: !article && s.toc,
    },
    body,
    references: sortReferences(doc.references).map(formatReference),
    post,
    images,
  };
}
