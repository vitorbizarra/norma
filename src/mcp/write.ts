// Tools de escrita: conferem o pedido do assistente e o transformam em sugestão.
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { numberItems } from "../abnt/numbering";
import { formatReference, plain, REF_TYPES } from "../abnt/references";
import { isArticle } from "../abnt/templates";
import { lookupWork } from "../api";
import { ANCHORED } from "../editor/extensions";
import { finish, givenName, isoDate, type Imported } from "../import/fields";
import { parseCode, readLookup } from "../import/lookup";
import { findDuplicates, parseReferences } from "../import/references";
import type { Abbreviation, Meta, NormaDoc, Person, Reference, RefType, Sections } from "../types";
import { parseBlocks } from "./markdown";
import { locate, show, uniformMarks, type Change, type MetaRow, type Target } from "./suggestions";

type Args = Record<string, unknown>;

/** Tamanho máximo de um texto enviado, em caracteres. */
const MAX_INPUT = 30_000;

function textArg(args: Args, key: string, empty = false): string {
  const v = args[key];
  if (typeof v !== "string" || (!empty && !v.trim())) throw new Error(`Falta o parâmetro "${key}".`);
  if (v.length > MAX_INPUT) throw new Error(`"${key}" passa de ${MAX_INPUT} caracteres. Divida em partes.`);
  return v;
}

export const reason = (args: Args) => (typeof args.reason === "string" ? args.reason.replace(/\s+/g, " ").trim().slice(0, 300) : "");

// ------------------------------------------------- Trocar um trecho

function find(doc: PMNode, text: string) {
  const found = locate(doc, text);
  if (!found.length)
    throw new Error("Trecho não encontrado. Copie exatamente o que está em um só parágrafo ou título, sem os asteriscos da formatação e sem citações, notas ou referências cruzadas no meio.");
  if (found.length > 1) throw new Error(`O trecho aparece ${found.length} vezes. Inclua mais texto em volta, para ele ser único.`);
  return found[0];
}

export function editText(args: Args, editor: Editor): Change {
  const from = textArg(args, "find");
  const to = textArg(args, "replace", true);
  if (/[\r\n]/.test(from + to)) throw new Error("O trecho e o texto novo ficam em um só parágrafo. Para parágrafos novos, use insert_content.");
  if (from === to) throw new Error("O texto novo é igual ao atual.");
  const { doc } = editor.state;
  const at = find(doc, from);
  if (!uniformMarks(doc, at.from, at.to)) throw new Error("O trecho mistura formatações, como negrito em parte dele. Troque cada parte separadamente, para não perder a formatação.");
  const block = doc.resolve(at.from);
  const around = (a: number, b: number) => doc.textBetween(a, b, " ", "(…)");
  return { kind: "text", find: from, replace: to, context: [around(block.start(), at.from), around(at.to, block.end())] };
}

// ------------------------------------------------- Inserir conteúdo

const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 60).trimEnd()}…` : s}”`;
const isBlank = (n: PMNode) => n.type.name === "paragraph" && n.content.size === 0;

/** Fim do texto da seção, antes das subseções dela. */
function sectionEnd(doc: PMNode, id: string): { pos: number; where: string } {
  let current = "s0";
  let count = 0;
  let title = "";
  let end = -1;
  doc.forEach((node, offset) => {
    if (node.type.name === "heading") {
      current = `s${++count}`;
      if (current === id) title = node.textContent.trim();
    }
    // Parágrafos vazios no fim ficam depois do conteúdo novo.
    if (current === id && !(isBlank(node) && end >= 0)) end = offset + node.nodeSize;
  });
  if (end < 0) throw new Error("Seção não encontrada. Use um identificador de get_outline, como s2. O resumo e os outros elementos antes do texto mudam com update_metadata.");
  return { pos: end, where: id === "s0" ? "No início do texto" : `No fim da seção ${quote(title || "sem título")}` };
}

/** Títulos, ilustrações e tabelas numerados, com a posição de cada um. */
function targets(editor: Editor) {
  const at: { pos: number; type: string; section: string }[] = [];
  let headings = 0;
  editor.state.doc.descendants((node, pos, parent) => {
    if (!ANCHORED.includes(node.type.name)) return;
    const section = node.type.name === "heading" && parent?.type.name === "doc" ? `s${++headings}` : "";
    at.push({ pos, type: node.type.name, section });
  });
  // As duas listas seguem a ordem do texto e têm os mesmos blocos.
  return numberItems(editor.getJSON()).map((n, i) => ({ label: n.label, ...at[i] }));
}

