// O documento como um assistente de IA o lê: estrutura, texto em Markdown,
// busca e pendências. Só leitura, e só funções puras sobre o NormaDoc.
import type { JSONContent } from "@tiptap/core";
import { anchorLabels, headingLevel, MISSING_TARGET, numberItems, type Numbered } from "../abnt/numbering";
import { disambiguate, formatCitation, formatReference, plain, sortReferences } from "../abnt/references";
import { isArticle, templateById } from "../abnt/templates";
import type { NormaDoc } from "../types";
import { referenceKey } from "./write";

interface Section {
  id: string;
  /** "2.1 Objetivos", "Apêndice A – Questionário" ou "Resumo". */
  name: string;
  level: number;
  /** Blocos da própria seção, sem as subseções. */
  blocks: JSONContent[];
}

interface Piece {
  section: Section;
  text: string;
  place: string;
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const one = (s: string) => s.replace(/\s+/g, " ").trim();

/** Elementos pré-textuais escritos pelo usuário. */
const FRONT = [
  ["resumo", "Resumo", "abstractPt"],
  ["abstract", "Abstract", "abstractEn"],
  ["dedicatoria", "Dedicatória", "dedication"],
  ["agradecimentos", "Agradecimentos", "acknowledgments"],
  ["epigrafe", "Epígrafe", "epigraph"],
] as const;

const paragraphs = (s: string): JSONContent[] =>
  s
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p) => ({ type: "paragraph", content: [{ type: "text", text: p.trim() }] }));

/** Sem acentos nem maiúsculas, com o mesmo comprimento, para as posições valerem no original. */
const fold = (s: string) =>
  s
    .split("")
    .map((c) => {
      const base = c.normalize("NFD")[0].toLowerCase();
      return base.length === 1 ? base : c;
    })
    .join("");

export class Reader {
  readonly doc: NormaDoc;
  private items: Numbered[];
  private sections: Section[] = [];
  private front: Section[];
  private labels: Record<string, string>;
  private numbers: Map<JSONContent, string>;
  /** Seção de cada bloco de primeiro nível, títulos incluídos. */
  private home = new Map<JSONContent, Section>();

  constructor(source: NormaDoc) {
    // Letras de desempate (2020a, 2020b), como na exportação.
    this.doc = { ...source, references: disambiguate(source.references) };
    const { meta, sections, body } = this.doc;
    this.items = numberItems(body);
    this.labels = anchorLabels(this.items);
    this.numbers = new Map(this.items.map((i) => [i.node, i.label]));

    const keywords = { abstractPt: `Palavras-chave: ${meta.keywordsPt.trim()}`, abstractEn: `Keywords: ${meta.keywordsEn.trim()}` };
    this.front = FRONT.filter(([, , field]) => sections[field] && meta[field].trim()).map(([id, name, field]) => ({
      id,
      name,
      level: 1,
      blocks: paragraphs(field in keywords ? `${meta[field]}\n${keywords[field as keyof typeof keywords]}` : meta[field]),
    }));

    let count = 0;
    for (const node of body.content ?? []) {
      let section: Section | undefined = this.sections[this.sections.length - 1];
      if (node.type === "heading") {
        const title = one(this.inline(node.content, false));
        const label = this.numbers.get(node) ?? "";
        const name = [label, title].filter(Boolean).join(node.attrs?.post ? " – " : " ");
        section = { id: `s${++count}`, name, level: headingLevel(node), blocks: [] };
        this.sections.push(section);
      } else {
        // Texto antes do primeiro título.
        if (!section) this.sections.push((section = { id: "s0", name: "Início", level: 1, blocks: [] }));
        section.blocks.push(node);
      }
      this.home.set(node, section);
    }
  }

  /** Texto de um parágrafo, com citações e referências cruzadas prontas; `md` põe negrito, itálico e notas. */
  private inline(nodes: JSONContent[] | undefined, md: boolean): string {
    return (nodes ?? [])
      .map((n) => {
        if (n.type === "text") {
          const text = n.text ?? "";
          if (!md || !text.trim()) return text;
          const marks = (n.marks ?? []).map((m) => m.type);
          const wrap = marks.includes("bold") ? "**" : marks.includes("italic") ? "*" : "";
          return text.replace(/^(\s*)([^]*?)(\s*)$/, (_, a: string, t: string, z: string) => a + wrap + t + wrap + z);
        }
        if (n.type === "hardBreak") return md ? "\n" : " ";
        if (n.type === "citation") {
          const ref = this.doc.references.find((r) => r.id === n.attrs?.refId);
          return formatCitation(ref, n.attrs?.mode ?? "paren", n.attrs?.page ?? "", this.doc.settings.citationStyle);
        }
        if (n.type === "crossref") return this.labels[n.attrs?.target] ?? MISSING_TARGET;
        if (n.type === "footnote") return md && n.attrs?.text ? ` [nota de rodapé: ${one(String(n.attrs.text))}]` : "";
        return "";
      })
      .join("");
  }

