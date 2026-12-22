// Respostas às tools do MCP. As definições (nome, descrição e parâmetros) ficam
// em src-tauri/src/mcp_tools.json.
import { formatReference, plain } from "../abnt/references";
import { templateById } from "../abnt/templates";
import { lookupWork, renderPng, type ToolReply } from "../api";
import { toExportModel } from "../export/model";
import { parseCode, readLookup } from "../import/lookup";
import type { DocSummary, NormaDoc } from "../types";
import { Reader } from "./read";
import type { Change, Status, Suggestions } from "./suggestions";
import { addReferences, editText, insertContent, reason, referenceKey, updateMetadata } from "./write";

/** O que as tools podem ver. */
export interface Access {
  documents: () => DocSummary[];
  /** O documento como está na tela, com o que ainda não foi salvo. */
  load: (id: string) => Promise<NormaDoc>;
  suggestions: Suggestions;
  /** A pessoa deixou os assistentes sugerirem mudanças. */
  canSuggest: () => boolean;
  /** Quem está pedindo. */
  client: string;
}

type Args = Record<string, unknown>;

const text = (s: string): ToolReply => ({ content: [{ type: "text", text: s }] });

function str(args: Args, key: string): string {
  const v = args[key];
  if (typeof v !== "string" || !v.trim()) throw new Error(`Falta o parâmetro "${key}".`);
  return v.trim();
}
function int(args: Args, key: string, fallback: number, min: number, max = Infinity): number {
  const v = args[key] ?? fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
    throw new Error(`"${key}" precisa ser um número inteiro ${max < Infinity ? `de ${min} a ${max}` : `a partir de ${min}`}.`);
  return v;
}

async function open(args: Args, access: Access): Promise<NormaDoc> {
  const id = str(args, "document");
  // A mesma resposta para o que não existe e o que não foi liberado.
  if (!access.documents().some((d) => d.id === id)) throw new Error("Documento não encontrado entre os liberados. Veja list_documents.");
  return access.load(id);
}
const reader = async (args: Args, access: Access) => new Reader(await open(args, access));

/** Tamanho máximo de uma leitura, em caracteres. */
const MAX_TEXT = 30_000;

const STATUS: Record<Status, string> = {
  pending: "espera a decisão da pessoa",
  accepted: "aceita, já está no documento",
  refused: "recusada pela pessoa",
  stale: "descartada, porque o texto mudou antes da decisão",
};
const KINDS: Record<Change["kind"], string> = { text: "troca de trecho", insert: "conteúdo novo", meta: "dados do trabalho", refs: "referências" };

/** Documento liberado, aberto na tela e com permissão de sugerir. */
async function writable(args: Args, access: Access) {
  const doc = await open(args, access);
  if (!access.canSuggest()) throw new Error('A pessoa não permitiu sugestões. Peça para ela marcar "Pode sugerir mudanças" em "Configurações", no menu lateral do Norma, na seção "Assistentes de IA".');
  const editor = access.suggestions.open(doc.id);
  return { doc, editor, references: [...doc.references, ...access.suggestions.waitingRefs(doc.id)] };
}
function suggest(args: Args, access: Access, doc: NormaDoc, change: Change, extra = ""): ToolReply {
  const { id } = access.suggestions.add(doc.id, access.client, reason(args), change);
  return text(`Sugestão ${id} enviada. Ela ainda não está no documento: a pessoa vai aceitar ou recusar no Norma. Veja o resultado em list_suggestions.${extra}`);
}