/** Começo do id, enquanto ele basta para distinguir a referência. */
export function referenceKey(id: string, all: Reference[]): string {
  const short = id.slice(0, 8);
  return /^[\w-]{4,8}$/.test(short) && all.filter((r) => r.id.startsWith(short)).length === 1 ? short : id;
}

export function insertContent(args: Args, editor: Editor, references: Reference[]): Change {
  const content = textArg(args, "content");
  const { doc } = editor.state;
  let place: { pos: number; where: string };
  if (args.after_text !== undefined) {
    if (args.section !== undefined) throw new Error('Informe "section" ou "after_text", não os dois.');
    const text = textArg(args, "after_text");
    place = { pos: doc.resolve(find(doc, text).from).after(1), where: `Depois de ${quote(text.trim())}` };
  } else place = sectionEnd(doc, textArg(args, "section").trim());

  const wanted = new Map<string, Target>();
  const items = targets(editor);
  const blocks = parseBlocks(content, {
    reference: (key) => {
      const found = references.filter((r) => r.id === key || (key.length >= 4 && r.id.startsWith(key)));
      return found.length === 1 ? found[0].id : null;
    },
    target: (name) => {
      const key = name.toLocaleLowerCase("pt-BR");
      const item = items.find((i) => i.section === key || i.label.toLocaleLowerCase("pt-BR") === key);
      if (!item) throw new Error(`Não há seção, figura ou tabela "${name}". Use o identificador ou o número que aparece em get_outline, como [[s2]] ou [[Figura 1]].`);
      if (!item.label) throw new Error(`"${name}" não tem número, então não pode ser citado.`);
      const target = wanted.get(String(item.pos)) ?? { id: crypto.randomUUID(), pos: item.pos, type: item.type };
      wanted.set(String(item.pos), target);
      return { id: target.id, label: item.label };
    },
  });
  // Confere com o esquema do editor antes de sugerir.
  editor.schema.nodeFromJSON({ type: "doc", content: blocks }).check();
  return { kind: "insert", blocks, where: place.where, pos: place.pos, targets: [...wanted.values()] };
}

// ------------------------------------------------- Dados do trabalho

const FIELDS: Partial<Record<keyof Meta, string>> = {
  title: "Título",
  subtitle: "Subtítulo",
  titleEn: "Título em outra língua",
  author: "Autoria",
  authorNote: "Nota sobre a autoria",
  institution: "Instituição",
  course: "Curso",
  city: "Cidade",
  year: "Ano",
  advisor: "Orientação",
  coadvisor: "Coorientação",
  degree: "Título pretendido",
  dedication: "Dedicatória",
  acknowledgments: "Agradecimentos",
  epigraph: "Epígrafe",
  epigraphAuthor: "Autoria da epígrafe",
  abstractPt: "Resumo",
  keywordsPt: "Palavras-chave",
  abstractEn: "Abstract",
  keywordsEn: "Keywords",
};
const LONG = new Set<keyof Meta>(["dedication", "acknowledgments", "epigraph", "abstractPt", "abstractEn", "authorNote"]);
/** Elemento que precisa estar ligado para o dado aparecer. */
const SHOWN_IN: Partial<Record<keyof Meta, keyof Sections>> = {
  dedication: "dedication",
  acknowledgments: "acknowledgments",
  epigraph: "epigraph",
  epigraphAuthor: "epigraph",
  abstractPt: "abstractPt",
  keywordsPt: "abstractPt",
  abstractEn: "abstractEn",
  keywordsEn: "abstractEn",
  abbreviations: "abbreviations",
};
export const SECTION_NAMES: Partial<Record<keyof Sections, string>> = {
  dedication: "Dedicatória",
  acknowledgments: "Agradecimentos",
  epigraph: "Epígrafe",
  abstractPt: "Resumo",
  abstractEn: "Abstract",
  abbreviations: "Lista de siglas",
};
const NOT_IN_ARTICLE = new Set<keyof Meta>(["dedication", "acknowledgments", "epigraph", "epigraphAuthor", "abbreviations"]);
const ONLY_IN_ARTICLE = new Set<keyof Meta>(["titleEn", "authorNote"]);