  /** "Figura 1 – Título". */
  private caption(n: JSONContent): string {
    return [this.numbers.get(n) || "Figura", one(String(n.attrs?.caption ?? ""))].filter(Boolean).join(" – ");
  }
  private source(n: JSONContent): string {
    const s = one(String(n.attrs?.source ?? ""));
    return s && `Fonte: ${s}`;
  }

  private markdown(n: JSONContent): string {
    const inner = () => (n.content ?? []).map((c) => this.markdown(c)).filter(Boolean).join("\n\n");
    switch (n.type) {
      case "paragraph":
      case "heading":
        return this.inline(n.content, true).trim();
      case "blockquote":
        return inner().replace(/^/gm, "> ");
      case "bulletList":
      case "orderedList":
        return (n.content ?? [])
          .map((item, i) => {
            const mark = n.type === "orderedList" ? `${Number(n.attrs?.start ?? 1) + i}. ` : "- ";
            const text = (item.content ?? []).map((c) => this.markdown(c)).filter(Boolean).join("\n");
            return mark + text.replace(/\n/g, "\n   ");
          })
          .join("\n");
      case "figure":
        return `[${[this.caption(n), this.source(n)].filter(Boolean).join(". ")}]`;
      case "tableBlock":
        return [this.caption(n), inner(), this.source(n)].filter(Boolean).join("\n\n");
      case "table": {
        const cellText = (cell: JSONContent) => one((cell.content ?? []).map((c) => this.markdown(c)).join(" ")).replace(/\|/g, "\\|");
        const rows = (n.content ?? []).map((row) => (row.content ?? []).map(cellText));
        const [head = "", ...rest] = rows.map((cells) => `| ${cells.join(" | ")} |`);
        return [head, `|${" --- |".repeat(Math.max(1, rows[0]?.length ?? 1))}`, ...rest].join("\n");
      }
      default:
        return inner();
    }
  }

  /** A seção e as subseções dela, em Markdown. */
  section(id: string): string | null {
    const front = this.front.find((s) => s.id === id);
    const at = this.sections.findIndex((s) => s.id === id);
    if (!front && at < 0) return null;
    const next = this.sections.findIndex((s, i) => i > at && s.level <= this.sections[at]?.level);
    const list = front ? [front] : this.sections.slice(at, next < 0 ? undefined : next);
    return list
      .flatMap((s) => [`${"#".repeat(s.level)} ${s.name || "(sem título)"}`, ...s.blocks.map((b) => this.markdown(b))])
      .filter(Boolean)
      .join("\n\n");
  }

  outline(): string {
    const { doc } = this;
    const m = doc.meta;
    const line = (label: string, value: string) => (value.trim() ? [`${label}: ${one(value)}`] : []);
    const size = (s: Section) => {
      const n = s.blocks.reduce((sum, b) => sum + words(this.markdown(b)), 0);
      return `${n} ${n === 1 ? "palavra" : "palavras"}`;
    };
    const figures = this.items.filter((i) => (i.type === "figure" || i.type === "table") && i.label).map((i) => `- ${this.caption(i.node)}`);
    return [
      `# ${[one(m.title) || "Sem título", one(m.subtitle)].filter(Boolean).join(": ")}`,
      [
        `Tipo: ${templateById(doc.template).name}`,
        ...line("Autoria", m.author),
        ...line("Instituição", m.institution),
        ...line("Curso", m.course),
        ...line("Orientação", m.advisor),
        ...line("Local e ano", [m.city, m.year].filter(Boolean).join(", ")),
        ...line("Siglas", m.abbreviations.filter((a) => a.term.trim()).map((a) => `${a.term} (${a.meaning})`).join("; ")),
      ].join("\n"),
      ...(this.front.length ? ["## Antes do texto", this.front.map((s) => `- ${s.id}: ${s.name} (${size(s)})`).join("\n")] : []),
      "## Seções",
      this.sections.map((s) => `${"  ".repeat(s.level - 1)}- ${s.id}: ${s.name || "(sem título)"} (${size(s)})`).join("\n") || "Nenhuma.",
      ...(figures.length ? ["## Figuras e tabelas", figures.join("\n")] : []),
      `Referências: ${doc.references.length}.`,
    ].join("\n\n");
  }

  /** Cada trecho pesquisável, com a seção em que está. */
  private pieces(): Piece[] {
    const out: Piece[] = [];
    const walk = (n: JSONContent, section: Section) => {
      if (n.type === "paragraph" || n.type === "heading") {
        out.push({ section, text: one(this.inline(n.content, false)), place: "" });
        for (const c of n.content ?? []) if (c.type === "footnote") out.push({ section, text: one(String(c.attrs?.text ?? "")), place: "nota de rodapé" });
        return;
      }
      if (n.type === "figure" || n.type === "tableBlock") out.push({ section, text: this.caption(n), place: "título" }, { section, text: this.source(n), place: "fonte" });
      n.content?.forEach((c) => walk(c, section));
    };
    for (const section of [...this.front, ...this.sections]) {
      out.push({ section, text: section.name, place: "título da seção" });
      section.blocks.forEach((b) => walk(b, section));
    }
    return out;
  }

