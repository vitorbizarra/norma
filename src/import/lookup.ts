// Busca por DOI e ISBN: reconhece o código e adapta a resposta de cada serviço
// aos campos de uma referência.
import type { LookupResult } from "../api";
import type { Person, RefType } from "../types";
import { cleanDoi, editionNumber, finish, givenName, monthName, parseDate, parseName, squash, type Imported } from "./fields";

export type Code = { kind: "doi" | "isbn"; value: string };

function validIsbn(s: string): boolean {
  if (/^\d{9}[\dX]$/.test(s)) return [...s].reduce((sum, c, i) => sum + (10 - i) * (c === "X" ? 10 : Number(c)), 0) % 11 === 0;
  return /^97[89]\d{10}$/.test(s) && [...s].reduce((sum, c, i) => sum + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

/** Reconhece um DOI (também como endereço) ou um ISBN; explica quando não é nenhum dos dois. */
export function parseCode(input: string): Code {
  const s = squash(input);
  const doi = cleanDoi(s).replace(/[.,;]+$/, "");
  if (/^10\.\d{4,}[^\s/]*\/\S+$/.test(doi)) return { kind: "doi", value: doi };
  const isbn = s.replace(/^isbn(?:-1[03])?:?/i, "").replace(/[\s\-–]/g, "").toUpperCase();
  if (validIsbn(isbn)) return { kind: "isbn", value: isbn };
  if (/^[\dX]{9,14}$/.test(isbn)) throw new Error("Este ISBN não é válido: confira os dígitos.");
  throw new Error("Digite um DOI, como 10.1590/s0100-15742003000100005, ou um ISBN, como 978-85-359-1484-9.");
}

type Data = Record<string, unknown>;
const isData = (v: unknown): v is Data => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
/** Primeiro texto do campo, sem as marcas de HTML que algumas editoras põem no título. */
const str = (v: unknown): string => {
  const first = list(v)[0];
  if (typeof first === "number") return String(first);
  if (typeof first !== "string") return "";
  return squash(new DOMParser().parseFromString(first, "text/html").body.textContent ?? "");
};

const CSL_TYPES: Record<string, RefType> = {
  "article-journal": "artigo", "journal-article": "artigo", "article-magazine": "artigo", "article-newspaper": "artigo", article: "artigo",
  book: "livro", monograph: "livro", "edited-book": "livro", "reference-book": "livro", report: "livro",
  chapter: "capitulo", "book-chapter": "capitulo", "book-section": "capitulo", "entry-encyclopedia": "capitulo",
  "paper-conference": "capitulo", "proceedings-article": "capitulo",
  thesis: "academico", dissertation: "academico",
  webpage: "site",
};

function cslPeople(v: unknown): { people: Person[]; corporate: string } {
  const people: Person[] = [];
  const entities: string[] = [];
  for (const a of list(v).filter(isData)) {
    const [family, given] = [str(a.family), str(a.given)];
    if (family && given) people.push(givenName([str(a["non-dropping-particle"]), family, str(a.suffix)].filter(Boolean).join(" "), squash(`${given} ${str(a["dropping-particle"])}`)));
    else entities.push(str(a.literal) || str(a.name) || family || given);
  }
  // Só há um campo para entidade; com autores pessoais, a entidade entra na lista deles.
  if (people.length || entities.length > 1) return { people: [...people, ...entities.filter(Boolean).map((last) => ({ last, first: "" }))], corporate: "" };
  return { people, corporate: entities[0] ?? "" };
}

function fromCsl(d: Data): Imported {
  const notes: string[] = [];
  const kind = str(d.type);
  let type = CSL_TYPES[kind];
  if (!type) {
    type = "site";
    notes.push("confira o tipo");
  }
  if (kind === "paper-conference" || kind === "proceedings-article") notes.push("trabalho em evento: confira");
  const container = str(d["container-title"]);
  if (type === "capitulo" && !container) type = "livro";
  const date = [d["published-print"], d.issued, d["published-online"]]
    .filter(isData)
    .map((x) => list(list(x["date-parts"])[0]).map(Number))
    .find((p) => p[0]);
  const authors = cslPeople(d.author);
  const editors = cslPeople(d.editor).people;
  const byEditors = type === "livro" && !authors.people.length && !authors.corporate && editors.length > 0;
  if (byEditors) notes.push("autoria dos organizadores");
  return finish(
    {
      type,
      authors: byEditors ? editors : authors.people,
      corporate: authors.corporate,
      editors: type === "capitulo" ? editors : [],
      title: str(d.title),
      subtitle: str(d.subtitle),
      container: type === "artigo" || type === "capitulo" ? container : "",
      year: date ? String(date[0]) : "",
      month: type === "artigo" ? monthName(date?.[1] ?? 0) : "",
      volume: str(d.volume),
      number: str(d.issue),
      pages: str(d.page),
      edition: editionNumber(str(d.edition) || str(d["edition-number"])),
      city: str(d["publisher-place"]) || str(d["publisher-location"]),
      publisher: type === "academico" || type === "artigo" ? "" : str(d.publisher),
      institution: type === "academico" ? str(d.publisher) : "",
      doi: str(d.DOI),
      url: type === "site" ? str(d.URL) : "",
    },
    notes,
  );
}

const CHECK_AUTHORS = "a lista de autores pode incluir tradutores";

function fromBrasilApi(d: Data): Imported {
  return finish(
    {
      type: "livro",
      authors: list(d.authors).map(str).filter(Boolean).map(parseName),
      title: str(d.title),
      subtitle: str(d.subtitle),
      publisher: str(d.publisher),
      // "São Paulo, SP": a NBR 6023 só pede o estado quando há cidades de mesmo nome.
      city: str(d.location).replace(/\s*[,/-]\s*[A-Z]{2}$/, ""),
      year: parseDate(str(d.year)).year,
    },
    [CHECK_AUTHORS],
  );
}

function fromOpenLibrary(d: Data): Imported {
  const names = (v: unknown) => list(v).filter(isData).map((x) => str(x.name)).filter(Boolean);
  return finish(
    {
      type: "livro",
      authors: names(d.authors).map(parseName),
      title: str(d.title),
      subtitle: str(d.subtitle),
      publisher: names(d.publishers)[0] ?? "",
      city: names(d.publish_places)[0] ?? "",
      year: /\b\d{4}\b/.exec(str(d.publish_date))?.[0] ?? "",
    },
    [CHECK_AUTHORS],
  );
}

const READERS = { doi: fromCsl, brasilapi: fromBrasilApi, openlibrary: fromOpenLibrary };

export function readLookup({ service, data }: LookupResult): Imported {
  if (!isData(data)) throw new Error("O serviço consultado não respondeu como esperado.");
  const found = READERS[service](data);
  if (!found.ref.title) throw new Error("O serviço encontrou o código, mas sem o título da obra.");
  return found;
}
