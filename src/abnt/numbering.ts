// Numeração de seções, apêndices, anexos, ilustrações e tabelas, na ordem do
// texto. É a mesma conta para o editor, o PDF e o DOCX.
import type { JSONContent } from "@tiptap/core";
import { isImage } from "../images";
import { kindById } from "./illustrations";

export type PostKind = "apendice" | "anexo";

export interface Numbered {
  node: JSONContent;
  type: "section" | "post" | "figure" | "table";
  /** Como a referência cruzada aparece: "2.1", "Apêndice A", "Figura 1". Vazio no que não tem número. */
  label: string;
  /** Identificador criado quando algo aponta para o item. */
  anchor: string;
}

const letter = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : `${String.fromCharCode(65 + Math.floor(n / 26) - 1)}${String.fromCharCode(65 + (n % 26))}`);

/** Conteúdo que aparece mesmo sem texto: uma citação sozinha já faz um título. */
const hasContent = (n: JSONContent): boolean => (n.type === "text" ? !!n.text?.trim() : n.type === "citation" || n.type === "crossref" || !!n.content?.some(hasContent));

/** Nível do título, de 1 a 5. */
export const headingLevel = (n: JSONContent) => Math.min(5, Math.max(1, Number(n.attrs?.level ?? 1)));

export function postKind(n: JSONContent): PostKind | null {
  const post = n.attrs?.post;
  return headingLevel(n) === 1 && (post === "apendice" || post === "anexo") ? post : null;
}

/** Todos os títulos, ilustrações e tabelas, na ordem do texto, com o número de cada um. */
export function numberItems(body: JSONContent): Numbered[] {
  const out: Numbered[] = [];
  const sections = [0, 0, 0, 0, 0];
  const post = { apendice: 0, anexo: 0 };
  const kinds: Record<string, number> = {};
  let afterPost = false;

  const add = (node: JSONContent, type: Numbered["type"], label: string) =>
    out.push({ node, type, label, anchor: typeof node.attrs?.anchor === "string" ? node.attrs.anchor : "" });
  const byKind = (id: string) => {
    const kind = kindById(id);
    kinds[kind.id] = (kinds[kind.id] ?? 0) + 1;
    return `${kind.label} ${kinds[kind.id]}`;
  };

  const walk = (node: JSONContent, parent: JSONContent | null, inTable: boolean) => {
    if (node.type === "heading") {
      const kind = postKind(node);
      const level = headingLevel(node);
      let label = "";
      // Dentro de tabelas, o título sai como texto comum.
      if (kind && !inTable) {
        afterPost = true;
        label = `${kind === "apendice" ? "Apêndice" : "Anexo"} ${letter(post[kind]++)}`;
      } else if (!inTable && !afterPost && hasContent(node)) {
        sections[level - 1]++;
        sections.fill(0, level);
        label = sections.slice(0, level).join(".");
      }
      add(node, kind ? "post" : "section", label);
    } else if (node.type === "figure") {
      add(node, "figure", isImage(String(node.attrs?.src ?? "")) ? byKind(node.attrs?.kind ?? "figura") : "");
    } else if (node.type === "tableBlock") {
      add(node, "table", byKind(node.attrs?.kind === "quadro" ? "quadro" : "tabela"));
    } else if (node.type === "table" && parent?.type !== "tableBlock") byKind("tabela");
    const nested = inTable || node.type === "table";
    node.content?.forEach((c) => walk(c, node, nested));
  };
  walk(body, null, false);
  return out;
}

/** Texto das referências cruzadas, pelo identificador do alvo. */
export function anchorLabels(items: Numbered[]): Record<string, string> {
  const labels: Record<string, string> = {};
  // Se um identificador se repetir, vale o primeiro.
  for (const { anchor, label } of items) if (anchor && label) labels[anchor] ??= label;
  return labels;
}

export const MISSING_TARGET = "(item removido)";
