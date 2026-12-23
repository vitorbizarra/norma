// Ponte com o Rust. Fora do Tauri (vite no navegador, para desenvolver a
// interface) os documentos ficam no localStorage e a prévia não existe.
import { getVersion } from "@tauri-apps/api/app";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { save } from "@tauri-apps/plugin-dialog";
import type { DocSummary, NormaDoc } from "./types";
import type { ExportModel } from "./export/model";

export const inTauri = "__TAURI_INTERNALS__" in window;

/** Roda `before` e espera terminar antes de a janela fechar. */
export function onAppClose(before: () => Promise<unknown>): () => void {
  if (!inTauri) return () => {};
  const off = getCurrentWindow().onCloseRequested(async () => {
    await before();
  });
  return () => void off.then((f) => f());
}

const LS = "norma.docs";
const lsAll = (): Record<string, NormaDoc> => JSON.parse(localStorage.getItem(LS) ?? "{}");
const summary = (d: NormaDoc): DocSummary => ({
  id: d.id,
  title: d.meta.title,
  template: d.template,
  updatedAt: d.updatedAt,
});

export async function listDocuments(): Promise<DocSummary[]> {
  const list = inTauri ? await invoke<DocSummary[]>("list_documents") : Object.values(lsAll()).map(summary);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadDocument(id: string): Promise<NormaDoc> {
  if (inTauri) return invoke<NormaDoc>("load_document", { id });
  const doc = lsAll()[id];
  if (!doc) throw new Error("Documento não encontrado");
  return doc;
}

export async function saveDocument(doc: NormaDoc): Promise<void> {
  if (inTauri) return invoke("save_document", { id: doc.id, doc });
  localStorage.setItem(LS, JSON.stringify({ ...lsAll(), [doc.id]: doc }));
}

export async function deleteDocument(id: string): Promise<void> {
  if (inTauri) return invoke("delete_document", { id });
  const all = lsAll();
  delete all[id];
  localStorage.setItem(LS, JSON.stringify(all));
}

export interface Version {
  /** Momento em que foi guardada, em ms. */
  id: number;
  /** Vazio nas automáticas. */
  name: string;
  updatedAt: number;
}

/** O histórico de versões só existe no aplicativo. */
export const listVersions = async (id: string) => (inTauri ? invoke<Version[]>("history_list", { id }) : []);
export const loadVersion = (id: string, version: number) => invoke<NormaDoc>("history_load", { id, version });
export const deleteVersion = (id: string, version: number) => invoke<void>("history_delete", { id, version });
/** Guarda o documento como está; sem mudanças desde a última versão, não repete. */
export const saveVersion = async (doc: NormaDoc, name = "") => {
  if (inTauri) await invoke("history_save", { id: doc.id, doc, name, offset: -new Date().getTimezoneOffset() });
};

/** Resposta de uma tool ao assistente de IA. */
export interface ToolReply {
  content: ({ type: "text"; text: string } | { type: "png"; data: string })[];
  error?: boolean;
}
export interface ToolCall {
  id: number;
  tool: string;
  args: Record<string, unknown>;
  /** O assistente que pediu; vazio se a configuração não disser. */
  client: string;
}

export const mcpStart = () => invoke<void>("mcp_start");
export const mcpStop = () => invoke<void>("mcp_stop");
/** Executável que o assistente inicia, com o argumento "mcp-" e o nome do assistente. */
export const mcpCommand = () => invoke<string>("mcp_command");
/** Abre a instalação do Norma no assistente. `false` se ele não estiver instalado. */
export const mcpConnect = (client: string) => invoke<boolean>("mcp_connect", { client });
export const mcpReply = (id: number, reply: ToolReply) => invoke<void>("mcp_reply", { id, reply });
export const onToolCall = (handle: (call: ToolCall) => void) => listen<ToolCall>("mcp-request", (e) => handle(e.payload));
/** Páginas em PNG (base64) e o total de páginas. */
export const renderPng = (model: ExportModel, first: number, count: number) =>
  invoke<{ total: number; pages: string[] }>("mcp_render", { model: JSON.stringify(model), first, count });

export async function renderPages(model: ExportModel): Promise<string[]> {
  if (!inTauri) throw new Error("A prévia paginada só funciona no aplicativo.");
  return invoke<string[]>("render_pages", { model: JSON.stringify(model) });
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 80) || "documento";

function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const FILTERS = { pdf: "PDF", docx: "Documento do Word", norma: "Documento do Norma" };

/** Pergunta onde salvar; devolve o caminho escolhido, ou null se cancelou. */
async function askPath(title: string, ext: keyof typeof FILTERS): Promise<string | null> {
  return save({
    defaultPath: `${safeName(title)}.${ext}`,
    filters: [{ name: FILTERS[ext], extensions: [ext] }],
  });
}

export async function exportPdf(model: ExportModel): Promise<string | null> {
  if (!inTauri) throw new Error("A exportação em PDF só funciona no aplicativo.");
  const path = await askPath(model.meta.title, "pdf");
  if (!path) return null;
  await invoke("export_pdf", { model: JSON.stringify(model), path });
  return path;
}

export async function exportDocx(title: string, bytes: Uint8Array): Promise<string | null> {
  if (!inTauri) {
    download(bytes, `${safeName(title)}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    return "Downloads";
  }
  const path = await askPath(title, "docx");
  if (!path) return null;
  await invoke("write_file", { path, bytes: Array.from(bytes) });
  return path;
}

/** Salva o backup do documento (.norma). */
export async function exportBackup(title: string, text: string): Promise<string | null> {
  if (!inTauri) {
    download(new TextEncoder().encode(text), `${safeName(title)}.norma`, "application/json");
    return "Downloads";
  }
  const path = await askPath(title, "norma");
  if (!path) return null;
  await invoke("write_text", { path, text });
  return path;
}

export interface LookupResult {
  service: "doi" | "brasilapi" | "openlibrary";
  data: unknown;
}

/** Busca uma obra pelo código; a consulta sai pelo Rust, sem abrir a CSP. */
export async function lookupWork(kind: "doi" | "isbn", code: string): Promise<LookupResult> {
  if (!inTauri) throw new Error("A busca só funciona no aplicativo.");
  return kind === "doi" ? invoke("lookup_doi", { doi: code }) : invoke("lookup_isbn", { isbn: code });
}

/** Bytes ocupados pelo cache e por instaladores antigos. */
export const tempSize = () => invoke<number>("temp_size");
/** Apaga esses arquivos; documentos, histórico e preferências ficam. */
export const clearTemp = () => invoke<{ freed: number; left: number }>("temp_clear");

export interface UpdateInfo {
  version: string;
  notes: string;
}

/** Só o app instalado e assinado se atualiza. */
export const updatesAvailable = async () => inTauri && (await invoke<boolean>("updates_available"));
export const appVersion = async () => (inTauri ? getVersion() : "");
export const checkUpdate = () => invoke<UpdateInfo | null>("check_update");
export const downloadUpdate = (onProgress: (v: number) => void) =>
  invoke<void>("download_update", { progress: new Channel<number>(onProgress) });
/** Instala e reabre o app; no Windows, o processo termina durante a chamada. */
export const installUpdate = () => invoke<void>("install_update");