export function updateMetadata(args: Args, doc: NormaDoc): Change {
  const { meta } = doc;
  const rows: MetaRow[] = [];
  const add = (key: keyof Meta, label: string, value: Meta[keyof Meta]) => {
    const [before, after] = [show(meta[key]), show(value)];
    if (before === after) return;
    if (isArticle(doc) ? NOT_IN_ARTICLE.has(key) : ONLY_IN_ARTICLE.has(key)) throw new Error(`"${key}" não existe neste tipo de trabalho.`);
    rows.push({ key, label, before, after, value });
  };
  for (const key of Object.keys(FIELDS) as (keyof Meta)[]) {
    if (args[key] === undefined) continue;
    const value = textArg(args, key, true).trim().replace(/\r\n?/g, "\n");
    add(key, FIELDS[key]!, LONG.has(key) ? value : value.replace(/\s+/g, " "));
  }
  if (args.abbreviations !== undefined) {
    if (!Array.isArray(args.abbreviations)) throw new Error('"abbreviations" precisa ser uma lista.');
    const list: Abbreviation[] = meta.abbreviations.map((a) => ({ ...a }));
    for (const item of args.abbreviations as Args[]) {
      const [term, meaning] = [textArg(item ?? {}, "term").trim(), textArg(item ?? {}, "meaning").trim()];
      const known = list.find((a) => a.term.trim() === term);
      if (known) known.meaning = meaning;
      else list.push({ term, meaning });
    }
    add("abbreviations", "Siglas", list);
  }
  if (!rows.length) throw new Error("Nada muda: envie pelo menos um dado diferente do atual.");
  const sections = rows.flatMap((r) => (r.after && SHOWN_IN[r.key] && !doc.sections[SHOWN_IN[r.key]!] ? [SHOWN_IN[r.key]!] : []));
  return { kind: "meta", rows, sections: [...new Set(sections)] };
}

// ------------------------------------------------- Referências

const TEXT_FIELDS = ["corporate", "title", "subtitle", "edition", "city", "publisher", "year", "pages", "container", "volume", "number", "month", "thesisType", "institution", "url", "accessed", "doi", "raw"] as const;

function people(value: unknown, key: string): Person[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`"${key}" precisa ser uma lista.`);
  return value.map((p: Args) => {
    const last = textArg(p ?? {}, "last").trim();
    return givenName(last, typeof p.first === "string" ? p.first.trim() : "");
  });
}

function fromFields(item: Args): Imported {
  if (!REF_TYPES.some((t) => t.id === item.type)) throw new Error(`"type" precisa ser um destes: ${REF_TYPES.map((t) => t.id).join(", ")}.`);
  const data: Partial<Reference> & { type: RefType } = { type: item.type as RefType, authors: people(item.authors, "authors"), editors: people(item.editors, "editors") };
  for (const key of TEXT_FIELDS) if (item[key] !== undefined) data[key] = textArg(item, key, true);
  if (data.accessed && !(data.accessed = isoDate(data.accessed))) throw new Error('"accessed" precisa estar no formato AAAA-MM-DD.');
  if (data.type === "livre") {
    if (!data.raw?.trim()) throw new Error('O tipo "livre" precisa da referência pronta em "raw".');
    return { ref: finish(data).ref, notes: [] };
  }
  delete data.raw;
  return finish(data);
}

export async function addReferences(args: Args, existing: Reference[]): Promise<{ change: Change; skipped: string[] }> {
  const given = ["source", "items", "code"].filter((k) => args[k] !== undefined);
  if (given.length !== 1) throw new Error('Informe só um destes: "source", "items" ou "code".');
  let items: Imported[];
  if (args.source !== undefined) items = parseReferences(textArg(args, "source")).items;
  else if (args.code !== undefined) {
    const { kind, value } = parseCode(textArg(args, "code"));
    items = [readLookup(await lookupWork(kind, value))];
  } else {
    if (!Array.isArray(args.items)) throw new Error('"items" precisa ser uma lista.');
    items = args.items.map((i) => fromFields((i ?? {}) as Args));
  }
  if (!items.length) throw new Error("Nenhuma referência foi encontrada.");
  if (items.length > 200) throw new Error("Envie até 200 referências por vez.");
  const checked = findDuplicates(items, existing);
  const skipped = checked.filter((c) => c.duplicate).map((c) => plain(formatReference(c.ref)));
  const fresh = checked.filter((c) => !c.duplicate).map(({ ref, notes }) => ({ ref, notes }));
  if (!fresh.length) throw new Error(`Nada a acrescentar, porque já está na lista ou em outra sugestão:\n${skipped.map((s) => `- ${s}`).join("\n")}`);
  return { change: { kind: "refs", items: fresh }, skipped };
}
