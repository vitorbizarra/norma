// Leitor de BibTeX e BibLaTeX. Lê o arquivo caractere a caractere, porque os
// valores podem ter chaves aninhadas, e troca os comandos do LaTeX por texto.
import type { Person, Reference, RefType } from "../types";
import { editionNumber, finish, isoDate, monthName, parseDate, parseName, squash, type Imported } from "./fields";

export interface ParsedFile {
  items: Imported[];
  /** Entradas que não deu para ler, pelo nome ou pela linha. */
  unreadable: string[];
}

const COMBINING: Record<string, string> = {
  "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", '"': "\u0308", "=": "\u0304", ".": "\u0307",
  c: "\u0327", v: "\u030c", u: "\u0306", H: "\u030b", r: "\u030a", k: "\u0328", d: "\u0323", b: "\u0331",
};
const SYMBOLS: Record<string, string | undefined> = {
  ss: "ß", o: "ø", O: "Ø", l: "ł", L: "Ł", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", i: "ı", j: "ȷ",
  textendash: "–", textemdash: "—", textquoteright: "’", textquoteleft: "‘", textquotedblleft: "“", textquotedblright: "”",
  textordfeminine: "ª", textordmasculine: "º", textdegree: "°", dots: "…", ldots: "…", textbackslash: "\\", textasciitilde: "~",
};
const accent = (mark: string, letter: string) => (letter.replace("ı", "i").replace("ȷ", "j") + COMBINING[mark]).normalize("NFC");

