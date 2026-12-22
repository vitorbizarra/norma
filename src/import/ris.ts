// Leitor de RIS: uma marca de duas letras por linha, de TY até ER.
import type { Reference, RefType } from "../types";
import type { ParsedFile } from "./bibtex";
import { editionNumber, finish, isoDate, monthName, parseDate, parseName, squash } from "./fields";

const TYPES: Record<string, RefType> = {
  JOUR: "artigo", EJOUR: "artigo", JFULL: "artigo", MGZN: "artigo", NEWS: "artigo",
  BOOK: "livro", EBOOK: "livro", EDBOOK: "livro", RPRT: "livro",
  CHAP: "capitulo", ECHAP: "capitulo", CONF: "capitulo", CPAPER: "capitulo",
  THES: "academico",
  ELEC: "site", WEB: "site", BLOG: "site",
};

export function parseRis(source: string): ParsedFile {
  const out: ParsedFile = { items: [], unreadable: [] };
  let tags: Record<string, string[]> | null = null;
  let last = "";
  const close = () => {
    if (tags) out.items.push(toReference(tags));
    tags = null;
  };
  source.split(/\r\n|\r|\n/).forEach((line, i) => {
    const m = /^\s*([A-Z][A-Z0-9]) {1,2}-(?: (.*))?$/.exec(line);
    if (!m) {
      // Texto que continua a marca anterior.
      if (tags && last && line.trim()) tags[last][tags[last].length - 1] += ` ${line.trim()}`;
      return;
    }
    const [, tag, value = ""] = m;
    if (tag === "TY") {
      close();
      tags = {};
    } else if (tag === "ER") return close();
    // Marca solta, fora de uma entrada: avisa uma vez por trecho.
    if (!tags) {
      if (last !== "?") out.unreadable.push(`linha ${i + 1}`);
      last = "?";
      return;
    }
    (tags[tag] ??= []).push(value.trim());
    last = tag;
  });
  close();
  return out;
}

function toReference(tags: Record<string, string[]>) {
  const all = (...keys: string[]) => keys.flatMap((k) => tags[k] ?? []).filter(Boolean);
  const get = (...keys: string[]) => squash(all(...keys)[0] ?? "");
  const notes: string[] = [];
  const ty = get("TY").toUpperCase();
  const url = get("UR");
  let type = TYPES[ty];
  if (!type) {
    type = url ? "site" : "livro";
    notes.push("confira o tipo");
  }
  if (ty === "CONF" || ty === "CPAPER") notes.push("trabalho em evento: confira");
  const authors = all("AU", "A1");
  // No RIS, nome sem vírgula é de instituição.
  const corporate = authors.length === 1 && !authors[0].includes(",") ? squash(authors[0]) : "";
  const editors = all("A2", "ED", "A3").map(parseName);
  const date = parseDate(get("PY", "Y1") || get("DA"));
  const month = date.month || parseDate(get("DA")).month;
  const [start, end] = [get("SP"), get("EP")];
  const container = type === "artigo" ? get("T2", "JF", "JO", "JA", "J2") : type === "capitulo" ? get("T2", "BT") : "";
  if (type === "capitulo" && !container) type = "livro";
  const byEditors = type === "livro" && !authors.length && editors.length > 0;
  if (byEditors) notes.push("autoria dos organizadores");
  const degree = get("M3");
  const data: Partial<Reference> & { type: RefType } = {
    type,
    authors: byEditors ? editors : corporate ? [] : authors.map(parseName),
    corporate,
    editors: type === "capitulo" ? editors : [],
    title: get("TI", "T1", "CT") || (type === "livro" ? get("BT") : ""),
    container,
    year: date.year,
    month: monthName(month),
    volume: get("VL"),
    number: get("IS"),
    pages: start && end && !/[-–]/.test(start) ? `${start}-${end}` : start,
    edition: editionNumber(get("ET")),
    city: get("CY", "PP"),
    publisher: type === "academico" ? "" : get("PB"),
    institution: type === "academico" ? get("PB") : "",
    thesisType: type !== "academico" ? "" : /^(?:phd|doctoral)/i.test(degree) ? "Tese (Doutorado)" : /^master/i.test(degree) ? "Dissertação (Mestrado)" : degree,
    doi: get("DO"),
    url,
    accessed: isoDate(get("Y2")),
  };
  return finish(data, notes);
}
