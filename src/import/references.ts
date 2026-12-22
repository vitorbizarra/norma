// Importação de referências: reconhece o formato e aponta as obras repetidas.
import { refYear } from "../abnt/references";
import type { Reference } from "../types";
import { parseBibtex, type ParsedFile } from "./bibtex";
import { cleanDoi, type Imported } from "./fields";
import { parseRis } from "./ris";

export interface Candidate extends Imported {
  /** Já está na lista do documento, ou aparece antes no mesmo arquivo. */
  duplicate: "document" | "file" | null;
}

/** Arquivos antigos do Windows não estão em UTF-8. */
export function decodeText(bytes: ArrayBuffer): string {
  const [a, b] = new Uint8Array(bytes);
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) return new TextDecoder(a === 0xff ? "utf-16le" : "utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseReferences(text: string): ParsedFile {
  const source = text.replace(/^\ufeff/, "");
  if (/^\s*TY {1,2}-/m.test(source)) return parseRis(source);
  if (/@\s*\p{L}+\s*[{(]/u.test(source)) return parseBibtex(source);
  throw new Error("Nenhuma referência em BibTeX ou RIS foi encontrada.");
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

interface Work {
  doi: string;
  title: string;
  year: string;
  author: string;
}

/** Obras já vistas. É a mesma obra pelo DOI, quando as duas têm; senão, por título, ano e autoria. */
class WorkIndex {
  private dois = new Set<string>();
  private titles = new Map<string, Work[]>();
  /** Referências em texto livre: só dá para procurar dentro delas. */
  private free: { raw: string; text: string; year: string }[] = [];

  private static work(r: Reference): Work {
    return {
      doi: cleanDoi(r.doi).toLowerCase(),
      title: fold(`${r.title} ${r.subtitle}`),
      year: r.year.trim(),
      author: fold(r.authors[0]?.last || r.corporate),
    };
  }

  add(r: Reference) {
    if (r.type === "livre") {
      this.free.push({ raw: r.raw.toLowerCase(), text: ` ${fold(r.raw)} `, year: refYear(r) });
      return;
    }
    const w = WorkIndex.work(r);
    if (w.doi) this.dois.add(w.doi);
    if (w.title) this.titles.set(w.title, [...(this.titles.get(w.title) ?? []), w]);
  }

  has(r: Reference): boolean {
    const w = WorkIndex.work(r);
    if (w.doi && this.dois.has(w.doi)) return true;
    const agree = (x: string, y: string) => !x || !y || x === y;
    const same = (o: Work) => !(w.doi && o.doi) && agree(w.year, o.year) && agree(w.author, o.author);
    if (this.titles.get(w.title)?.some(same)) return true;
    // Título curto apareceria por acaso no meio de outra referência.
    const title = fold(r.title);
    return this.free.some((f) => (w.doi && f.raw.includes(w.doi)) || (title.length >= 8 && f.text.includes(` ${title} `) && (!w.year || f.year.startsWith(w.year))));
  }
}

export function findDuplicates(items: Imported[], existing: Reference[]): Candidate[] {
  const document = new WorkIndex();
  const file = new WorkIndex();
  existing.forEach((r) => document.add(r));
  return items.map((item) => {
    const duplicate = document.has(item.ref) ? "document" : file.has(item.ref) ? "file" : null;
    file.add(item.ref);
    return { ...item, duplicate };
  });
}
