import { Extension, mergeAttributes, Node } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { formatCitation, type CitationMode } from "../abnt/references";
import { MISSING_TARGET } from "../abnt/numbering";
import { useDocStore } from "../docStore";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    citation: {
      insertCitation: (attrs: { refId: string; mode: CitationMode; page: string }) => ReturnType;
    };
    crossref: {
      /** Aponta para o título, a ilustração ou a tabela em `pos`. */
      insertCrossref: (pos: number) => ReturnType;
    };
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
  }
}

/** Abre a edição de uma citação já inserida (definido pelo App). */
export const citationEvents = { onEdit: (_pos: number) => {} };

function CitationView({ node, getPos, selected }: ReactNodeViewProps) {
  const { references, settings } = useDocStore();
  const ref = references.find((r) => r.id === node.attrs.refId);
  const text = formatCitation(ref, node.attrs.mode, node.attrs.page, settings?.citationStyle ?? "2023");
  return (
    <NodeViewWrapper
      as="span"
      className={`citation${selected ? " is-selected" : ""}${ref ? "" : " is-missing"}`}
      title="Citação: clique duas vezes para editar"
      onDoubleClick={() => {
        const pos = getPos();
        if (typeof pos === "number") citationEvents.onEdit(pos);
      }}
    >
      {text}
    </NodeViewWrapper>
  );
}

/** Citação autor-data ligada a uma referência: o texto acompanha a referência. */
export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      refId: { default: "" },
      mode: { default: "paren" },
      page: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-citation]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-citation": "" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationView, { as: "span" });
  },

  addCommands() {
    return {
      insertCitation:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});

/** Abre a edição de uma referência cruzada já inserida (definido pelo App). */
export const crossrefEvents = { onEdit: (_pos: number) => {} };

function CrossrefView({ node, getPos, selected }: ReactNodeViewProps) {
  const label = useDocStore().labels[node.attrs.target];
  return (
    <NodeViewWrapper
      as="span"
      className={`citation${selected ? " is-selected" : ""}${label ? "" : " is-missing"}`}
      title="Referência cruzada: clique duas vezes para editar"
      onDoubleClick={() => {
        const pos = getPos();
        if (typeof pos === "number") crossrefEvents.onEdit(pos);
      }}
    >
      {label ?? MISSING_TARGET}
    </NodeViewWrapper>
  );
}

/** Referência a uma seção, ilustração ou tabela: o número acompanha o alvo. */
export const Crossref = Node.create({
  name: "crossref",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-target") ?? "",
        renderHTML: (attrs) => ({ "data-target": attrs.target }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-crossref]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-crossref": "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CrossrefView, { as: "span" });
  },

  addCommands() {
    return {
      insertCrossref:
        (pos) =>
        ({ tr, chain }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || !ANCHORED.includes(node.type.name)) return false;
          const target: string = node.attrs.anchor || crypto.randomUUID();
          return chain()
            .command(({ tr: t }) => (t.setNodeAttribute(pos, "anchor", target), true))
            .insertContent({ type: this.name, attrs: { target } })
            .run();
        },
    };
  },
});

/** Blocos que uma referência cruzada pode citar. */
export const ANCHORED = ["heading", "figure", "tableBlock"];

/** Identificador dos blocos citados: criado na primeira referência, e só um por bloco. */
export const Anchors = Extension.create({
  name: "anchors",
  addGlobalAttributes() {
    return [
      {
        types: ANCHORED,
        attributes: {
          anchor: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-anchor"),
            renderHTML: (attrs) => (attrs.anchor ? { "data-anchor": attrs.anchor } : {}),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        // Uma cópia colada, ou a segunda parte de um título dividido, chega com o identificador
        // do original e perde o dela.
        appendTransaction(trs, before, after) {
          if (!trs.some((t) => t.docChanged)) return null;
          const found = new Map<string, number[]>();
          after.doc.descendants((node, pos) => {
            if (node.attrs.anchor) found.set(node.attrs.anchor, [...(found.get(node.attrs.anchor) ?? []), pos]);
          });
          const repeated = [...found].filter(([, at]) => at.length > 1);
          if (!repeated.length) return null;
          const original = new Map<string, number>();
          before.doc.descendants((node, pos) => {
            if (node.attrs.anchor && !original.has(node.attrs.anchor)) original.set(node.attrs.anchor, trs.reduce((p, t) => t.mapping.map(p), pos));
          });
          const tr = after.tr;
          for (const [id, at] of repeated) {
            const keep = at.includes(original.get(id) ?? -1) ? original.get(id) : at[0];
            for (const pos of at) if (pos !== keep) tr.setNodeAttribute(pos, "anchor", null);
          }
          return tr;
        },
      }),
    ];
  },
});

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "page-break" })];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent([{ type: this.name }, { type: "paragraph" }]).run(),
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() };
  },
});