const TOOLS = new Map<string, (args: Args, access: Access) => Promise<ToolReply>>([
  [
    "list_documents",
    async (_, access) => {
      const docs = access.documents();
      if (!docs.length) return text("Nenhum documento liberado. A pessoa escolhe quais liberar em “Configurações”, no menu lateral do Norma, na seção “Assistentes de IA”.");
      const when = (ms: number) => new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      return text(docs.map((d) => `- ${d.title.trim() || "Sem título"} (${templateById(d.template).name}, editado em ${when(d.updatedAt)}). Identificador: ${d.id}`).join("\n"));
    },
  ],
  ["get_outline", async (args, access) => text((await reader(args, access)).outline())],
  [
    "read_section",
    async (args, access) => {
      const full = (await reader(args, access)).section(str(args, "section"));
      if (full === null) throw new Error("Seção não encontrada. Os identificadores mudam quando as seções mudam: veja get_outline.");
      const to = int(args, "offset", 0, 0) + MAX_TEXT;
      return text(full.slice(to - MAX_TEXT, to) + (to < full.length ? `\n\n[Continua. Leia o resto com offset ${to}.]` : ""));
    },
  ],
  [
    "search_text",
    async (args, access) => {
      const query = str(args, "query");
      if (query.length < 2) throw new Error("Busque por pelo menos 2 caracteres.");
      return text((await reader(args, access)).search(query));
    },
  ],
  ["list_references", async (args, access) => text((await reader(args, access)).references())],
  ["check_document", async (args, access) => text((await reader(args, access)).check())],
  [
    "lookup_reference",
    async (args) => {
      const { kind, value } = parseCode(str(args, "code"));
      const { ref, notes } = readLookup(await lookupWork(kind, value));
      return text(`${plain(formatReference(ref))}\n\n${["Não foi salva. Confira os dados", ...notes].join("; ")}.`);
    },
  ],
  [
    "edit_text",
    async (args, access) => {
      const { doc, editor } = await writable(args, access);
      return suggest(args, access, doc, editText(args, editor));
    },
  ],
  [
    "insert_content",
    async (args, access) => {
      const { doc, editor, references } = await writable(args, access);
      return suggest(args, access, doc, insertContent(args, editor, references));
    },
  ],
  [
    "update_metadata",
    async (args, access) => {
      const { doc } = await writable(args, access);
      return suggest(args, access, doc, updateMetadata(args, doc));
    },
  ],
  [
    "add_references",
    async (args, access) => {
      const { doc, references } = await writable(args, access);
      const { change, skipped } = await addReferences(args, references);
      const added = change.kind === "refs" ? change.items.map((i) => i.ref) : [];
      const all = [...references, ...added];
      const list = added.map((r) => `- [@${referenceKey(r.id, all)}] ${plain(formatReference(r))}`);
      const notes = change.kind === "refs" ? change.items.flatMap((i) => i.notes) : [];
      return suggest(
        args,
        access,
        doc,
        change,
        `\n\nReferências sugeridas, com a chave para citar:\n${list.join("\n")}${notes.length ? `\n\nConfira: ${[...new Set(notes)].join("; ")}.` : ""}${skipped.length ? `\n\nJá estavam na lista e ficaram de fora:\n${skipped.map((s) => `- ${s}`).join("\n")}` : ""}`,
      );
    },
  ],
  [
    "list_suggestions",
    async (args, access) => {
      const doc = await open(args, access);
      const list = access.suggestions.of(doc.id);
      return text(list.map((s) => `- ${s.id} (${KINDS[s.change.kind]}): ${STATUS[s.status]}.`).join("\n") || "Nenhuma sugestão desde que o Norma foi aberto.");
    },
  ],
  [
    "render_pages",
    async (args, access) => {
      const first = int(args, "first", 1, 1);
      const count = int(args, "count", 1, 1, 4);
      const { total, pages } = await renderPng(toExportModel(await open(args, access)), first, count);
      if (!pages.length) throw new Error(`O documento tem ${total} páginas.`);
      const last = first + pages.length - 1;
      const which = last > first ? `Páginas ${first} a ${last}` : `Página ${first}`;
      return { content: [{ type: "text", text: `${which} de ${total}, contando a capa.` }, ...pages.map((data) => ({ type: "png" as const, data }))] };
    },
  ],
]);

export async function runTool(name: string, args: Args, access: Access): Promise<ToolReply> {
  try {
    const tool = TOOLS.get(name);
    if (!tool) throw new Error(`Tool desconhecida: ${name}.`);
    return await tool(args, access);
  } catch (e) {
    return { ...text(e instanceof Error ? e.message : String(e)), error: true };
  }
}
