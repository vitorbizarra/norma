// Referências (NBR 6023:2018) e citações (NBR 10520:2023 / 2002).
import type { CitationStyle, Person, Reference, RefType } from "../types";

/** Trecho de texto com formatação; o mesmo formato vai para o PDF e o DOCX. */
export interface Run {
  s: string;
  b?: boolean;
  i?: boolean;
  u?: boolean;
  sup?: boolean;
  sub?: boolean;
  br?: boolean;
  /** Nota de rodapé: o texto da nota, no ponto onde a chamada aparece. */
  fn?: string;
  /** Referência cruzada: identificador do bloco para onde ela aponta. */
  ref?: string;
}

export const REF_TYPES: { id: RefType; label: string }[] = [
  { id: "livro", label: "Livro" },
  { id: "capitulo", label: "Capítulo de livro" },
  { id: "artigo", label: "Artigo de periódico" },
  { id: "academico", label: "TCC, dissertação ou tese" },
  { id: "site", label: "Página da internet" },
  { id: "livre", label: "Outro (texto livre)" },
];

export const MONTHS = ["jan.", "fev.", "mar.", "abr.", "maio", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];

export function emptyReference(type: RefType = "livro"): Reference {
  return {
    id: crypto.randomUUID(),
    type,
    authors: [{ last: "", first: "" }],
    corporate: "",
    title: "",
    subtitle: "",
    edition: "",
    city: "",
    publisher: "",
    year: "",
    pages: "",
    container: "",
    editors: [],
    volume: "",
    number: "",
    month: "",
    thesisType: "",
    institution: "",
    url: "",
    accessed: "",
    doi: "",
    raw: "",
  };
}

const t = (s: string) => s.trim();
const upper = (s: string) => s.toLocaleUpperCase("pt-BR");
const people = (list: Person[]) => list.filter((p) => t(p.last) || t(p.first));

/** "SOBRENOME, Prenome"; até três autores todos, quatro ou mais: o primeiro + et al. */
function authorList(list: Person[]): string {
  const ps = people(list);
  const one = (p: Person) => (t(p.first) && t(p.last) ? `${upper(t(p.last))}, ${t(p.first)}` : upper(t(p.last) || t(p.first)));
  if (ps.length > 3) return `${one(ps[0])} et al.`;
  return ps.map(one).join("; ");
}

/** Termina a frase com um único ponto. */
function dot(s: string): string {
  const x = s.trim();
  if (!x) return "";
  return /[.!?]$/.test(x) ? x : `${x}.`;
}

function accessDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

function edition(e: string): string {
  const x = t(e);
  if (!x) return "";
  return /ed\.?$/i.test(x) ? dot(x) : `${x.replace(/[ªº.]$/, "")}. ed.`;
}

function online(r: Reference): string {
  const parts: string[] = [];
  if (t(r.doi)) parts.push(`DOI: ${t(r.doi)}.`);
  if (t(r.url)) parts.push(`Disponível em: ${t(r.url)}.`);
  if (t(r.url) && t(r.accessed)) parts.push(`Acesso em: ${accessDate(t(r.accessed))}.`);
  return parts.join(" ");
}

/** Entrada da autoria: pessoas, entidade, ou a primeira palavra do título em maiúsculas. */
function entry(r: Reference): { author: string; titleFirst: boolean } {
  const a = authorList(r.authors);
  if (a) return { author: a, titleFirst: false };
  if (t(r.corporate)) return { author: upper(t(r.corporate)), titleFirst: false };
  return { author: "", titleFirst: true };
}

/** Título em destaque (negrito) com o subtítulo sem destaque. */
function titleRuns(title: string, subtitle: string, bold: boolean): Run[] {
  const runs: Run[] = [{ s: t(title) || "[Título]", b: bold }];
  if (t(subtitle)) runs.push({ s: `: ${t(subtitle)}` });
  return runs;
}

function imprint(city: string, publisher: string, year: string): string {
  const c = t(city) || "[S. l.]";
  const p = t(publisher) || "[s. n.]";
  const place = !t(city) && !t(publisher) ? "[S. l.: s. n.]" : `${c}: ${p}`;
  return `${place}, ${t(year) || "[s. d.]"}.`;
}

/** Referência em texto livre: negrito entre **asteriscos** vira destaque. */
function rawRuns(raw: string): Run[] {
  return t(raw)
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) => (part.startsWith("**") && part.endsWith("**") ? { s: part.slice(2, -2), b: true } : { s: part }));
}