  search(query: string): string {
    const needle = fold(one(query));
    const MAX = 50;
    const found: string[] = [];
    let total = 0;
    for (const { section, text, place } of this.pieces()) {
      const hay = fold(text);
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
        if (++total > MAX) continue;
        const [from, to] = [Math.max(0, i - 80), Math.min(text.length, i + needle.length + 80)];
        found.push(`- ${this.name(section)}${place && ` (${place})`}: ${from ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`);
      }
    }
    if (!total) return "Nada encontrado.";
    return `${total} ${total === 1 ? "ocorrência" : "ocorrências"}${total > MAX ? `, as ${MAX} primeiras` : ""}:\n\n${found.join("\n")}`;
  }

  private name = (s: Section) => `${s.id}, ${s.name || "sem título"}`;

  /** Quantas vezes cada referência é citada, pelo id. */
  private cited(): Map<string, number> {
    const count = new Map<string, number>();
    const walk = (n: JSONContent) => {
      const id = n.type === "citation" ? String(n.attrs?.refId ?? "") : "";
      if (id) count.set(id, (count.get(id) ?? 0) + 1);
      n.content?.forEach(walk);
    };
    walk(this.doc.body);
    return count;
  }

  references(): string {
    const cited = this.cited();
    const times = (n: number) => (n === 0 ? "não citada" : n === 1 ? "citada 1 vez" : `citada ${n} vezes`);
    const list = sortReferences(this.doc.references).map((r) => `- [@${referenceKey(r.id, this.doc.references)}] ${plain(formatReference(r))} (${times(cited.get(r.id) ?? 0)})`);
    return list.join("\n") || "Nenhuma referência.";
  }

  /** O que falta ou ficou solto no documento. Só fatos, sem julgar regra da ABNT. */
  check(): string {
    const { doc } = this;
    const m = doc.meta;
    const out: string[] = [];
    const known = new Set(doc.references.map((r) => r.id));
    const missing = (fields: [string, string][]) => fields.filter(([, v]) => !v.trim()).map(([name]) => name);

    const walk = (n: JSONContent, where: string) => {
      if (n.type === "citation" && !known.has(n.attrs?.refId)) out.push(`Citação de uma referência que não existe mais, em ${where}.`);
      if (n.type === "crossref" && !this.labels[n.attrs?.target]) out.push(`Referência cruzada a um item removido, em ${where}.`);
      if (n.type === "figure" || n.type === "tableBlock") {
        const lacks = missing([["título", String(n.attrs?.caption ?? "")], ["fonte", String(n.attrs?.source ?? "")]]);
        if (lacks.length) out.push(`${this.numbers.get(n) || "Figura"} sem ${lacks.join(" nem ")}, em ${where}.`);
      }
      n.content?.forEach((c) => walk(c, where));
    };
    for (const [node, section] of this.home) walk(node, this.name(section));

    this.sections.forEach((s, i) => {
      if (!s.name) out.push(`Título vazio: ${s.id}.`);
      const hasSubsections = this.sections[i + 1]?.level > s.level;
      if (!hasSubsections && !s.blocks.some((b) => this.markdown(b))) out.push(`Seção sem texto: ${this.name(s)}.`);
    });

    const cited = this.cited();
    for (const r of doc.references) {
      const text = plain(formatReference(r));
      if (!cited.has(r.id)) out.push(`Referência não citada no texto: ${text}`);
      if (r.type === "livre") continue;
      const author = r.corporate || r.authors.map((a) => a.last).join("");
      const lacks = missing([["título", r.title], ["autoria", author], ...(r.type === "site" ? [] : ([["ano", r.year]] as [string, string][]))]);
      if (lacks.length) out.push(`Referência sem ${lacks.join(", ")}: ${text}`);
    }

    const blank = missing([
      ["título", m.title],
      ["autoria", m.author],
      ...((isArticle(doc) ? [] : [["instituição", m.institution], ["cidade", m.city], ["ano", m.year], ["orientação", m.advisor]]) as [string, string][]),
      ...((doc.sections.abstractPt ? [["palavras-chave", m.keywordsPt]] : []) as [string, string][]),
      ...((doc.sections.abstractEn ? [["keywords", m.keywordsEn]] : []) as [string, string][]),
    ]);
    if (blank.length) out.push(`Dados do trabalho em branco: ${blank.join(", ")}.`);
    const empty = missing(FRONT.filter(([, , f]) => doc.sections[f]).map(([, name, f]) => [name, m[f]]));
    if (empty.length) out.push(`Ligados, mas sem texto: ${empty.join(", ")}.`);
    if (doc.sections.catalogCard && !m.catalogCard) out.push("Ficha catalográfica ligada, mas sem imagem.");

    const note = "Esta conferência não cobre todas as regras da ABNT nem as da universidade.";
    return out.length ? `${out.map((s) => `- ${s}`).join("\n")}\n\n${note}` : `Nenhuma pendência encontrada. ${note}`;
  }
}
