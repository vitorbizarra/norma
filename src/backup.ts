// Backup em arquivo (.norma): um JSON com o documento inteiro, imagens e
// referências incluídas. Ao abrir, tudo é conferido antes de virar documento.
import { getSchema, type JSONContent } from "@tiptap/core";
import { emptyReference, REF_TYPES } from "./abnt/references";
import { emptyMeta, normalizeDoc, TEMPLATES } from "./abnt/templates";
import { documentExtensions } from "./editor/schema";
import type { NormaDoc, Reference } from "./types";

const TYPE = "norma-document";
/**
 * Versão do formato. Aumente sempre que o documento ganhar algo que uma versão
 * anterior do Norma perderia ao abrir: campo, bloco ou atributo novo.
 */
const FORMAT = 2;

/**
 * Menor versão que lê o documento sem perda: as referências cruzadas chegaram na
 * 2, e quem não as usa continua com arquivos que o Norma 0.3 abre.
 */
const formatOf = (node: JSONContent): number => (node.type === "crossref" ? 2 : Math.max(1, ...(node.content ?? []).map(formatOf)));

/** O arquivo veio de uma versão mais nova do Norma: abrir perderia conteúdo. */
export class NewerBackupError extends Error {
  constructor(readonly app: string) {
    super("O arquivo foi criado por uma versão mais nova do Norma.");
  }
}

export function serializeBackup(doc: NormaDoc, app: string): string {
  const text = JSON.stringify({ type: TYPE, format: formatOf(doc.body), app, doc });
  // Um backup que não abre não serve: confere agora, enquanto o original existe.
  try {
    parseBackup(text);
  } catch (e) {
    throw new Error(`Não foi possível criar o backup: ${e instanceof Error ? e.message.replace("o arquivo está danificado ou não é do Norma", "há um dado inválido no documento") : e}`);
  }
  return text;
}

type Fields = Record<string, unknown>;

const invalid = (what: string) => new Error(`o arquivo está danificado ou não é do Norma (${what}).`);
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);

/** Confere os campos presentes pelo tipo dos campos do modelo; os que faltam recebem o valor padrão depois. */
function checkFields(value: unknown, model: object, what: string): Fields {
  if (!isObject(value)) throw invalid(what);
  for (const [key, sample] of Object.entries(model)) {
    const v = value[key];
    if (v === undefined || sample === null) continue;
    if (typeof v !== typeof sample || Array.isArray(v) !== Array.isArray(sample) || v === null) throw invalid(`${what}: ${key}`);
  }
  return value;
}

/** Lista em que todo item tem todos os campos do modelo. */
function checkList(value: unknown, item: object, what: string) {
  if (value === undefined) return;
  if (!Array.isArray(value)) throw invalid(what);
  for (const v of value) {
    checkFields(v, item, what);
    if (Object.keys(item).some((k) => v[k] === undefined)) throw invalid(what);
  }
}

/** Uma imagem com base64 quebrado impediria a prévia e o PDF do documento inteiro. */
function checkImage(src: unknown, what: string) {
  if (typeof src !== "string") throw invalid(what);
  const comma = src.indexOf(";base64,");
  if (!src.startsWith("data:") || comma < 0) return;
  const data = src.slice(comma + 8);
  if (data.length % 4 || /[^A-Za-z0-9+/=]/.test(data) || /=[^=]/.test(data.slice(-4))) throw invalid(what);
}

function checkBody(body: unknown) {
  if (!isObject(body) || body.type !== "doc") throw invalid("texto");
  let root;
  try {
    // O esquema do editor recusa blocos desconhecidos ou fora de lugar.
    root = getSchema(documentExtensions()).nodeFromJSON(body);
    root.check();
  } catch {
    throw invalid("texto");
  }
  root.descendants((node) => {
    for (const [name, spec] of Object.entries(node.type.spec.attrs ?? {})) {
      const v = node.attrs[name];
      if (typeof spec.default === "string" && typeof v !== "string") throw invalid(`texto: ${node.type.name}`);
      // Um número que não pôde ser lido é salvo como null.
      if (typeof spec.default === "number" && typeof v !== "number" && v !== null) throw invalid(`texto: ${node.type.name}`);
    }
    if (node.attrs.anchor != null && typeof node.attrs.anchor !== "string") throw invalid(`texto: ${node.type.name}`);
    if (node.type.name === "figure") checkImage(node.attrs.src, "imagem");
  });
}

const SETTINGS = { font: "", size: 0, small: 0, indent: 0, citationStyle: "" };

/** Lê um backup e devolve o documento como cópia, com id novo. */
export function parseBackup(text: string): NormaDoc {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw invalid("conteúdo ilegível");
  }
  if (!isObject(file) || file.type !== TYPE || typeof file.format !== "number") throw invalid("formato desconhecido");
  if (file.format > FORMAT) throw new NewerBackupError(typeof file.app === "string" ? file.app.slice(0, 20) : "");

  const doc = file.doc;
  if (!isObject(doc) || !TEMPLATES.some((t) => t.id === doc.template)) throw invalid("tipo de trabalho");
  const settings = checkFields(doc.settings, SETTINGS, "formatação");
  if (settings.font !== undefined && settings.font !== "times" && settings.font !== "arial") throw invalid("formatação: font");
  if (settings.citationStyle !== undefined && settings.citationStyle !== "2023" && settings.citationStyle !== "2002") throw invalid("formatação: citationStyle");
  for (const key of ["size", "small"]) if (settings[key] !== undefined && !(Number(settings[key]) >= 6 && Number(settings[key]) <= 24)) throw invalid(`formatação: ${key}`);
  if (settings.indent !== undefined && !(Number(settings.indent) >= 0 && Number(settings.indent) <= 5)) throw invalid("formatação: indent");

  const meta = checkFields(doc.meta, emptyMeta(), "dados do trabalho");
  checkList(meta.examiners, { name: "", institution: "" }, "banca");
  checkList(meta.abbreviations, { term: "", meaning: "" }, "siglas");
  if (meta.catalogCard !== undefined && meta.catalogCard !== null) {
    checkList([meta.catalogCard], { src: "", natW: 0, natH: 0 }, "ficha catalográfica");
    checkImage((meta.catalogCard as Fields).src, "ficha catalográfica");
  }
  checkFields(doc.sections, TEMPLATES[0].sections, "elementos do trabalho");

  if (!Array.isArray(doc.references)) throw invalid("referências");
  const references = doc.references.map((r) => {
    checkFields(r, emptyReference(), "referências");
    if (typeof r.id !== "string" || !REF_TYPES.some((t) => t.id === r.type)) throw invalid("referências");
    checkList(r.authors, { last: "", first: "" }, "referências: autores");
    checkList(r.editors, { last: "", first: "" }, "referências: organizadores");
    return { ...emptyReference(r.type), ...r } as Reference;
  });
  checkBody(doc.body);

  const now = Date.now();
  return normalizeDoc({
    ...(doc as unknown as NormaDoc),
    id: crypto.randomUUID(),
    version: 1,
    createdAt: typeof doc.createdAt === "number" ? doc.createdAt : now,
    updatedAt: now,
    references,
  });
}