export function formatReference(r: Reference): Run[] {
  if (r.type === "livre") return rawRuns(r.raw || "[Referência]");
  const { author, titleFirst } = entry(r);
  const out: Run[] = [];
  const push = (s: string) => s && out.push({ s });

  // Sem autoria: a entrada é pelo título, primeira palavra em maiúsculas, sem negrito.
  const title = (bold: boolean): Run[] => {
    if (!titleFirst) return titleRuns(r.title, r.subtitle, bold);
    const words = t(r.title).split(/\s+/);
    const first = upper(words.shift() ?? "");
    return [{ s: [first, ...words].join(" ") + (t(r.subtitle) ? `: ${t(r.subtitle)}` : "") }];
  };

  if (author) push(`${dot(author)} `);

  switch (r.type) {
    case "livro": {
      out.push(...title(true));
      push(". ");
      if (edition(r.edition)) push(`${edition(r.edition)} `);
      push(imprint(r.city, r.publisher, r.year));
      break;
    }
    case "capitulo": {
      out.push(...title(false));
      push(". In: ");
      const eds = authorList(r.editors);
      if (eds) push(`${eds} (org.). `);
      out.push({ s: t(r.container) || "[Título do livro]", b: true });
      push(". ");
      if (edition(r.edition)) push(`${edition(r.edition)} `);
      const imp = imprint(r.city, r.publisher, r.year);
      push(t(r.pages) ? `${imp.slice(0, -1)}. p. ${t(r.pages)}.` : imp);
      break;
    }
    case "artigo": {
      out.push(...title(false));
      push(". ");
      out.push({ s: t(r.container) || "[Periódico]", b: true });
      const bits = [
        t(r.city),
        t(r.volume) && `v. ${t(r.volume)}`,
        t(r.number) && `n. ${t(r.number)}`,
        t(r.pages) && `p. ${t(r.pages)}`,
        [t(r.month), t(r.year)].filter(Boolean).join(" "),
      ].filter(Boolean);
      push(bits.length ? `, ${bits.join(", ")}.` : ".");
      break;
    }
    case "academico": {
      out.push(...title(true));
      push(". ");
      if (t(r.year)) push(`${t(r.year)}. `);
      const rest = [t(r.institution), t(r.city), t(r.year)].filter(Boolean).join(", ");
      push(`${t(r.thesisType) || "Trabalho acadêmico"}${rest ? ` – ${rest}` : ""}.`);
      break;
    }
    case "site": {
      out.push(...title(true));
      push(". ");
      const bits = [t(r.city), t(r.publisher), t(r.year)].filter(Boolean);
      if (bits.length) push(`${bits.join(", ")}.`);
      break;
    }
  }

  const tail = online(r);
  if (tail) push(` ${tail}`);
  return merge(out);
}

/** Junta trechos vizinhos de mesma formatação e normaliza espaços. */
function merge(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const prev = out[out.length - 1];
    // Título que já termina em pontuação ("Por quê?") não ganha outro ponto.
    const r = prev && /[.!?…]$/.test(prev.s) && /^\.(\s|$)/.test(run.s) ? { ...run, s: run.s.slice(1) } : run;
    if (prev && !!prev.b === !!r.b && !!prev.i === !!r.i) prev.s += r.s;
    else out.push({ ...r });
  }
  for (const r of out) r.s = r.s.replace(/\s{2,}/g, " ").replace(/(?<!\.)\.\.(?!\.)/g, ".");
  if (out.length) out[out.length - 1].s = out[out.length - 1].s.trimEnd();
  return out;
}

export const plain = (runs: Run[]) => runs.map((r) => r.s).join("");

/** Ordem alfabética das referências (NBR 6023, sistema autor-data). */
export function sortReferences(refs: Reference[]): Reference[] {
  return [...refs].sort((a, b) =>
    plain(formatReference(a)).localeCompare(plain(formatReference(b)), "pt-BR", { sensitivity: "base" }),
  );
}

// ------------------------------------------------------------- Citações

export type CitationMode = "paren" | "narrative";

/** Só mexe em nomes digitados todos em maiúsculas ou minúsculas: "McDonald" fica como está. */
function titleCase(s: string): string {
  if (s !== s.toLocaleUpperCase("pt-BR") && s !== s.toLocaleLowerCase("pt-BR")) return s;
  return s
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toLocaleUpperCase("pt-BR"));
}

