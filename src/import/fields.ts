// Acertos comuns aos dados que vêm de fora (BibTeX, RIS e buscas na internet),
// para caberem nos campos de uma referência do Norma.
import { emptyReference, MONTHS } from "../abnt/references";
import type { Person, Reference, RefType } from "../types";

/** Referência trazida de fora, com o que precisa de conferência. */
export interface Imported {
  ref: Reference;
  notes: string[];
}

export const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Partículas do português vão para o fim do prenome: SILVA, João da. */
const PARTICLES = /^(?:d[aeo]s?|e)$/i;
/** Indicação de parentesco faz parte do sobrenome: SILVA NETO, João. */
const KINSHIP = /^(?:filho|neto|sobrinho|j[uú]nior|jr\.?)$/i;

/** Sobrenome e prenome já separados, com as partículas no lugar. */
export function givenName(last: string, first: string): Person {
  const words = last.split(" ").filter(Boolean);
  const particles: string[] = [];
  while (words.length > 1 && PARTICLES.test(words[0])) particles.push(words.shift()!.toLowerCase());
  return { last: words.join(" "), first: squash([first, ...particles].join(" ")) };
}

/** "Silva, João", "Silva, Neto, João" (com parentesco) ou "João da Silva". */
export function parseName(name: string): Person {
  const s = squash(name);
  const parts = s.split(",").map((p) => p.trim());
  if (parts.length > 2) return givenName(`${parts[0]} ${parts[1]}`, parts.slice(2).join(", "));
  if (parts.length === 2) return KINSHIP.test(parts[1]) ? { last: s.replace(",", ""), first: "" } : givenName(parts[0], parts[1]);
  const words = s.split(" ");
  let at = words.length - 1;
  if (at > 1 && KINSHIP.test(words[at])) at--;
  // Outras partículas em minúsculas ("van der Berg") começam o sobrenome.
  while (at > 1 && /^\p{Ll}/u.test(words[at - 1]) && !PARTICLES.test(words[at - 1])) at--;
  return { last: words.slice(at).join(" "), first: words.slice(0, at).join(" ") };
}

export const cleanDoi = (s: string) => squash(s).replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");

/** "2020-03-12", "2020/3/12/" ou "2020" → ano, mês (1 a 12) e dia. */
export function parseDate(s: string): { year: string; month: number; day: number } {
  const m = /^(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/.exec(s.trim());
  return { year: m?.[1] ?? "", month: Number(m?.[2] ?? 0), day: Number(m?.[3] ?? 0) };
}

export const isoDate = (s: string) => {
  const d = parseDate(s);
  return d.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "";
};

const ENGLISH = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Mês por número ou nome em inglês ou português, abreviado como na NBR 6023; o que não reconhece fica como veio. */
export function monthName(s: string | number): string {
  const text = squash(String(s));
  const n = Number(text);
  if (n >= 1 && n <= 12) return MONTHS[n - 1];
  if (!/^\p{L}+\.?$/u.test(text)) return n === 0 ? "" : text;
  const key = text.slice(0, 3).toLowerCase();
  const i = Math.max(ENGLISH.indexOf(key), MONTHS.findIndex((m) => m.startsWith(key)));
  return i >= 0 ? MONTHS[i] : text;
}

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/** "2nd", "Second edition" e "2. ed." viram "2"; a primeira edição não é indicada. */
export function editionNumber(s: string): string {
  const text = squash(s);
  const n = /^(\d+)\s*(?:st|nd|rd|th|[ªº.])?\s*(?:ed(?:\.|ition|ição)?)?$/i.exec(text)?.[1] ?? "";
  const word = ORDINALS.indexOf(text.toLowerCase().split(" ")[0]);
  const value = n || (word >= 0 ? String(word + 1) : text);
  return value === "1" ? "" : value;
}

const WITH_SUBTITLE: RefType[] = ["livro", "artigo", "academico"];

/** Completa a referência e anota o que falta conferir. */
export function finish(data: Partial<Reference> & { type: RefType }, notes: string[] = []): Imported {
  const ref: Reference = { ...emptyReference(data.type), ...data };
  for (const key of Object.keys(ref) as (keyof Reference)[]) {
    const v = ref[key];
    if (typeof v === "string") (ref[key] as string) = squash(v);
  }
  // Só o título fica em destaque: o subtítulo tem campo próprio.
  const colon = ref.title.indexOf(": ");
  if (!ref.subtitle && colon > 0 && WITH_SUBTITLE.includes(ref.type)) {
    ref.subtitle = ref.title.slice(colon + 2).trim();
    ref.title = ref.title.slice(0, colon).trim();
  }
  ref.title = ref.title.replace(/([^.])\.$/, "$1");
  ref.pages = ref.pages.replace(/\s*[-–—]+\s*/g, "-");
  ref.doi = cleanDoi(ref.doi);
  // O endereço do DOI repetiria o próprio DOI.
  if (ref.doi && cleanDoi(ref.url).toLowerCase() === ref.doi.toLowerCase()) ref.url = "";
  ref.authors = ref.authors.filter((p) => p.last || p.first);
  const out = [...notes];
  if (!ref.title) out.push("sem título");
  if (!ref.authors.length && !ref.corporate) out.push("sem autoria");
  if (!ref.year) out.push("sem ano");
  if (ref.url && !ref.accessed) out.push("sem data de acesso");
  if (!ref.authors.length) ref.authors = [{ last: "", first: "" }];
  return { ref, notes: out };
}