/** Troca acentos e símbolos do LaTeX por texto; as chaves que protegem maiúsculas continuam. */
function decodeLatex(s: string): string {
  return s
    .replace(/\\([ij])(?![A-Za-z])\s?/g, (_, c: string) => SYMBOLS[c]!)
    .replace(/\{\\(['`^~"=.])\s*(?:\{(\p{L})\}|(\p{L}))\}/gu, (_, m: string, a?: string, b?: string) => accent(m, a ?? b!))
    .replace(/\\(['`^~"=.])\s*(?:\{(\p{L})\}|(\p{L}))/gu, (_, m: string, a?: string, b?: string) => accent(m, a ?? b!))
    .replace(/\{\\([cvuHrkdb])(?:\s*\{(\p{L})\}|\s+(\p{L}))\}/gu, (_, m: string, a?: string, b?: string) => accent(m, a ?? b!))
    .replace(/\\([cvuHrkdb])(?:\s*\{(\p{L})\}|\s+(\p{L}))/gu, (_, m: string, a?: string, b?: string) => accent(m, a ?? b!))
    .replace(/\\([A-Za-z]+)(?:\{\}|\s+|(?![A-Za-z]))/g, (all, name: string) => (SYMBOLS[name] ?? all))
    // \emph{texto}, \textit{texto}…: fica o texto.
    .replace(/\\[A-Za-z]+\*?\s*/g, "")
    .replace(/(^|[^\\])~/g, "$1 ")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/``|''/g, '"')
    .replace(/\\([&%$#_{}~\\ ])/g, (_, c: string) => (c === "{" || c === "}" ? "" : c))
    .replace(/(^|[^\\])\$/g, "$1");
}

const text = (s: string) => squash(decodeLatex(s).replace(/[{}]/g, ""));
/** Em endereços, o til e os traços são do próprio endereço. */
const link = (s: string) => squash(s.replace(/\\url\s*/g, "").replace(/\\([&%$#_~])/g, "$1").replace(/[{}]/g, ""));

/** Divide em `separator` só fora das chaves. */
function splitOutside(s: string, separator: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") depth--;
    else if (depth === 0) {
      separator.lastIndex = i;
      const m = separator.exec(s);
      if (m) {
        out.push(s.slice(start, i));
        i += m[0].length - 1;
        start = i + 1;
      }
    }
  }
  return [...out, s.slice(start)].map((p) => p.trim()).filter(Boolean);
}

function names(value: string | undefined): { people: Person[]; corporate: string; others: boolean } {
  const list = splitOutside(decodeLatex(value ?? ""), /\s+and\s+/iy);
  const people: Person[] = [];
  let corporate = "";
  let others = false;
  for (const raw of list) {
    const name = squash(raw.replace(/[{}]/g, ""));
    if (/^others$/i.test(name)) others = true;
    // Nome inteiro entre chaves é de instituição.
    else if (/^\{[^{}]*\}$/.test(raw) && /\s|^\{\p{Lu}+\}$/u.test(raw) && list.length === 1) corporate = name;
    else people.push(parseName(name));
  }
  return { people, corporate, others };
}

const TYPES: Record<string, RefType> = {
  article: "artigo", periodical: "artigo", suppperiodical: "artigo",
  book: "livro", mvbook: "livro", booklet: "livro", manual: "livro", proceedings: "livro", collection: "livro", techreport: "livro", report: "livro",
  incollection: "capitulo", inbook: "capitulo", bookinbook: "capitulo", suppbook: "capitulo", inproceedings: "capitulo", conference: "capitulo",
  phdthesis: "academico", mastersthesis: "academico", thesis: "academico",
  online: "site", electronic: "site", www: "site",
};

function thesisType(type: string, declared: string): string {
  if (type === "phdthesis" || /^(?:phd|doctoral)/i.test(declared)) return "Tese (Doutorado)";
  if ((type === "mastersthesis" && !declared) || /^(?:ma|master)/i.test(declared)) return "Dissertação (Mestrado)";
  return declared;
}

function toReference(type: string, f: Record<string, string>): Imported {
  const get = (...keys: string[]) => text(keys.map((k) => f[k]).find((v) => v?.trim()) ?? "");
  const notes: string[] = [];
  const url = link(f.url ?? "");
  let kind = TYPES[type];
  if (!kind) {
    kind = url ? "site" : "livro";
    notes.push("confira o tipo");
  }
  // No BibTeX clássico, @inbook traz só o título do livro.
  if (kind === "capitulo" && !get("booktitle")) kind = "livro";
  if (type === "inproceedings" || type === "conference") notes.push("trabalho em evento: confira");
  const authors = names(f.author);
  const editors = names(f.editor);
  if (authors.others) notes.push("há autores não listados no arquivo");
  const date = parseDate(get("date"));
  const noAuthor = !authors.people.length && !authors.corporate;
  const data: Partial<Reference> & { type: RefType } = {
    type: kind,
    // Livro sem autor entra pelos organizadores.
    authors: noAuthor && kind === "livro" ? editors.people : authors.people,
    corporate: authors.corporate,
    editors: kind === "capitulo" ? editors.people : [],
    title: get("title"),
    subtitle: get("subtitle"),
    container: kind === "capitulo" ? get("booktitle") : kind === "artigo" ? get("journal", "journaltitle") : "",
    year: get("year") || date.year,
    month: monthName(get("month") || date.month),
    volume: get("volume"),
    number: get("number", "issue"),
    pages: get("pages"),
    edition: editionNumber(get("edition")),
    city: splitOutside(get("address", "location"), /;/y)[0] ?? "",
    publisher: get("publisher") || (kind === "site" ? get("organization", "howpublished").replace(/^https?:\S+$/, "") : kind === "livro" ? get("institution", "organization") : ""),
    institution: kind === "academico" ? get("school", "institution") : "",
    thesisType: kind === "academico" ? thesisType(type, get("type")) : "",
    doi: link(f.doi ?? ""),
    url,
    accessed: isoDate(link(f.urldate ?? "")),
  };
  if (noAuthor && kind === "livro" && editors.people.length) notes.push("autoria dos organizadores");
  return finish(data, notes);
}

export function parseBibtex(source: string): ParsedFile {
  const items: Imported[] = [];
  const unreadable: string[] = [];
  const strings = new Map<string, string>();
  let i = 0;

  const space = () => {
    while (i < source.length && /\s/.test(source[i])) i++;
  };
  const word = () => {
    const m = /[^\s"#%'(),={}]+/y;
    m.lastIndex = i;
    const w = m.exec(source)?.[0] ?? "";
    i += w.length;
    return w;
  };
  /** Conteúdo até `close`, com chaves equilibradas. */
  const until = (close: string) => {
    const start = ++i;
    for (let depth = 0; i < source.length; i++) {
      const c = source[i];
      if (c === "\\") i++;
      else if (depth === 0 && c === close) return source.slice(start, i++);
      else if (c === "{") depth++;
      else if (c === "}" && --depth < 0) break;
    }
    throw new Error("valor sem fim");
  };
  const value = (): string => {
    let out = "";
    do {
      space();
      if (source[i] === "#") i++;
      space();
      if (source[i] === "{") out += until("}");
      else if (source[i] === '"') out += until('"');
      else {
        const w = word();
        if (!w) throw new Error("valor vazio");
        out += strings.get(w.toLowerCase()) ?? w;
      }
      space();
    } while (source[i] === "#");
    return out;
  };

  // Só um @ no começo da linha abre uma entrada: em outros lugares, pode ser um e-mail.
  const entry = /(?:^|[\n\r}])[ \t]*@[ \t]*(\p{L}+)\s*([{(])/gu;
  for (let m = entry.exec(source); m; m = entry.exec(source)) {
    i = m.index + m[0].length;
    const type = m[1].toLowerCase();
    if (type === "comment" || type === "preamble") continue;
    const close = m[2] === "{" ? "}" : ")";
    let key = "";
    try {
      const fields: Record<string, string> = {};
      if (type !== "string") {
        space();
        const end = source.slice(i).search(/[,\n\r})]/);
        key = source.slice(i, i + Math.max(0, end)).trim();
        i += Math.max(0, end);
      }
      for (;;) {
        while (/[\s,]/.test(source[i] ?? "")) i++;
        if (source[i] === close) break;
        const name = word().toLowerCase();
        space();
        if (!name || source[i] !== "=") throw new Error("campo sem valor");
        i++;
        const v = value();
        fields[name] ??= v;
      }
      i++;
      if (type === "string") Object.entries(fields).forEach(([k, v]) => strings.set(k, v));
      else items.push(toReference(type, fields));
      entry.lastIndex = i - 1;
    } catch {
      const line = source.slice(0, m.index + m[0].length).split(/\r\n|\r|\n/).length;
      unreadable.push(key ? `${key} (linha ${line})` : `linha ${line}`);
      // Continua na próxima entrada, sem confiar no ponto em que a leitura parou.
      entry.lastIndex = m.index + m[0].length;
    }
  }
  return { items, unreadable };
}