const YEAR = /\b(1[5-9]|20)\d{2}[a-z]?\b/g;

/** Ano da obra; no texto livre, o último ano que aparece nela. */
export function refYear(r: Reference): string {
  if (r.type !== "livre") return t(r.year);
  // O ano do acesso não é o da obra.
  return t(r.raw).split(/dispon[ií]vel em|acesso em/i)[0].match(YEAR)?.pop() ?? "";
}

/** Autoria de uma referência em texto livre: "SILVA, J.; SOUZA, M. Título…" ou "IBGE. Título…". */
function rawAuthors(raw: string): { names: string[]; person: boolean; etAl: boolean } {
  const text = t(raw).replace(/\*\*/g, "");
  const names: string[] = [];
  for (const part of text.split(";")) {
    const m = /^\s*(\p{Lu}[\p{Lu}\s'’-]+),/u.exec(part);
    if (!m) break;
    names.push(t(m[1]));
  }
  if (names.length) return { names, person: true, etAl: /^[^;]*?\bet al\b/i.test(text) };
  return { names: [text.split(/[,.;]/)[0] ?? ""], person: false, etAl: false };
}

function citationNames(r: Reference, style: CitationStyle, inParens: boolean): string {
  const caps = inParens && style === "2002";
  const fmt = (s: string) => (caps ? upper(s) : titleCase(s));
  const join = (names: string[], etAl = false) => {
    if (etAl || names.length > 3) return `${fmt(names[0])} et al.`;
    if (inParens) return names.map(fmt).join("; ");
    if (names.length === 1) return fmt(names[0]);
    return `${names.slice(0, -1).map(fmt).join(", ")} e ${fmt(names[names.length - 1])}`;
  };
  if (r.type === "livre") {
    const { names, person, etAl } = rawAuthors(r.raw);
    if (person) return join(names, etAl);
    // Siglas de entidades ("IBGE", "OMS") continuam em maiúsculas.
    return caps ? upper(names[0]) : /^\p{Lu}{2,5}$/u.test(names[0]) ? names[0] : titleCase(names[0]);
  }
  const ps = people(r.authors).map((p) => t(p.last) || t(p.first));
  if (ps.length) return join(ps);
  if (t(r.corporate)) return caps ? upper(t(r.corporate)) : t(r.corporate);
  const first = t(r.title).split(/\s+/)[0] ?? "";
  return `${caps ? upper(first) : first}...`;
}

/**
 * Obras do mesmo autor e do mesmo ano ganham letras depois da data, na ordem
 * da lista de referências (NBR 10520): 2020a, 2020b. As demais voltam iguais.
 */
export function disambiguate(refs: Reference[]): Reference[] {
  const groups = new Map<string, Reference[]>();
  for (const r of sortReferences(refs)) {
    const year = refYear(r);
    if (!year) continue;
    const key = `${citationNames(r, "2002", true)}|${year}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const letters = new Map<string, string>();
  for (const g of groups.values())
    if (g.length > 1) g.forEach((r, i) => i < 26 && letters.set(r.id, String.fromCharCode(97 + i)));
  if (!letters.size) return refs;
  return refs.map((r) => {
    const l = letters.get(r.id);
    if (!l) return r;
    if (r.type !== "livre") return { ...r, year: `${t(r.year)}${l}` };
    // No texto livre, a letra vai no próprio ano da obra, não no do acesso.
    const cut = r.raw.search(/dispon[ií]vel em|acesso em/i);
    const head = cut < 0 ? r.raw : r.raw.slice(0, cut);
    const at = head.lastIndexOf(refYear(r)) + refYear(r).length;
    return { ...r, raw: r.raw.slice(0, at) + l + r.raw.slice(at) };
  });
}

/** "(Silva; Souza, 2020, p. 15)" ou "Silva e Souza (2020, p. 15)". */
export function formatCitation(r: Reference | undefined, mode: CitationMode, page: string, style: CitationStyle): string {
  if (!r) return "(referência removida)";
  const year = refYear(r) || "[s. d.]";
  const loc = t(page) ? `, ${/^\d/.test(t(page)) ? "p. " : ""}${t(page)}` : "";
  if (mode === "narrative") return `${citationNames(r, style, false)} (${year}${loc})`;
  return `(${citationNames(r, style, true)}, ${year}${loc})`;
}
