// Respostas às tools do MCP. As definições (nome, descrição e parâmetros) ficam
// em src-tauri/src/mcp_tools.json.
import { templateById } from "../abnt/templates";
import type { ToolReply } from "../api";
import type { DocSummary, NormaDoc } from "../types";

/** O que as tools podem ver. */
export interface Access {
  documents: () => DocSummary[];
  /** O documento como está na tela, com o que ainda não foi salvo. */
  load: (id: string) => Promise<NormaDoc>;
}

type Args = Record<string, unknown>;

const text = (s: string): ToolReply => ({ content: [{ type: "text", text: s }] });

const TOOLS = new Map<string, (args: Args, access: Access) => Promise<ToolReply>>([
  [
    "list_documents",
    async (_, access) => {
      const docs = access.documents();
      if (!docs.length) return text("Nenhum documento liberado. A pessoa escolhe quais liberar no Norma, em “Assistentes de IA”, no menu lateral.");
      const when = (ms: number) => new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      return text(docs.map((d) => `- ${d.title.trim() || "Sem título"} (${templateById(d.template).name}, editado em ${when(d.updatedAt)}). Identificador: ${d.id}`).join("\n"));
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
